// ===== 车站知识库 · 车站页：station.html?id=tk-n1926277346 =====
(async function () {
  const { esc, short, colour, badge, dist, aliasHTML, cityOf, CITY_ORDER, TIMETABLE } = ST;
  const root = document.getElementById('st-root');
  const id = new URLSearchParams(location.search).get('id') || '';
  const code = cityOf(id);
  const notFound = () => {
    root.innerHTML = '<section class="fhero"><h1>没有这个车站</h1><p class="lede"><a class="more" href="stations.html">回到车站知识库搜索 ›</a></p></section>';
  };
  if (!CITY_ORDER.includes(code)) return notFound();
  let D, sp, forms;
  try {
    [D, sp, forms] = await Promise.all([
    fetch(`data/stations/${code}.json`).then(r => r.json()),
    fetch('data/spacing.json').then(r => r.json()).catch(() => ({ cities: [] })),
    fetch('data/forms.json').then(r => r.json())
    ]);
  } catch (e) {
    root.innerHTML = '<section class="fhero"><h1>车站资料没加载出来</h1><p class="lede">可能是网络问题，刷新一下再试。<a class="more" href="stations.html">回到车站知识库 ›</a></p></section>';
    return;
  }
  const s = D.st[id];
  if (!s) return notFound();
  // 车站结构示意（3D）：目前只有北京几个试点站，数据由 tools/station3d.py 生成
  const S3 = ST.STATION3D_CITIES.includes(code)
    ? await fetch(`data/station3d/${code}.json`).then(r => (r.ok ? r.json() : null)).catch(() => null) : null;
  let M3 = S3 && S3.stations[id];
  // OSM 里没有出入口和站台的车站：简化示意，只画车站位置和穿过车站的线路走向（OSM 线路数据，站页地图本来就要加载）
  if (!M3 && S3 && S3.skipped && S3.skipped[id]) {
    const R0 = 260, c = s.ll, kx = 111320 * Math.cos(c[0] * Math.PI / 180), ky = 110540;
    const loc = p => [(p[1] - c[1]) * kx, (p[0] - c[0]) * ky];
    const near = (a, b) => { // 线段到车站点的最近距离
      const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / L)) : 0;
      return Math.hypot(a[0] + t * dx, a[1] + t * dy);
    };
    const tracks = [];
    (await Promise.all(s.l.map(k => SUBWAY_MAP.geo(k)))).forEach((g, i) => {
      if (!g) return;
      g.lines.forEach(pl => {
        let run = [];
        for (let j = 1; j < pl.length; j++) {
          const a = loc(pl[j - 1]), b = loc(pl[j]);
          if (near(a, b) <= R0) { if (!run.length) run.push(a); run.push(b); }
          else if (run.length) { tracks.push({ line: s.l[i], pts: run }); run = []; }
        }
        if (run.length) tracks.push({ line: s.l[i], pts: run });
      });
    });
    M3 = { n: s.n, ll: c, entrances: [], platforms: [], tracks, simple: true };
  }
  const LM = D.lines;
  const label = k => LM[k].label;
  const FORM = Object.fromEntries(forms.forms.map(f => [f.id, { name: f.name, color: forms.layers.find(l => l.id === f.layer).color }]));
  document.title = `${s.n} · ${D.name} · 车站知识库 · 地铁 · DADA.YOU 创意台`;
  const link = (sid, n) => `<a href="station.html?id=${encodeURIComponent(sid)}">${esc(n)}</a>`;

  // ---------- 头部：一行信息条 ----------
  const nearest = s.near[0];
  const yr = d => d.slice(0, 4) + ' 年';
  const opened = s.opened ? `<b>${yr(s.opened)}</b>开通${s.opened_all ? `<em>（整个车站 ${yr(s.opened_all)}，多半是先开的 JR / 国铁）</em>` : ''}`
    : s.opened_all ? `<b>${yr(s.opened_all)}</b>开通<em>（整个车站最早的日期，多半是先开的 JR / 国铁）</em>`
    : '<span class="mute">开通年份未查到</span>';
  const facts = [
    `<b>${s.l.length}</b> 条线路`,
    s.codes.length && `编号 <b>${esc(s.codes.join(' · '))}</b>${s.codes.length < s.l.length ? '<em>（OSM 收录不全）</em>' : ''}`,
    opened,
    nearest ? `离 ${link(nearest.id, nearest.n)} <b>${dist(nearest.d)}</b>` : '1 公里内没有别的车站'
  ].filter(Boolean);

  // ---------- 形态标签 ----------
  const flags = s.flags.length ? s.flags.map(f => `
    <li><a class="fchip c-${FORM[f.f].color}" href="form.html?id=${f.f}"><b>${f.f}</b>${esc(FORM[f.f].name)}</a><p>${esc(f.t)}</p></li>`).join('')
    : '<li class="calm"><p>普通的中间站：不在环线或分叉处，两侧站距正常，没有快车通过不停，也没有同名的站。</p></li>';
  const cases = s.cases.length ? `<div class="st-cases"><span>专题案例里提到这个站：</span>${s.cases.map(c => `<a href="form.html?id=${c.f}">${c.f} ${esc(c.name)} · ${esc(c.title)}</a>`).join('')}</div>` : '';

  // ---------- 在线路上：前后站 + 条形码 ----------
  const spLines = Object.fromEntries(sp.cities.flatMap(c => c.lines.map(l => [l.k, l])));
  // 每条线三行：徽章 + 开通年份 + 链接；前后站横排；一条细条形码。线多（纽约时报广场 12 条）时先显示 6 条
  const lineCard = k => {
    const nb = s.nb[k] || [];
    const local = nb.filter(x => !x.x);
    const end = nb.length === 1 ? '<span class="tag">终点站</span>' : local.length >= 3 ? '<span class="tag">多个方向</span>' : '';
    const go = code === 'bj' ? (TIMETABLE[k] === 'schedule' ? `<a class="st-ln-link" href="schedule.html?id=${encodeURIComponent(k)}&amp;sid=${encodeURIComponent(id)}">推算时刻表 ›</a>` : `<a class="st-ln-link" href="line.html?id=${encodeURIComponent(k)}&amp;st=${encodeURIComponent(s.n)}">${TIMETABLE[k] ? '推算时刻表' : '线路页'} ›</a>`) : code === 'ny' ? `<a class="st-ln-link" href="schedule.html?id=${encodeURIComponent(k)}&amp;sid=${encodeURIComponent(id)}">时刻表 ›</a>` : '';
    const nbs = nb.map(x => `<span>${link(x.id, x.n)} <em>${dist(x.d)}</em>${x.x ? ' <i class="tag">快车直达</i>' : ''}</span>`).join('');
    return `<div class="st-line" data-k="${esc(k)}">
      <div class="st-line-h">${badge(label(k), LM[k].colour)}${s.lo && s.lo[k] ? `<span class="st-yr">${s.lo[k].slice(0, 4)} 年开通</span>` : ''}${end}${go}</div>
      <div class="st-nb2">${nbs || '<span class="mute">这条线的数据里没有前后站</span>'}</div>
      <div class="st-bc" data-k="${esc(k)}"></div>
    </div>`;
  };
  const lineCards = s.l.slice(0, 6).map(lineCard).join('') + (s.l.length > 6
    ? `<details class="st-more-lines"><summary>另外 ${s.l.length - 6} 条线</summary>${s.l.slice(6).map(lineCard).join('')}</details>` : '');

  // ---------- 附近 ----------
  const near = s.near.map(x => `<li>${link(x.id, x.n)}<span class="d">${dist(x.d)}</span><span class="lbs">${x.l.map(k => badge(label(k), LM[k].colour)).join('')}</span></li>`).join('');
  const same = s.same.length ? `<div class="st-same"><h3>同名的其他车站</h3><ul>${s.same.map(sid => {
    const o = D.st[sid];
    return `<li>${link(sid, o.n)}<span class="lbs">${o.l.map(k => badge(label(k), LM[k].colour)).join('')}</span></li>`;
  }).join('')}</ul></div>` : '';

  // ---------- 来源 ----------
  const src = [
    ...s.osm.map(o => `<a href="https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[o[0]]}/${o.slice(1)}" target="_blank" rel="noopener noreferrer">OSM ${esc(o)} ↗</a>`),
    ...s.wd.map(q => `<a href="https://www.wikidata.org/wiki/${esc(q)}" target="_blank" rel="noopener noreferrer">Wikidata ${esc(q)} ↗</a>`)
  ].join('');

  root.innerHTML = `
  <section class="st-head">
    <div class="crumb"><a href="../../">首页</a> › <a href="../">研究</a> › <a href="./">地铁</a> › <a href="stations.html">车站知识库</a> › ${esc(s.n)}</div>
    <div class="st-title"><h1${[...s.n].length > 18 ? ' class="long"' : ''}>${esc(s.n)}</h1><span class="kicker">${esc(D.name)}</span>${(al => al ? `<div class="alias">${al}</div>` : '')(aliasHTML(s.n, s.a, code))}</div>
    <div class="st-meta"><span class="st-badges">${s.l.map(k => badge(label(k), LM[k].colour)).join('')}</span>${facts.map(f => `<span class="st-fact">${f}</span>`).join('')}</div>
    ${s.n.includes(' / ') ? `<p class="st-complex">由通道连起来的换乘站群：几条线的车站原本各有站名，所以用「/」并列写出。</p>` : ''}
  </section>

  <section class="st-dash">
    <div class="panel st-vis">
      <div class="st-tabs" role="tablist">
        ${M3 ? '<button type="button" role="tab" data-t="s3" class="on">车站结构</button>' : ''}<button type="button" role="tab" data-t="map"${M3 ? '' : ' class="on"'}>附近地图</button>
        <span class="st-vis-note">${M3 ? (M3.simple ? '简化示意：OSM 里还没有出入口和站台' : '平面是真实坐标，上下只表示层次顺序') : ''}</span>
      </div>
      ${M3 ? '<div class="st-pane" data-p="s3"><div class="s3-box"></div></div>' : ''}
      <div class="st-pane" data-p="map"${M3 ? ' hidden' : ''}><div class="mapbox st-map"><div class="mapview"></div><div class="maploading">地图加载中…</div><div class="maphint">点击地图后可滚轮缩放；点车站直接跳过去</div></div></div>
    </div>
    <div class="st-side">
      <div class="panel st-card"><h3>在线路上 <small>前后站和站距</small></h3><div class="st-lines">${lineCards}</div></div>
      ${M3 ? `<div class="panel st-card"><h3>出入口 <small>${M3.simple ? 'OSM 里还没有' : M3.entrances.length + ' 个'}</small></h3><div class="s3-list"></div></div>` : ''}
      <div class="panel st-card"><h3>形态标签</h3><ul class="st-flags">${flags}</ul>${cases}</div>
      <div class="panel st-card"><h3>附近 <small>1 公里内</small></h3><div class="st-nearlist">${near ? `<ul>${near}</ul>` : '<p class="mute">1 公里内没有其他地铁站。</p>'}${same}</div></div>
    </div>
  </section>

  <section class="sec st-foot">
    <details class="fold">
      <summary><b>怎么看 · 资料来源</b><span>结构示意怎么画的、数据从哪来</span></summary>
      <div class="panel">
        ${M3 ? '<div class="s3-note"></div>' : ''}
        <p>线路、车站和地图 © OpenStreetMap contributors（ODbL 1.0）；多语言站名、开通日期来自 Wikidata（CC0）：优先用这个站在各条线上的开通日期，没有时用整个车站的日期；整个车站的日期如果比本市地铁还早（多半是 JR / 国铁），页面上会注明；车站编号只收地铁公司的，可能不全。车站资料抓取于 ${esc(D.fetched)}${S3 ? `，结构示意抓取于 ${esc(S3.fetched)}（<code>tools/station3d.py</code>）` : ''}。</p>
        <div class="st-srclinks">${src}</div>
      </div>
    </details>
  </section>`;

  // ---------- 左侧面板：车站结构 / 附近地图 两个标签 ----------
  let mapReady = null;
  const showTab = t => {
    root.querySelectorAll('.st-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    root.querySelectorAll('.st-pane').forEach(p => { p.hidden = p.dataset.p !== t; });
    root.querySelector('.st-vis-note').hidden = t !== 's3';
    if (t === 'map') (mapReady = mapReady || initMap()).then(m => m && m.invalidateSize());
  };
  root.querySelector('.st-tabs').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (b) showTab(b.dataset.t); });

  // ---------- 车站结构 ----------
  if (M3) {
    const t = STATION3D.table(M3, LM, colour);
    root.querySelector('.s3-list').innerHTML = t.list;
    root.querySelector('.s3-note').innerHTML = t.note;
    STATION3D.render(root.querySelector('.s3-box'), M3, LM, colour);
  }

  // ---------- 条形码（折叠里的线展开时再画：折叠时宽度是 0）----------
  const drawBc = box => {
    const l = spLines[box.dataset.k];
    if (!l) return;
    const me = s.ln[box.dataset.k];
    const W = box.clientWidth, len = l.st[l.st.length - 1][1], col = colour(l.colour);
    const x = m => 4 + (m / len) * (W - 8);
    const ticks = l.st.map(p => p[0] === me ? '' : `<rect x="${x(p[1]) - 1}" y="8" width="2" height="14" rx="1" fill="${col}"><title>${esc(p[0])}</title></rect>`).join('');
    const mine = l.st.find(p => p[0] === me);
    box.innerHTML = `<svg width="${W}" height="20" viewBox="0 0 ${W} 20" role="img" aria-label="${esc(l.label)} 全线车站分布，白线是本站">
      <line x1="${x(0)}" x2="${x(len)}" y1="10" y2="10" stroke="${col}" stroke-opacity=".35"/>${ticks.replace(/y="8" width="2" height="14"/g, 'y="5" width="2" height="10"')}
      ${mine ? `<rect x="${x(mine[1]) - 2}" y="1" width="4" height="18" rx="2" fill="#f5f5f7"><title>${esc(me)}</title></rect>` : ''}
    </svg>
    <div class="st-bc-ends"><span>${esc(l.st[0][0])}</span><span>全长 ${dist(len)}</span><span>${esc(l.st[l.st.length - 1][0])}</span></div>`;
  };
  root.querySelectorAll('.st-bc').forEach(box => { if (box.clientWidth) drawBc(box); });
  root.querySelector('.st-more-lines')?.addEventListener('toggle', e => e.target.querySelectorAll('.st-bc').forEach(box => { if (!box.firstChild) drawBc(box); }));

  // ---------- 地图（切到「附近地图」时才建：Leaflet 需要可见的容器）----------
  async function initMap() {
  const box = root.querySelector('.st-map'), view = box.querySelector('.mapview');
  const keys = [...new Set([...s.l, ...s.near.flatMap(x => x.l)])];
  const geos = (await Promise.all(keys.map(k => SUBWAY_MAP.geo(k)))).filter(Boolean);
  box.querySelector('.maploading')?.remove();
  const map = L.map(view, { zoomControl: false, scrollWheelZoom: false });
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'tiles-dark',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
  }).addTo(map);
  geos.forEach(g => {
    const col = colour(g.colour);
    g.lines.forEach(pts => {
      L.polyline(pts, { color: col, weight: 9, opacity: 0.16, interactive: false }).addTo(map);
      L.polyline(pts, { color: col, weight: 3.4, opacity: 0.95, interactive: false }).addTo(map);
    });
  });
  const here = L.latLng(s.ll), nearIds = new Set(s.near.map(x => x.id));
  Object.entries(D.st).forEach(([sid, o]) => {
    if (sid === id || here.distanceTo(o.ll) > 2500) return;
    const m = L.circleMarker(o.ll, { radius: nearIds.has(sid) ? 5.5 : 4, color: '#e5e5ea', weight: 2, fillColor: '#000', fillOpacity: 1 }).addTo(map);
    m.bindTooltip(o.n, { permanent: nearIds.has(sid), direction: 'top', offset: [0, -6], className: 'st-label' });
    m.on('click', () => { location.href = 'station.html?id=' + encodeURIComponent(sid); });
  });
  L.circleMarker(s.ll, { radius: 8, color: '#fff', weight: 3, fillColor: colour(LM[s.l[0]].colour), fillOpacity: 1 }).addTo(map)
    .bindTooltip(s.n, { permanent: true, direction: 'bottom', offset: [0, 8], className: 'st-label k' });
  if (s.near.length) map.fitBounds(L.latLngBounds([s.ll, ...s.near.map(x => D.st[x.id].ll)]).pad(0.25), { maxZoom: 16 });
  else map.setView(s.ll, 15);
  map.on('click', () => map.scrollWheelZoom.enable());
  map.on('mouseout', () => map.scrollWheelZoom.disable());
    return map;
  }
  if (!M3) showTab('map');
})();
