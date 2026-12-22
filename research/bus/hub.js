// ===== 公交专题首页：数字从 data/<city>.json 读 =====
(async function () {
  const { esc, num, km } = BUS;
  const CITIES = [['bj', 'beijing.html'], ['sz', 'shenzhen.html']];
  const DS = (await Promise.all(CITIES.map(([c]) => fetch(`data/${c}.json?v=2`).then(r => r.json()).catch(() => null)))).filter(Boolean);
  if (!DS.length) return;
  const pct = v => `${Math.round(v * 100)}%`;
  const href = D => CITIES.find(c => c[0] === D.code)[1];

  // 封面：所有公交线 + 地铁线的简单投影，按地铁线网取范围
  const art = D => {
    const GRP = Object.fromEntries(D.groups.map(g => [g.k, g]));
    const pts = D.metroGeo.flatMap(m => m.g.flat());
    const la = pts.map(p => p[0]), lo = pts.map(p => p[1]);
    const [a0, a1, o0, o1] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
    const kx = Math.cos((a0 + a1) / 2 * Math.PI / 180);
    const W = 600, sc = (W - 40) / ((o1 - o0) * kx), H = Math.round((a1 - a0) * sc + 40);
    const P = g => g.map(p => `${(20 + (p[1] - o0) * kx * sc).toFixed(1)},${(20 + (a1 - p[0]) * sc).toFixed(1)}`).join(' ');
    const bus = D.lines.map(l => l.g.map(g => `<polyline points="${P(g)}" stroke="${GRP[l.grp].colour}" stroke-opacity=".4" stroke-width=".9"/>`).join('')).join('');
    const met = D.metroGeo.map(m => m.g.map(g => `<polyline points="${P(g)}" stroke="${esc(m.colour)}" stroke-width="2.6"/>`).join('')).join('');
    return `<svg viewBox="0 0 ${W} ${H}" overflow="hidden" fill="none" stroke-linecap="round" stroke-linejoin="round">${bus}${met}</svg>`;
  };
  document.getElementById('cities').innerHTML = DS.map(D => `<a class="panel bus-city reveal" href="${href(D)}">
      <div class="t">
        <span class="kicker">${esc(D.city)} · OSM 快照 ${esc(D.snapshot)}</span>
        <h3>${esc(D.city)}公交线路图</h3>
        <p>OpenStreetMap 收录了${esc(D.city)} ${num(D.osm.lines)} 条公交线（官方 ${num(D.official.lines)} 条，约 ${pct(D.osm.lines / D.official.lines)}），和 ${D.metro.lines} 条地铁线画在同一张图上，点一条线看它的站。</p>
        <span class="go">打开线路图 ›</span>
      </div>
      <div class="art" aria-hidden="true">${art(D)}</div>
    </a>`).join('');

  // 对照表：每座城市公交 / 地铁两列
  const rows = [
    ['线路数', D => num(D.official.lines), D => num(D.metro.lines)],
    ['中位站距', D => `${num(D.bus.spacing.p50)} m`, D => `${num(D.metro.spacing.p50)} m`],
    ['线路长度（中位）', D => km(D.bus.len.p50), D => km(D.metro.len.p50)],
    ['每条线的站数（中位）', D => D.bus.stops.p50, D => D.metro.stops.p50],
    ['绕行系数（中位）', D => D.bus.detour.toFixed(2), D => D.metro.detour.toFixed(2)],
    ['一半以上路段贴着地铁的公交线', D => `${pct(D.bus.par.hi / D.bus.par.n)}`, () => '—']
  ];
  document.getElementById('cmp').innerHTML = `<thead><tr><th></th>${DS.map(D => `<th>${esc(D.city)}公交</th><th>${esc(D.city)}地铁</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([t, b, m]) => `<tr><th>${esc(t)}</th>${DS.map(D => `<td class="bus-c">${esc(b(D))}</td><td class="met-c">${esc(m(D))}</td>`).join('')}</tr>`).join('')}</tbody>`;

  // 几句结论：两座城市的数字都写出来
  const both = f => DS.map(D => `${D.city} ${f(D)}`).join('，');
  document.getElementById('find').innerHTML = [
    ['站距不到地铁一半', `公交两站之间的中位距离：${both(D => `${D.bus.spacing.p50} m（地铁 ${num(D.metro.spacing.p50)} m）`)}。`],
    ['线路短得多', `一条公交线的中位长度：${both(D => `${km(D.bus.len.p50)}（地铁 ${km(D.metro.len.p50)}）`)}。`],
    ['公交更绕', `线路长度除以起终点直线距离：${both(D => `${D.bus.detour.toFixed(2)}（地铁 ${D.metro.detour.toFixed(2)}）`)}。`],
    (() => {
      const top = [...DS].sort((a, b) => b.bus.par.hi / b.bus.par.n - a.bus.par.hi / a.bus.par.n)[0];
      const thin = DS.filter(D => D.osm.lines / D.official.lines < .5).map(D => D.city);
      return [`${top.city}的公交更贴着地铁`, `一半以上路段在地铁 300 米内的线：${both(D => pct(D.bus.par.hi / D.bus.par.n))}；几乎不碰地铁（不到 10%）的：${both(D => pct(D.bus.par.lo / D.bus.par.n))}。${thin.length ? `${thin.join('、')}收录的线不到一半，样本可能偏向市区。` : ''}`];
    })()
  ].map(([h, p]) => `<div class="panel reveal"><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('');
  document.getElementById('offi').innerHTML = DS.map(D => `${esc(D.city)} ${esc(D.official.asof)}公交运营线路 ${num(D.official.lines)} 条，出自<a class="inline" href="${esc(D.official.url)}" target="_blank" rel="noopener noreferrer">${esc(D.official.label)} ↗</a>。`).join('<br>');
})();
