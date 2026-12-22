// ===== 公交专题首页：数字从 data/sz.json 读 =====
(async function () {
  const { esc, num, km, GRP } = BUS;
  let D;
  try { D = await fetch('data/sz.json?v=1').then(r => r.json()); } catch (e) { return; }
  const B = D.bus, M = D.metro, O = D.official;
  document.getElementById('szline').textContent = `OpenStreetMap 收录了深圳 ${num(D.osm.lines)} 条公交线（官方 ${num(O.lines)} 条），和 ${M.lines} 条地铁线画在同一张图上，点一条线看它的站。`;
  document.getElementById('offi').innerHTML = `深圳 ${esc(O.asof)}公交运营线路 ${num(O.lines)} 条，出自<a class="inline" href="${esc(O.url)}" target="_blank" rel="noopener noreferrer">${esc(O.label)} ↗</a>。OSM 收录了其中 ${num(D.osm.lines)} 条。`;
  document.getElementById('find').innerHTML = [
    [`${B.spacing.p50} m`, `地铁 ${num(M.spacing.p50)} m`, '站距不到地铁一半', '公交两站之间的中位距离。地铁站隔得开，公交负责中间那一段。'],
    [km(B.len.p50), `地铁 ${km(M.len.p50)}`, '线路短得多', '一条公交线的中位长度（按站点连线）。'],
    [B.detour.toFixed(2), `地铁 ${M.detour.toFixed(2)}`, '公交更绕', '线路长度除以起终点直线距离：公交要拐进小区和街道。'],
    [`${B.par.hi} 条`, `共 ${B.par.n} 条`, '一半以上路段贴着地铁', `另有 ${B.par.lo} 条几乎不碰地铁，跑的是地铁到不了的地方。`]
  ].map(([a, b, h, p]) => `<div class="panel reveal"><b>${esc(a)}<small>${esc(b)}</small></b><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('');
  // 封面：所有公交线 + 地铁线的简单投影
  const pts = D.metroGeo.flatMap(m => m.g.flat());  // 按地铁线网取范围，跨市线超出的部分裁掉
  const la = pts.map(p => p[0]), lo = pts.map(p => p[1]);
  const [a0, a1, o0, o1] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
  const kx = Math.cos((a0 + a1) / 2 * Math.PI / 180);
  const W = 600, sc = (W - 40) / ((o1 - o0) * kx), H = Math.round((a1 - a0) * sc + 40);  // 四周留 20
  const P = g => g.map(p => `${(20 + (p[1] - o0) * kx * sc).toFixed(1)},${(20 + (a1 - p[0]) * sc).toFixed(1)}`).join(' ');
  const bus = D.lines.map(l => l.g.map(g => `<polyline points="${P(g)}" stroke="${GRP[l.grp].colour}" stroke-opacity=".45" stroke-width="1"/>`).join('')).join('');
  const met = D.metroGeo.map(m => m.g.map(g => `<polyline points="${P(g)}" stroke="${esc(m.colour)}" stroke-width="2.6"/>`).join('')).join('');
  document.getElementById('szart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" overflow="hidden" fill="none" stroke-linecap="round" stroke-linejoin="round">${bus}${met}</svg>`;
})();
