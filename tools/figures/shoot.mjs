// node shoot.mjs <url> <out.png> <W> <H> <waitMs> [full=1] [evalJS]
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [, , url, out, wS, hS, waitS, fullS, js] = process.argv;
const W = +wS, H = +hS, full = fullS !== '0';
const port = 9300 + (process.pid % 500), prof = (process.env.TMPDIR || '/tmp') + '/shoot_prof_' + process.pid;
const proc = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--hide-scrollbars', `--window-size=${W},${H}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let list; for (let i = 0; i < 150; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); break; } catch { await sleep(200); } }
const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const logs = [];
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result || m); pend.delete(m.id); }
  else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + m.params.exceptionDetails.exception?.description?.split('\n')[0]);
  else if (m.method === 'Runtime.consoleAPICalled' && ['error','warning'].includes(m.params.type)) logs.push('CONSOLE ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  else if (m.method === 'Network.loadingFailed' && !m.params.canceled) logs.push('NETFAIL ' + m.params.errorText + ' ' + (m.params.blockedReason||''));
  else if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) logs.push('HTTP ' + m.params.response.status + ' ' + m.params.response.url);
  else if (m.method === 'Log.entryAdded') logs.push('LOG ' + m.params.entry.text);
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 600 });
if (W < 600) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
await send('Page.navigate', { url });
await sleep(+waitS);
if (js) { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.result?.value !== undefined) console.log('EVAL', JSON.stringify(r.result.value).slice(0, 3000)); await sleep(1500); }
// reveal all .reveal elements so full-page capture isn't blank
if (full) { await send('Runtime.evaluate', { expression: "(async()=>{const h=document.documentElement.scrollHeight;for(let y=0;y<h;y+=500){scrollTo(0,y);await new Promise(r=>setTimeout(r,120))}scrollTo(0,0)})()", awaitPromise: true }); await sleep(1500); }
let clip = { x: 0, y: 0, width: W, height: H, scale: 1 };
if (full) { const r = await send('Runtime.evaluate', { expression: 'document.documentElement.scrollHeight', returnByValue: true }); clip.height = Math.min(r.result.value, 16000); await send('Emulation.setDeviceMetricsOverride', { width: W, height: clip.height, deviceScaleFactor: 1, mobile: W < 600 }); await sleep(2500); }
const shot = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: false });
writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log('height', clip.height); logs.forEach(l => console.log(l));
ws.close(); proc.kill(); process.exit(0);
