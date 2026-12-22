// ===== 公交 · 城市线路图：<body data-city> 指定城市，数据来自 data/<city>.json（tools/bus/build.py 生成） =====
(async function () {
  const { esc, num, km, lineName, hav, bars2 } = BUS;
  const CODE = document.body.dataset.city;
  const $ = id => document.getElementById(id);
  let D;
  try { D = await fetch(`data/${CODE}.json?v=2`).then(r => r.json()); } catch (e) {
    $('mapview').innerHTML = '<div class="maploading">数据没加载出来，刷新一下再试。</div>';
    return;
  }
  const B = D.bus, M = D.metro, O = D.official, LS = D.lines;
  const GRP = Object.fromEntries(D.groups.map(g => [g.k, g]));
  const pctf = v => `${Math.round(v * 100)}%`;

  // ---------- 开头 ----------
  $('kpi').innerHTML = [
    [num(D.osm.lines), `条线路在 OSM 里（官方 ${num(O.lines)} 条）`],
    [num(D.osm.stops), '个站点（同名站两侧各算一个）'],
    [`${B.spacing.p50} m`, `中位站距（地铁 ${num(M.spacing.p50)} m）`],
    [`${B.par.hi}`, '条线一半以上路段贴着地铁']
  ].map(([a, b]) => `<div class="stat"><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('');
  $('cover').innerHTML = `<span class="tag-s">样本</span><span>OpenStreetMap 收录了${esc(D.city)} ${num(O.lines)} 条公交线里的 ${num(D.osm.lines)} 条（约 ${pctf(D.osm.lines / O.lines)}），下面的数字都只代表这 ${num(D.osm.lines)} 条。官方总数出自<a class="inline" href="${esc(O.url)}" target="_blank" rel="noopener noreferrer">${esc(O.label)} ↗</a>（${esc(O.asof)}）。</span>`;

  // ---------- 线路图 ----------
  const map = L.map('mapview', { zoomControl: false, scrollWheelZoom: true, preferCanvas: true });
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18, className: 'tiles-dark',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
  }).addTo(map);
  const rd = L.canvas({ tolerance: 6 });
  const busLayer = L.layerGroup().addTo(map), metroLayer = L.layerGroup().addTo(map), selLayer = L.layerGroup().addTo(map);
  const PL = new Map();
  LS.forEach(l => {
    const col = GRP[l.grp].colour;
    const p = L.polyline(l.g, { renderer: rd, color: col, weight: 2, opacity: .5 });
    p.on('click', () => select(l.id, true));
    p.bindTooltip(esc(lineName(l)), { sticky: true, className: 'st-label', direction: 'top', opacity: 1 });
    PL.set(l.id, p);
  });
  D.metroGeo.forEach(m => m.g.forEach(g => {
    L.polyline(g, { renderer: rd, color: '#000', weight: 7, opacity: .55, interactive: false }).addTo(metroLayer);
    L.polyline(g, { renderer: rd, color: m.colour, weight: 3.6, opacity: 1, interactive: false }).addTo(metroLayer);
  }));
  D.metroStations.forEach(([n, la, lo, k]) => L.circleMarker([la, lo], { renderer: rd, radius: k > 1 ? 3.6 : 2.4, color: '#000', weight: 1, fillColor: '#fff', fillOpacity: 1 })
    .bindTooltip(`${esc(n)}（地铁）`, { className: 'st-label', direction: 'top', opacity: 1 }).addTo(metroLayer));
  // 初始视野按地铁线网框（跨市线会一直伸到中山）
  map.fitBounds(L.latLngBounds(D.metroGeo.flatMap(m => m.g.flat())), { padding: [8, 8] });

  // 筛选：编号前缀 + 搜索
  const cnt = {}; LS.forEach(l => { cnt[l.grp] = (cnt[l.grp] || 0) + 1; });
  const on = new Set(Object.keys(GRP));
  $('chips').innerHTML = Object.entries(GRP).filter(([k]) => cnt[k]).map(([k, g]) => `<button type="button" class="on" data-g="${k}" style="--c:${g.colour}" aria-pressed="true"><i></i>${esc(g.label)} <b>${cnt[k]}</b></button>`).join('');
  const q = $('q');
  const match = l => {
    const s = q.value.trim().toLowerCase();
    return on.has(l.grp) && (!s || l.ref.toLowerCase() === s || l.ref.toLowerCase().startsWith(s) || l.name.toLowerCase().includes(s) || l.from.includes(s) || l.to.includes(s) || l.s.some(x => x[0].includes(s)));
  };
  function draw() {
    busLayer.clearLayers();
    let n = 0;
    LS.forEach(l => { if (match(l)) { PL.get(l.id).addTo(busLayer); n++; } });
    $('shown').textContent = `显示 ${n} 条`;
  }
  $('chips').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const g = b.dataset.g;
    on.has(g) ? on.delete(g) : on.add(g);
    b.classList.toggle('on', on.has(g)); b.setAttribute('aria-pressed', on.has(g));
    draw();
  });
  q.addEventListener('input', draw);
  q.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const s = q.value.trim().toLowerCase();
    const hit = LS.find(l => l.ref.toLowerCase() === s) || LS.find(match);
    if (hit) select(hit.id, true);
  });
  $('lyBus').addEventListener('change', e => (e.target.checked ? busLayer.addTo(map) : busLayer.remove()));
  $('lyMetro').addEventListener('change', e => (e.target.checked ? metroLayer.addTo(map) : metroLayer.remove()));

  // 选中一条线
  const MS = D.metroStations;
  const nearMetro = p => {
    let best = null, bd = 301;
    for (const s of MS) { if (Math.abs(s[1] - p[0]) > .004 || Math.abs(s[2] - p[1]) > .004) continue; const d = hav(p, [s[1], s[2]]); if (d < bd) { bd = d; best = s[0]; } }
    return best;
  };
  const info = $('info');
  const hint = info.innerHTML;
  function select(id, fly) {
    const l = LS.find(x => x.id === id);
    selLayer.clearLayers();
    if (!l) { info.innerHTML = hint; history.replaceState(null, '', location.pathname); return; }
    const col = GRP[l.grp].colour;
    l.g.forEach(g => {
      L.polyline(g, { renderer: rd, color: '#000', weight: 9, opacity: .7, interactive: false }).addTo(selLayer);
      L.polyline(g, { renderer: rd, color: col, weight: 5, opacity: 1, interactive: false }).addTo(selLayer);
    });
    if (!l.gok) L.polyline(l.s.map(x => [x[1], x[2]]), { renderer: rd, color: col, weight: 2, opacity: .9, dashArray: '4 6', interactive: false }).addTo(selLayer);
    l.s.forEach((x, i) => L.circleMarker([x[1], x[2]], { renderer: rd, radius: i === 0 || i === l.s.length - 1 ? 5 : 3.4, color: '#000', weight: 1.5, fillColor: col, fillOpacity: 1 })
      .bindTooltip(esc(x[0] || '（无名站）'), { className: 'st-label', direction: 'top', opacity: 1 }).addTo(selLayer));
    if (fly) map.fitBounds(L.latLngBounds(l.g.flat().concat(l.s.map(x => [x[1], x[2]]))), { padding: [30, 30], maxZoom: 15 });
    const avg = l.n > 1 ? l.len / (l.n - 1) : 0;
    info.innerHTML = `<h3 style="--c:${col}"><i></i>${esc(lineName(l))}</h3>
      <div class="ends">${esc(l.from)} → ${esc(l.to)}${l.dirs > 1 ? '（往返）' : ''}</div>
      ${l.gok ? '' : '<div class="bus-warn">OSM 里这条线的道路没画全，图上用虚线把站连起来了</div>'}
      <dl class="bus-facts">
        <div><dt>站数</dt><dd>${l.n}</dd></div>
        <div><dt>长度（站点连线）</dt><dd>${km(l.len)}</dd></div>
        <div><dt>平均站距</dt><dd>${avg ? km(avg) : '—'}</dd></div>
        <div><dt>贴着地铁的路段</dt><dd>${l.par == null ? '—' : pctf(l.par)}</dd></div>
        ${l.straight >= 2000 ? `<div><dt>绕行系数</dt><dd>${(l.len / l.straight).toFixed(2)}</dd></div>` : ''}
        ${l.op ? `<div><dt>运营</dt><dd>${esc(l.op.replace('股份有限公司', ''))}</dd></div>` : ''}
      </dl>
      <ol class="bus-stops">${l.s.map(x => { const m = nearMetro([x[1], x[2]]); return `<li><span>${esc(x[0] || '（无名站）')}</span>${m ? `<span class="mx">地铁 ${esc(m)}</span>` : ''}</li>`; }).join('')}</ol>
      <div class="links"><a href="https://www.openstreetmap.org/relation/${l.id}" target="_blank" rel="noopener noreferrer">在 OSM 查看 ↗</a><button type="button" id="unsel">取消选中</button></div>`;
    $('unsel').addEventListener('click', () => select(null));
    info.scrollTop = 0;
    history.replaceState(null, '', `?line=${encodeURIComponent(l.ref || l.id)}`);
  }
  const want = new URLSearchParams(location.search).get('line');
  if (want) { const l = LS.find(x => x.ref === want || String(x.id) === want); if (l) select(l.id, true); }
  draw();

  // ---------- 对标地铁 ----------
  const rows = [
    ['线路数', '公交按官方总数，地铁按本站收录', O.lines, M.lines, v => `${num(v)} 条`],
    ['中位站距', '越小站越密', B.spacing.p50, M.spacing.p50, v => `${num(v)} m`],
    ['线路长度', '中位数，按站点连线', B.len.p50, M.len.p50, v => km(v)],
    ['每条线的站数', '中位数', B.stops.p50, M.stops.p50, v => `${v} 站`],
    ['绕行系数', '线路长度 ÷ 起终点直线距离', B.detour, M.detour, v => v.toFixed(2)]
  ];
  $('duel').innerHTML = rows.map(([t, s, b, m, f]) => {
    const mx = Math.max(b, m);
    return `<div class="duel-row"><b>${esc(t)}<small>${esc(s)}</small></b><div class="duel-bars">
      <div class="duel-bar bus"><span>公交</span><div><s style="width:${(b / mx * 100).toFixed(1)}%"></s><em>${esc(f(b))}</em></div></div>
      <div class="duel-bar met"><span>地铁</span><div><s style="width:${(m / mx * 100).toFixed(1)}%"></s><em>${esc(f(m))}</em></div></div>
    </div></div>`;
  }).join('');
  $('chSpacing').innerHTML = bars2(B.hist, M.hist, {
    aria: '公交和地铁的站间距分布', tip: i => (i === 30 ? '3 km 以上' : `${i * 100}–${(i + 1) * 100} m`), tick: i => (i % 5 === 0 ? (i ? `${i / 10} km` : '0') : '')
  });
  $('chLen').innerHTML = bars2(B.lenhist, M.lenhist, {
    aria: '公交和地铁的线路长度分布', tip: i => (i === 30 ? '60 km 以上' : `${i * 2}–${i * 2 + 2} km`), tick: i => (i % 5 === 0 ? `${i * 2} km` : '')
  });

  // ---------- 和地铁的关系 ----------
  const PH = D.parHist, pmx = Math.max(...PH);
  $('parHist').innerHTML = `<svg viewBox="0 0 560 200" role="img" aria-label="每条公交线贴着地铁的路段占比">${PH.map((v, i) => {
    const h = v / pmx * 150, x = 34 + i * 52;
    return `<rect x="${x}" y="${170 - h}" width="44" height="${h}" rx="3" fill="${i >= 5 ? '#64d2ff' : '#30d158'}"><title>${i * 10}–${i * 10 + 10}%：${v} 条</title></rect><text class="ax" x="${x + 22}" y="${164 - h}" text-anchor="middle">${v}</text><text class="ax" x="${x + 22}" y="190" text-anchor="middle">${i * 10}%</text>`;
  }).join('')}</svg>`;
  const lone = LS.filter(l => l.par != null && l.par < .1).sort((a, b) => b.len - a.len).slice(0, 10);
  $('lone').innerHTML = lone.map(l => `<li><button type="button" data-id="${l.id}">${esc(lineName(l))}</button><span>${esc(l.from)} → ${esc(l.to)}</span><em>${km(l.len)}</em></li>`).join('');
  const NS = D.nearStations.slice(0, 10), nmx = NS[0]?.lines || 1;
  $('nearSt').innerHTML = NS.map(s => `<li><a href="../subway/station.html?id=${encodeURIComponent(s.id)}">${esc(s.n)}</a><s style="width:${(s.lines / nmx * 100).toFixed(0)}%"></s><span>${s.lines} 条</span></li>`).join('');
  document.querySelectorAll('[data-k]').forEach(e => {
    const k = e.dataset.k;
    e.textContent = { hi: B.par.hi, lo: B.par.lo, n: B.par.n, p50: pctf(B.par.p50), nearStop: num(B.nearStop), stops: num(D.osm.stops), fullLines: num(B.full.lines), fullP50: num(B.full.p50), allP50: num(B.spacing.p50) }[k] ?? e.textContent;
  });

  // ---------- 全部线路 ----------
  $('alltable').innerHTML = `<thead><tr><th>线路</th><th>起终点</th><th>站数</th><th>长度</th><th>平均站距</th><th>贴着地铁</th><th>走向</th></tr></thead><tbody>${LS.map(l => `<tr data-id="${l.id}"><td><i class="ln-sw" style="background:${GRP[l.grp].colour}"></i><b>${esc(lineName(l))}</b></td><td class="e">${esc(l.from)} → ${esc(l.to)}</td><td>${l.n}</td><td>${km(l.len)}</td><td>${l.n > 1 ? km(l.len / (l.n - 1)) : '—'}</td><td>${l.par == null ? '—' : pctf(l.par)}</td><td>${l.gok ? '完整' : '<span class="mute">不全</span>'}</td></tr>`).join('')}</tbody>`;
  const jump = id => { select(+id, true); $('map').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
  $('alltable').addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr) jump(tr.dataset.id); });
  $('lone').addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (b) jump(b.dataset.id); });
  $('snap').textContent = D.snapshot;
})();
