// ===== 公交 · 城市线路图：<body data-city> 指定城市，数据来自 data/<city>.json（tools/bus/build.py 生成） =====
(async function () {
  const { esc, num, km, lineName, bars, TICK } = BUS;
  const CODE = document.body.dataset.city;
  const $ = id => document.getElementById(id);
  let D;
  try { D = await fetch(`data/${CODE}.json?v=4`).then(r => r.json()); } catch (e) {
    $('mapview').innerHTML = '<div class="maploading">数据没加载出来，刷新一下再试。</div>';
    return;
  }
  const B = D.bus, O = D.official, LS = D.lines;
  const GRP = Object.fromEntries(D.groups.map(g => [g.k, g]));
  const pctf = v => `${Math.round(v * 100)}%`;

  // ---------- 开头 ----------
  $('kpi').innerHTML = [
    [num(D.osm.lines), `条线路在 OSM 里（官方 ${num(O.lines)} 条）`],
    [num(D.osm.stops), '个站台（马路两侧各算一个）'],
    [`${B.spacing.p50} m`, '中位站距'],
    [km(B.len.p50), '一条线的中位长度']
  ].map(([a, b]) => `<div class="stat"><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('');
  $('cover').innerHTML = `<span class="tag-s">样本</span><span>OpenStreetMap 里有${esc(D.city)} ${num(D.osm.lines)} 条公交线，官方 ${esc(O.asof)}是 ${num(O.lines)} 条（出自<a class="inline" href="${esc(O.url)}" target="_blank" rel="noopener noreferrer">${esc(O.label)} ↗</a>），大约 ${pctf(D.osm.lines / O.lines)}。OSM 里也可能留着已经撤掉的线，下面的数字只代表 OSM 收录的线。</span>`;

  // ---------- 线路图 ----------
  // 滚轮缩放默认关掉，点一下地图才开，鼠标移出再关：免得往下翻页时被地图「吃掉」
  const map = L.map('mapview', { zoomControl: false, scrollWheelZoom: false, preferCanvas: true });
  map.on('click focus', () => map.scrollWheelZoom.enable());
  map.on('mouseout blur', () => map.scrollWheelZoom.disable());
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18, className: 'tiles-dark',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
  }).addTo(map);
  const rd = L.canvas({ tolerance: 6 });
  const busLayer = L.layerGroup().addTo(map), selLayer = L.layerGroup().addTo(map);
  const PL = new Map();
  LS.forEach(l => {
    const col = GRP[l.grp].colour;
    const p = L.polyline(l.g, { renderer: rd, color: col, weight: 2, opacity: .5 });
    p.on('click', () => select(l.id, true));
    p.bindTooltip(esc(lineName(l)), { sticky: true, className: 'st-label', direction: 'top', opacity: 1 });
    PL.set(l.id, p);
  });
  // 初始视野：去掉最远 1% 的站（跨市线会一直伸到邻市）
  map.fitBounds(D.view, { padding: [8, 8] });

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

  // 选中一条线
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
        ${l.det ? `<div><dt>绕行系数</dt><dd>${l.det.toFixed(2)}</dd></div>` : ''}
        ${l.op ? `<div><dt>运营</dt><dd>${esc(l.op.replace('股份有限公司', ''))}</dd></div>` : ''}
      </dl>
      <ol class="bus-stops">${l.s.map(x => `<li><span>${esc(x[0] || '（无名站）')}</span></li>`).join('')}</ol>
      <div class="links"><a href="https://www.openstreetmap.org/relation/${l.id}" target="_blank" rel="noopener noreferrer">在 OSM 查看 ↗</a><button type="button" id="unsel">取消选中</button></div>`;
    $('unsel').addEventListener('click', () => select(null));
    info.scrollTop = 0;
    history.replaceState(null, '', `?line=${encodeURIComponent(l.ref || l.id)}`);
  }
  const want = new URLSearchParams(location.search).get('line');
  if (want) { const l = LS.find(x => x.ref === want || String(x.id) === want); if (l) select(l.id, true); }
  draw();

  // ---------- 分布 ----------
  const G = '#30d158';
  $('chSpacing').innerHTML = bars([{ v: B.hist, colour: G }], { aria: '站间距分布', ...TICK.spacing });
  $('chLen').innerHTML = bars([{ v: B.lenhist, colour: G }], { aria: '线路长度分布', ...TICK.len });
  $('chDet').innerHTML = bars([{ v: B.dethist, colour: G }], { aria: '绕行系数分布', ...TICK.det });

  // ---------- 几张榜 ----------
  const li = (l, v) => `<li><button type="button" data-id="${l.id}">${esc(lineName(l))}</button><span>${esc(l.from)} → ${esc(l.to)}</span><em>${v}</em></li>`;
  const avgSp = l => l.len / (l.n - 1);
  $('topLong').innerHTML = LS.filter(l => l.rel).sort((a, b) => b.len - a.len).slice(0, 8).map(l => li(l, km(l.len))).join('');
  $('topWind').innerHTML = LS.filter(l => l.det && l.straight >= 3000).sort((a, b) => b.det - a.det).slice(0, 8).map(l => li(l, l.det.toFixed(2))).join('');
  $('topDense').innerHTML = LS.filter(l => l.rel && l.n >= 10).sort((a, b) => avgSp(a) - avgSp(b)).slice(0, 8).map(l => li(l, `${Math.round(avgSp(l))} m`)).join('');
  const BZ = D.busy.slice(0, 10), bmx = BZ[0]?.[3] || 1;
  $('busy').innerHTML = BZ.map(([n, la, lo, k]) => `<li><button type="button" data-n="${esc(n)}" data-ll="${la},${lo}">${esc(n)}</button><s style="width:${(k / bmx * 100).toFixed(0)}%"></s><span>${k} 条</span></li>`).join('');
  $('busy').addEventListener('click', e => {
    const b = e.target.closest('button[data-n]'); if (!b) return;
    select(null); q.value = b.dataset.n; draw();
    map.setView(b.dataset.ll.split(',').map(Number), 15);
    $('map').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });
  document.querySelectorAll('[data-k]').forEach(e => {
    const k = e.dataset.k;
    e.textContent = { rel: num(D.osm.rel), allP50: num(B.all.p50), lines: num(D.osm.lines),
      sp50: num(B.spacing.p50), sp10: num(B.spacing.p10), sp90: num(B.spacing.p90), len50: km(B.len.p50), len90: km(B.len.p90), det: B.detour.toFixed(2) }[k] ?? e.textContent;
  });

  // ---------- 全部线路 ----------
  $('alltable').innerHTML = `<thead><tr><th>线路</th><th>起终点</th><th>站数</th><th>长度</th><th>平均站距</th><th>绕行系数</th><th>走向</th></tr></thead><tbody>${LS.map(l => `<tr data-id="${l.id}"><td><i class="ln-sw" style="background:${GRP[l.grp].colour}"></i><b>${esc(lineName(l))}</b></td><td class="e">${esc(l.from)} → ${esc(l.to)}</td><td>${l.n}</td><td>${km(l.len)}</td><td>${l.n > 1 ? km(l.len / (l.n - 1)) : '—'}</td><td>${l.det ? l.det.toFixed(2) : '—'}</td><td>${l.gok ? '完整' : '<span class="mute">不全</span>'}</td></tr>`).join('')}</tbody>`;
  // 从榜单和表格跳到一条线：如果它被当前的搜索或筛选藏起来了，先清掉筛选
  const jump = id => {
    const l = LS.find(x => x.id === +id);
    if (l && !match(l)) {
      q.value = ''; Object.keys(GRP).forEach(g => on.add(g));
      $('chips').querySelectorAll('button').forEach(b => { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); });
      draw();
    }
    select(+id, true); $('map').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };
  $('alltable').addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr) jump(tr.dataset.id); });
  document.querySelectorAll('.bus-lone').forEach(u => u.addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (b) jump(b.dataset.id); }));
  $('snap').textContent = D.snapshot;
})();
