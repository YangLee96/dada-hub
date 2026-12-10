// 用法: node capture.mjs <html> <outDir> <fps> <period> [width] [height]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [, , html, outDir, fpsStr, periodStr, wStr, hStr] = process.argv;
const W = +(wStr || 3840), H = +(hStr || 2160);
const fps = +fpsStr, P = +periodStr, N = Math.round(fps * P);
mkdirSync(outDir, { recursive: true });
const prof = outDir + '/../_chrome_profile_' + process.pid;
const port = 9300 + (process.pid % 500);
// 默认用 macOS 上的 Chrome；其他系统用环境变量 CHROME 指定（root 下运行再加 CHROME_ARGS=--no-sandbox）
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const proc = spawn(chrome, [...(process.env.CHROME_ARGS || '').split(' ').filter(Boolean), '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`,
  '--hide-scrollbars', `--window-size=${W},${H}`, '--force-device-scale-factor=1', '--no-first-run', 'about:blank'], { stdio: 'ignore' });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJSON(u) {
  for (let i = 0; i < 150; i++) { try { const r = await fetch(u); return await r.json(); } catch { await sleep(200); } }
  throw new Error('chrome did not start');
}
try {
  const list = await getJSON(`http://127.0.0.1:${port}/json/list`);
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  let id = 0; const pending = new Map(); const waiters = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
    else if (m.method) { for (const w of waiters.slice()) if (w.method === m.method) { waiters.splice(waiters.indexOf(w), 1); w.res(m.params); } }
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const waitFor = method => new Promise(res => waiters.push({ method, res }));
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const loaded = waitFor('Page.loadEventFired');
  await send('Page.navigate', { url: pathToFileURL(html).href + '?capture=1' });
  await loaded;
  const ok = await send('Runtime.evaluate', { expression: 'window.__ready', awaitPromise: true, returnByValue: true });
  if (ok.exceptionDetails) throw new Error(JSON.stringify(ok.exceptionDetails));
  for (let i = 0; i < N; i++) {
    const t = i / fps;
    const r = await send('Runtime.evaluate', { expression: `window.__render(${t}); 1`, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
    writeFileSync(`${outDir}/f${String(i).padStart(4, '0')}.png`, Buffer.from(shot.data, 'base64'));
  }
  ws.close();
  console.log(`captured ${N} frames`);
} finally {
  proc.kill();
  await sleep(500);
  try { rmSync(prof, { recursive: true, force: true }); } catch {}
}
