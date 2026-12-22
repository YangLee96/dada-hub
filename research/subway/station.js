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

  // ---------- 头部 ----------
  const nearest = s.near[0];
  // 没有数据的项不显示（中国、纽约、伦敦的车站没有编号体系）；编号比线路少时标「不全」
  const facts = [
    [s.l.length, '条线路'],
    s.codes.length && [s.codes.join(' · '), s.codes.length < s.l.length ? '车站编号（OSM 收录不全）' : '车站编号'],
    s.opened && [s.opened.slice(0, 4) + ' 年', '最早开通'],
    [nearest ? dist(nearest.d) : '> 1 km', nearest ? '到最近的车站（' + nearest.n + '）' : '到最近的车站']
  ].filter(Boolean);

  // ---------- 形态标签 ----------
  const flags = s.flags.length ? s.flags.map(f => `
    <li><a class="fchip c-${FORM[f.f].color}" href="form.html?id=${f.f}"><b>${f.f}</b>${esc(FORM[f.f].name)}</a><p>${esc(f.t)}</p></li>`).join('')
    : '<li class="calm"><p>按专题的规则，这个站是普通的中间站：不在环线或分叉处，两侧站距正常，没有快车通过不停，也没有同名的站。</p></li>';
  const cases = s.cases.length ? `<div class="st-cases"><span>专题案例里提到这个站：</span>${s.cases.map(c => `<a href="form.html?id=${c.f}">${c.f} ${esc(c.name)} · ${esc(c.title)}</a>`).join('')}</div>` : '';

  // ---------- 在线路上：前后站 + 条形码 ----------
  const spLines = Object.fromEntries(sp.cities.flatMap(c => c.lines.map(l => [l.k, l])));
  const lineCards = s.l.map(k => {
    const nb = s.nb[k] || [];
    const local = nb.filter(x => !x.x);
    const rows = nb.map(x => `<li>${link(x.id, x.n)}<span class="d">${dist(x.d)}</span>${x.x ? '<span class="tag">快车直达，中间站不停</span>' : ''}</li>`).join('');
    const end = nb.length === 1 ? '<span class="tag">终点站</span>' : local.length >= 3 ? '<span class="tag">多个方向</span>' : '';
    return `<div class="panel st-line" data-k="${esc(k)}">
      <div class="st-line-h">${badge(label(k), LM[k].colour)}<span class="full">${esc(label(k))}</span>${end}${code === 'bj' ? (TIMETABLE[k] === 'schedule' ? `<a class="st-ln-link" href="schedule.html?id=${encodeURIComponent(k)}&amp;sid=${encodeURIComponent(id)}">推算时刻表 ›</a>` : `<a class="st-ln-link" href="line.html?id=${encodeURIComponent(k)}&amp;st=${encodeURIComponent(s.n)}">${TIMETABLE[k] ? '推算时刻表' : '线路页'} ›</a>`) : code === 'ny' ? `<a class="st-ln-link" href="schedule.html?id=${encodeURIComponent(k)}&amp;sid=${encodeURIComponent(id)}">官方时刻表 ›</a>` : ''}</div>
      <ul class="st-nb">${rows || '<li class="mute">这条线的数据里没有前后站</li>'}</ul>
      <div class="st-bc" data-k="${esc(k)}"></div>
    </div>`;
  }).join('');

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
  <section class="fhero st-hero">
    <div class="crumb"><a href="../../">首页</a> › <a href="../">研究</a> › <a href="./">地铁</a> › <a href="stations.html">车站知识库</a> › ${esc(s.n)}</div>
    <span class="kicker">${esc(D.name)} · ${s.l.length} 条线路</span>
    <h1>${esc(s.n)}</h1>
    ${(al => al ? `<div class="alias">${al}</div>` : '')(aliasHTML(s.n, s.a, code))}
    ${s.n.includes(' / ') ? `<p class="st-complex">这是一个由通道连起来的换乘站群：几条线的车站原本各有站名，所以名字里用「/」把它们并列写出。</p>` : ''}
    <div class="st-badges">${s.l.map(k => badge(label(k), LM[k].colour)).join('')}</div>
    <div class="stats st-facts">${facts.map(([v, t]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(t)}</span></div>`).join('')}</div>
  </section>

  <section class="sec" id="recog">
    <div class="sec-h"><h2>形态标签。</h2><span class="crumb">这个站涉及专题里的哪些形态，点开看讲解</span></div>
    <div class="panel"><ul class="st-flags">${flags}</ul>${cases}</div>
  </section>

  <section class="sec" id="lines">
    <div class="sec-h"><h2>在线路上。</h2><span class="crumb">前后站和站间距（两站坐标的直线距离）；条形码里的白线是本站</span></div>
    <div class="st-lines">${lineCards}</div>
  </section>

  ${M3 ? `<section class="sec" id="struct">
    <div class="sec-h"><h2>车站结构。</h2><span class="crumb">${M3.simple ? '简化示意：OSM 里还没有出入口和站台，只画车站位置和线路走向' : '示意 3D：出入口和站台的平面位置是真实坐标，上下只表示层次顺序'}</span></div>
    <div class="panel s3-box"></div>
    <div class="st-s3">
      <div class="panel s3-side"><h3>出入口</h3><div class="sp-tablewrap s3-list"></div></div>
      <div class="panel s3-side"><h3>怎么看</h3><div class="s3-note"></div>
        <p class="s3-src">数据：OpenStreetMap（ODbL 1.0），抓取于 ${esc(S3.fetched)}。生成脚本 <code>tools/station3d.py</code>。</p></div>
    </div>
  </section>` : ''}

  <section class="sec" id="near">
    <div class="sec-h"><h2>附近。</h2><span class="crumb">1 公里内的车站；点地图上的车站可以直接跳过去</span></div>
    <div class="st-near">
      <div class="mapbox st-map"><div class="mapview"></div><div class="maploading">地图加载中…</div><div class="maphint">点击地图后可滚轮缩放</div></div>
      <div class="panel st-nearlist">${near ? `<ul>${near}</ul>` : '<p>1 公里内没有其他地铁站。</p>'}${same}</div>
    </div>
  </section>

  <section class="sec" id="src">
    <div class="panel st-src">
      <h3>资料来源</h3>
      <p>线路、车站和地图 © OpenStreetMap contributors（ODbL 1.0）；多语言站名、开通日期来自 Wikidata（CC0）。开通日期指整个车站，多家铁路共用的车站可能是最早一家开通的日期；车站编号只收地铁公司的，可能不全。数据抓取于 ${esc(D.fetched)}。</p>
      <div class="st-srclinks">${src}</div>
    </div>
  </section>`;

  // ---------- 车站结构 ----------
  if (M3) {
    const t = STATION3D.table(M3, LM, colour);
    root.querySelector('.s3-list').innerHTML = t.list;
    root.querySelector('.s3-note').innerHTML = t.note;
    STATION3D.render(root.querySelector('.s3-box'), M3, LM, colour);
  }

  // ---------- 条形码 ----------
  root.querySelectorAll('.st-bc').forEach(box => {
    const l = spLines[box.dataset.k];
    if (!l) return;
    const me = s.ln[box.dataset.k];
    const W = box.clientWidth, len = l.st[l.st.length - 1][1], col = colour(l.colour);
    const x = m => 4 + (m / len) * (W - 8);
    const ticks = l.st.map(p => p[0] === me ? '' : `<rect x="${x(p[1]) - 1}" y="8" width="2" height="14" rx="1" fill="${col}"><title>${esc(p[0])}</title></rect>`).join('');
    const mine = l.st.find(p => p[0] === me);
    box.innerHTML = `<svg width="${W}" height="30" viewBox="0 0 ${W} 30" role="img" aria-label="${esc(l.label)} 全线车站分布，白线是本站">
      <line x1="${x(0)}" x2="${x(len)}" y1="15" y2="15" stroke="${col}" stroke-opacity=".35"/>${ticks}
      ${mine ? `<rect x="${x(mine[1]) - 2}" y="3" width="4" height="24" rx="2" fill="#f5f5f7"><title>${esc(me)}</title></rect>` : ''}
    </svg>
    <div class="st-bc-ends"><span>${esc(l.st[0][0])}</span><span>全长 ${dist(len)}</span><span>${esc(l.st[l.st.length - 1][0])}</span></div>`;
  });

  // ---------- 地图 ----------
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
})();
