// ===== 公交专题首页：数字从 data/<city>-lite.json 读（不带线路明细，只有统计和画封面用的粗走向） =====
(async function () {
  const { esc, num, km, bars, TICK } = BUS;
  const CITIES = [['bj', 'beijing.html', '#30d158'], ['sz', 'shenzhen.html', '#ffd60a']];
  const DS = (await Promise.all(CITIES.map(([c]) => fetch(`data/${c}-lite.json?v=1`).then(r => r.json()).catch(() => null)))).filter(Boolean);
  if (!DS.length) return;
  const pct = v => `${Math.round(v * 100)}%`;
  const cfg = D => CITIES.find(c => c[0] === D.code);

  // 封面：所有公交线的简单投影，范围去掉最远 1% 的站
  const art = D => {
    const GRP = Object.fromEntries(D.groups.map(g => [g.k, g]));
    const [[a0, o0], [a1, o1]] = D.view;
    const kx = Math.cos((a0 + a1) / 2 * Math.PI / 180);
    const W = 600, sc = (W - 40) / ((o1 - o0) * kx), H = Math.round((a1 - a0) * sc + 40);
    const P = g => g.map(p => `${(20 + (p[1] - o0) * kx * sc).toFixed(1)},${(20 + (a1 - p[0]) * sc).toFixed(1)}`).join(' ');
    const bus = D.art.map(([grp, gs]) => gs.map(g => `<polyline points="${P(g)}" stroke="${GRP[grp].colour}" stroke-opacity=".5" stroke-width="1"/>`).join('')).join('');
    return `<svg viewBox="0 0 ${W} ${H}" overflow="hidden" fill="none" stroke-linecap="round" stroke-linejoin="round">${bus}</svg>`;
  };
  // 卡片是数据加载后才插进来的，不能再带 .reveal（进场动画只认页面加载时就有的元素），动画加在外层容器上
  document.getElementById('cities').innerHTML = DS.map(D => `<a class="panel bus-city" href="${cfg(D)[1]}">
      <div class="art" aria-hidden="true">${art(D)}</div>
      <div class="t">
        <span class="kicker">${esc(D.city)} · OSM 快照 ${esc(D.snapshot)}</span>
        <h3>${esc(D.city)}公交线路图</h3>
        <p>OpenStreetMap 里有${esc(D.city)} ${num(D.osm.lines)} 条公交线，官方 ${num(D.official.lines)} 条，大约 ${pct(D.osm.lines / D.official.lines)}。点一条线看它的站。</p>
        <span class="go">打开线路图 ›</span>
      </div>
    </a>`).join('');

  const rows = [
    ['官方线路数', D => num(D.official.lines)],
    ['OSM 里的线路', D => `${num(D.osm.lines)}（约 ${pct(D.osm.lines / D.official.lines)}）`],
    ['走向可靠的线路', D => num(D.osm.rel)],
    ['站台', D => num(D.osm.stops)],
    ['中位站距', D => `${num(D.bus.spacing.p50)} m`],
    ['线路长度（中位）', D => km(D.bus.len.p50)],
    ['每条线的站数（中位）', D => D.bus.stops.p50],
    ['绕行系数（中位）', D => D.bus.detour.toFixed(2)],
    ['线路最多的站', D => `${D.busy[0][0]}（${D.busy[0][3]} 条）`]
  ];
  document.getElementById('cmp').innerHTML = `<thead><tr><th></th>${DS.map(D => `<th><a href="${cfg(D)[1]}">${esc(D.city)}</a></th>`).join('')}</tr></thead>
    <tbody>${rows.map(([t, f]) => `<tr><th>${esc(t)}</th>${DS.map(D => `<td>${esc(f(D))}</td>`).join('')}</tr>`).join('')}</tbody>`;
  const key = DS.map(D => `<span><i style="background:${cfg(D)[2]}"></i>${esc(D.city)}</span>`).join('');
  ['key1', 'key2', 'key3'].forEach(k => { document.getElementById(k).innerHTML = key; });
  const ser = f => DS.map(D => ({ v: f(D), colour: cfg(D)[2], label: D.city }));
  document.getElementById('c1').innerHTML = bars(ser(D => D.bus.hist), { aria: '两座城市的公交站间距分布', ...TICK.spacing });
  document.getElementById('c2').innerHTML = bars(ser(D => D.bus.lenhist), { aria: '两座城市的公交线路长度分布', ...TICK.len });
  document.getElementById('c3').innerHTML = bars(ser(D => D.bus.dethist), { aria: '两座城市的公交绕行系数分布', ...TICK.det });
  document.getElementById('offi').innerHTML = DS.map(D => `${esc(D.city)} ${esc(D.official.asof)}公交运营线路 ${num(D.official.lines)} 条，出自<a class="inline" href="${esc(D.official.url)}" target="_blank" rel="noopener noreferrer">${esc(D.official.label)} ↗</a>。`).join('<br>');
})();
