// 公交专题封面：数据来自 research/bus/data/*.json
(async function () {
  const [bj, sz] = await Promise.all(['bj', 'sz'].map(c => fetch(`../../research/bus/data/${c}.json`).then(r => r.json())));
  const GRP = Object.fromEntries(bj.groups.map(g => [g.k, g.colour]));
  // 右侧线网：北京五环附近放大一点，外圈裁掉
  const box = { x: 860, y: 40, w: 1020, h: 1000 };
  const [[a0, o0], [a1, o1]] = [[39.62, 116.06], [40.20, 116.74]];
  const kx = Math.cos((a0 + a1) / 2 * Math.PI / 180);
  const sc = Math.min(box.w / ((o1 - o0) * kx), box.h / (a1 - a0));
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, mo = (o0 + o1) / 2, ma = (a0 + a1) / 2;
  const P = g => g.map(p => `${(cx + (p[1] - mo) * kx * sc).toFixed(1)},${(cy - (p[0] - ma) * sc).toFixed(1)}`).join(' ');
  const lines = bj.lines.map(l => l.g.map(g => `<polyline points="${P(g)}" stroke="${GRP[l.grp]}"/>`).join('')).join('');
  const num = n => n.toLocaleString('zh-CN');
  const chip = (x, y, w, c, t) => `<g transform="translate(${x} ${y})"><rect width="${w}" height="64" rx="32" fill="#11151e" stroke="#262c3a" stroke-width="2"/><circle cx="34" cy="32" r="9" fill="${c}"/><text x="56" y="43" font-size="31" font-weight="700" fill="#f5f5f7">${t}</text></g>`;
  document.getElementById('c').innerHTML = `
  <defs>
    <pattern id="dots" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.6" fill="#1c2230"/></pattern>
    <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#30d158" stop-opacity=".16"/><stop offset="1" stop-color="#30d158" stop-opacity="0"/></radialGradient>
    <linearGradient id="grad" x1="0" x2="1"><stop offset="0" stop-color="#30d158"/><stop offset=".5" stop-color="#ffd60a"/><stop offset="1" stop-color="#ff9f0a"/></linearGradient>
    <linearGradient id="fade" x1="0" x2="1"><stop offset="0" stop-color="#05070d"/><stop offset="1" stop-color="#05070d" stop-opacity="0"/></linearGradient>
    <clipPath id="clip"><rect x="${box.x - 60}" y="0" width="${1920 - box.x + 60}" height="1080"/></clipPath>
  </defs>
  <rect width="1920" height="1080" fill="#05070d"/>
  <rect width="1920" height="1080" fill="url(#dots)"/>
  <circle cx="${cx}" cy="${cy}" r="560" fill="url(#glow)"/>
  <g clip-path="url(#clip)" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" stroke-opacity=".62">${lines}</g>
  <rect x="${box.x - 60}" y="0" width="160" height="1080" fill="url(#fade)"/>
  <text x="120" y="200" font-size="34" font-weight="700" fill="#8e8e93" letter-spacing="10">DADA.YOU · 研究专题</text>
  <text x="104" y="510" font-size="300" font-weight="900" fill="#f5f5f7" letter-spacing="-6">公交</text>
  <rect x="124" y="548" width="420" height="10" rx="5" fill="url(#grad)"/>
  <text x="120" y="640" font-size="46" font-weight="700" fill="#d2d2d7">线路图 · 站距 · 线路长度 · 绕路</text>
  ${chip(120, 740, 330, '#30d158', `北京 ${num(bj.osm.lines)} 条线`)}
  ${chip(470, 740, 300, '#ffd60a', `深圳 ${num(sz.osm.lines)} 条线`)}
  ${chip(120, 824, 330, '#ff9f0a', `${num(bj.osm.stops + sz.osm.stops)} 个站台`)}
  ${chip(470, 824, 300, '#bf8cff', `北京站距 ${bj.bus.spacing.p50} m`)}
  <text x="120" y="1000" font-size="28" fill="#6e6e73">数据：OpenStreetMap（北京快照 ${bj.snapshot}）</text>
  <text x="1840" y="1040" font-size="28" fill="#6e6e73" text-anchor="end">lab.dada.you</text>`;
  document.body.dataset.ready = '1';
})();
