// ===== 地铁 · 官方时刻表线路页：schedule.html?id=us-ny-a[&st=车站序号][&dir=0][&day=weekday] =====
// 数据由 tools/timetable/gtfs_nyc.py 从运营方发布的 GTFS 生成（research/subway/data/timetable/<key>.json），
// 每一站每一班车的时刻都是官方排班，不做推算。
(async function () {
  const { esc, colour } = ST;
  const root = document.getElementById('sc-root');
  const q = new URLSearchParams(location.search);
  const key = q.get('id') || '';
  const fail = (h, p) => { root.innerHTML = `<section class="fhero"><h1>${h}</h1><p class="lede">${p}<a class="more" href="newyork.html">回到纽约线网 ›</a></p></section>`; };
  if (!/^us-ny-[a-z0-9]+$/.test(key)) return fail('没有这条线路', '');
  let T;
  try { T = await fetch(`data/timetable/${key}.json`).then(r => { if (!r.ok) throw 0; return r.json(); }); } catch (e) { return fail('没有这条线路', ''); }

  const S = T.stations, n = S.length, col = colour(T.colour);
  const short = T.routes[0].short;
  const label = `纽约地铁 ${short === 'S' ? T.routes[0].long : short + ' 线'}`;
  document.title = `${label} · 纽约线网 · 地铁 · DADA.YOU 创意台`;
  const DAYN = { weekday: '工作日', saturday: '周六', sunday: '周日' };
  const hm = m => { m = Math.round(m); return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`; };
  const brk = new Set(T.brk);

  // 每一班车展开成 [[车站序号, 分钟], ...]（数据里是半分钟为单位的增量）
  const cache = {};
  function trains(day, dk) {
    const k = day + dk;
    if (cache[k]) return cache[k];
    return (cache[k] = T.days[day][dk].map(tr => {
      const p = T.pats[tr[0]];
      let t = tr[2];
      const pts = p.map((si, i) => { if (i) t += tr[2 + i]; return [si, t / 2]; });
      return { route: T.routes[tr[1]].short, pts, term: p[p.length - 1] };
    }));
  }
  const days = Object.keys(DAYN).filter(d => T.days[d]['0'].length + T.days[d]['1'].length);

  // 终点配色：每个方向按班次多少排，第一个用线路色
  const PAL = ['#ff9f0a', '#30d158', '#64d2ff', '#bf5af2', '#ff453a', '#ffd60a', '#ac8e68'];
  const termCol = {};
  ['0', '1'].forEach(dk => {
    const c = {};
    days.forEach(d => trains(d, dk).forEach(tr => { c[tr.term] = (c[tr.term] || 0) + 1; }));
    Object.entries(c).sort((a, b) => b[1] - a[1]).forEach(([si], i) => { termCol[dk + ':' + si] = i ? PAL[(i - 1) % PAL.length] : col; });
  });
  const tc = (dk, si) => termCol[dk + ':' + si] || '#fff';

  const state = {
    dir: ['0', '1'].includes(q.get('dir')) ? q.get('dir') : '0',
    day: days.includes(q.get('day')) ? q.get('day') : days[0],
    st: /^\d+$/.test(q.get('st') || '') && +q.get('st') < n ? +q.get('st')
      : q.get('sid') && S.some(s => s.sid === q.get('sid')) ? S.findIndex(s => s.sid === q.get('sid')) : T.trunk,
    win: null
  };
  const dirName = dk => `${T.dirs[dk].name}（${T.dirs[dk].en}）`;

  function departures(day, dk, si) {
    const out = [];
    trains(day, dk).forEach(tr => tr.pts.forEach(([i, t], k) => { if (i === si && k < tr.pts.length - 1) out.push({ t, term: tr.term, route: tr.route }); }));
    return out.sort((a, b) => a.t - b.t);
  }
  function arrivalsEnd(day, dk, si) { // 终到这一站的车次数（发车表里不算）
    return trains(day, dk).filter(tr => tr.term === si).length;
  }

  // ---------- 头部 ----------
  const nTr = d => T.days[d]['0'].length + T.days[d]['1'].length;
  function medGap(day, si, h0, h1) {
    const g = [];
    ['0', '1'].forEach(dk => {
      const ts = departures(day, dk, si).map(x => x.t).filter(t => t >= h0 * 60 && t < h1 * 60);
      for (let i = 1; i < ts.length; i++) g.push(ts[i] - ts[i - 1]);
    });
    if (!g.length) return null;
    g.sort((a, b) => a - b);
    return g[Math.floor(g.length / 2)];
  }
  const peak = days.includes('weekday') ? medGap('weekday', T.trunk, 7, 10) : null;
  const allT = days.flatMap(d => ['0', '1'].flatMap(dk => trains(d, dk)));
  const h24 = days.includes('weekday') && new Set(['0', '1'].flatMap(dk => trains('weekday', dk).map(tr => Math.floor(tr.pts[0][1] / 60) % 24))).size === 24;
  const facts = [
    [String(n), '座车站（含只有部分车次停靠的）'],
    [String(nTr(days[0])), `${DAYN[days[0]]}班次（两个方向合计）`],
    [peak ? `${+peak.toFixed(1)} 分` : '—', `工作日早高峰 7–10 点 ${esc(S[T.trunk].n)}站的间隔中位数`],
    [h24 ? '24 小时' : `${hm(Math.min(...allT.map(t => t.pts[0][1])))}–${hm(Math.max(...allT.map(t => t.pts[t.pts.length - 1][1])))}`, h24 ? '通宵运营（深夜班次少、部分区段停驶）' : '运营时间（全线最早发车 / 最晚到达）']
  ];
  const v = T.source.valid.map(s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`);
  const crumb = `<div class="crumb"><a href="../../">首页</a> › <a href="../">研究</a> › <a href="./">地铁</a> › <a href="newyork.html">纽约线网</a> › ${esc(short === 'S' ? T.routes[0].long : short)}</div>`;

  root.innerHTML = `
  <section class="fhero ln-hero" style="--lc:${col}">
    ${crumb}
    <span class="kicker">纽约 · ${n} 站 · ${esc(T.routes.map(r => r.long).join(' / '))}</span>
    <h1><i class="ln-dot"></i>${esc(label)}</h1>
    <div class="ln-banner ok" role="note"><b>官方时刻表</b>：每一站每一班车都来自 MTA 发布的排班数据（GTFS，版本 ${esc(T.source.version)}，适用 ${v[0]} 至 ${v[1]}），不是推算。遇到施工、改线时以 MTA 当日公告为准。</div>
    <div class="stats ln-facts">${facts.map(([a, b]) => `<div class="stat"><b>${esc(a)}</b><span>${b}</span></div>`).join('')}</div>
    <div class="ln-pattern">
      <h3>运营方式（MTA 原文）</h3>
      <ul>${T.routes.map(r => `<li><b>${esc(r.short)}</b> ${esc(r.desc)} <a class="inline" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">MTA ↗</a></li>`).join('')}</ul>
    </div>
  </section>

  <section class="sec" id="diagram">
    <div class="sec-h"><h2>运行图。</h2><span class="crumb">横轴是时间，纵轴是车站；每条斜线是一班车，颜色表示终点。全部来自官方排班</span></div>
    <div class="ln-ctrl">
      <div class="tabs" id="dirTabs">${['0', '1'].map(dk => `<button class="tab" type="button" data-v="${dk}">${esc(dirName(dk))}</button>`).join('')}</div>
      <div class="tabs" id="dayTabs">${days.map(d => `<button class="tab" type="button" data-v="${d}">${DAYN[d]}</button>`).join('')}</div>
      <div class="ln-win"><button class="btn" type="button" id="winPrev" aria-label="前一小时">‹</button><select id="winSel" aria-label="时间范围"></select><button class="btn" type="button" id="winNext" aria-label="后一小时">›</button></div>
    </div>
    <div class="panel ln-dia"><div id="dia"></div><div class="ln-legend" id="legend"></div></div>
    ${T.brk.length ? '<p class="sp-note">这条线有支线：纵轴上每条支线排成单独一段，列车开上支线时斜线会断开、在支线那一段接着画。</p>' : ''}
  </section>

  <section class="sec" id="station">
    <div class="sec-h"><h2>车站发车。</h2><span class="crumb">选一个车站，看两个方向的每一班车；颜色表示终点</span></div>
    <div class="ln-ctrl"><label class="ln-pick">车站 <select id="stSel" aria-label="选择车站">${S.map((s, i) => `<option value="${i}"${i === state.st ? ' selected' : ''}>${esc(s.n)}</option>`).join('')}</select></label><span id="stLink"></span></div>
    <div class="ln-deps" id="deps"></div>
  </section>

  <section class="sec" id="headway">
    <div class="sec-h"><h2>行车间隔。</h2><span class="crumb">在所选车站逐小时统计：班次数和相邻两班的间隔范围</span></div>
    <div class="sp-tablewrap"><table class="sp-table ln-hw" id="hw"></table></div>
  </section>

  <section class="sec" id="map">
    <div class="sec-h"><h2>走向。</h2><span class="crumb">OpenStreetMap 线路数据</span></div>
    <div class="panel ln-mappanel"><div class="mapbox ln-map"><div class="mapview"></div><div class="maploading">地图加载中…</div><div class="maphint">点击地图后可滚轮缩放</div></div></div>
  </section>

  <section class="sec" id="method">
    <div class="sec-h"><h2>数据从哪来。</h2></div>
    <div class="method">
      <div class="panel"><h3>官方排班</h3><ul class="ln-src">
        <li><b>每一班车在每一站的时刻</b>：${esc(T.source.name)}（<a class="inline" href="${esc(T.source.dev)}" target="_blank" rel="noopener noreferrer">MTA 开发者数据 ↗</a>，<a class="inline" href="${esc(T.source.url)}" target="_blank" rel="noopener noreferrer">下载 ↗</a>）。版本 ${esc(T.source.version)}，适用 ${v[0]} 至 ${v[1]}。</li>
        <li><b>工作日 / 周六 / 周日</b>：GTFS 里的三套排班；节假日按 MTA 规定改用周六或周日排班。</li>
        <li><b>时刻精度</b>：GTFS 精确到 30 秒，发车表里四舍五入到分钟。凌晨 0–4 点的车次算在前一天的排班里（例如工作日表里的「1:20」是周二凌晨，接周一的车）。</li>
        <li><b>北行 / 南行</b>：MTA 的方向约定（${esc(T.dirs['0'].note)}）。</li>
      </ul></div>
      <div class="panel"><h3>这一页做了什么</h3><ul class="ln-src">
        <li><b>纵轴车站顺序</b>：把全部停站模式按北行方向合并，以班次最多的一种为主干，支线排在两头。</li>
        <li><b>车站链接</b>：GTFS 车站按坐标对到车站知识库（OSM），${S.filter(s => s.sid).length} / ${n} 个对上。</li>
        <li><b>没有做的</b>：实时到站、临时施工改线（GTFS 实时数据才有），这里只有计划排班。</li>
      </ul></div>
    </div>
  </section>`;

  SUBWAY_MAP.lazy(root.querySelector('.ln-map'), { lines: [key], focus: S[T.trunk].osm ? [S[T.trunk].osm] : [], mark: [] });

  // ---------- 运行图 ----------
  const dia = document.getElementById('dia'), legend = document.getElementById('legend'), winSel = document.getElementById('winSel');
  const dayRange = () => {
    let a = Infinity, b = -Infinity;
    ['0', '1'].forEach(dk => trains(state.day, dk).forEach(tr => { a = Math.min(a, tr.pts[0][1]); b = Math.max(b, tr.pts[tr.pts.length - 1][1]); }));
    return [Math.floor(a / 60) * 60, Math.ceil(b / 60) * 60];
  };
  function fillWin() {
    const [a, b] = dayRange();
    const o = ['<option value="">全天</option>'];
    for (let h = a; h < b; h += 60) o.push(`<option value="${h}">${hm(h)}–${hm(h + 60)}</option>`);
    winSel.innerHTML = o.join('');
    winSel.value = state.win ? String(state.win[0]) : '';
  }
  function drawDia() {
    const W = Math.max(320, dia.clientWidth), narrow = W < 560;
    const L = narrow ? 92 : 150, R = 10, TP = 14, rowH = narrow ? 10 : 12, H = TP + (n - 1) * rowH + 30;
    const [d0, d1] = dayRange();
    const [t0, t1] = state.win || [d0, d1];
    const x = t => L + (t - t0) / (t1 - t0) * (W - L - R);
    const y = r => TP + (n - 1 - r) * rowH; // 北在上
    const dk = state.dir;
    let g = '';
    const stepM = state.win ? 10 : 60;
    for (let t = Math.ceil(t0 / stepM) * stepM; t <= t1; t += stepM) {
      g += `<line class="gl${t % 60 ? ' m' : ''}" x1="${x(t)}" x2="${x(t)}" y1="${TP}" y2="${y(0)}"/>`;
      if (!state.win || t % 60 === 0 || !narrow) g += `<text class="gt" x="${x(t)}" y="${y(0) + 18}" text-anchor="middle">${state.win ? hm(t) : Math.floor(t / 60) % 24}</text>`;
    }
    for (let r = 0; r < n; r++) {
      const sel = r === state.st, tr = r === T.trunk;
      g += `<line class="gs${tr ? ' ref' : ''}${sel ? ' sel' : ''}" x1="${L}" x2="${W - R}" y1="${y(r)}" y2="${y(r)}"/>`;
      if (!narrow || r % 2 === 0 || sel || tr) {
        const nm = S[r].n.length > (narrow ? 14 : 24) ? S[r].n.slice(0, narrow ? 13 : 23) + '…' : S[r].n;
        g += `<text class="gn${tr ? ' ref' : ''}${sel ? ' sel' : ''}" x="${L - 6}" y="${y(r) + 3.5}" text-anchor="end">${esc(nm)}</text>`;
      }
    }
    let lines = '', vis = 0;
    trains(state.day, dk).forEach(tr => {
      const p = tr.pts;
      if (p[p.length - 1][1] < t0 || p[0][1] > t1) return;
      const segs = [[p[0]]];
      for (let k = 1; k < p.length; k++) {
        const a = p[k - 1][0], b = p[k][0];
        if (brk.has(`${Math.min(a, b)}-${Math.max(a, b)}`)) segs.push([]);
        segs[segs.length - 1].push(p[k]);
      }
      const c = tc(dk, tr.term), dash = /X$/.test(tr.route) ? ' stroke-dasharray="4 2"' : '';
      segs.forEach(sg => { if (sg.length > 1) lines += `<polyline points="${sg.map(([i, t]) => `${x(t).toFixed(1)},${y(i).toFixed(1)}`).join(' ')}" stroke="${c}"${dash}/>`; });
      vis++;
    });
    dia.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)} ${esc(dirName(dk))} ${DAYN[state.day]} 运行图"><defs><clipPath id="clp"><rect x="${L}" y="0" width="${W - L - R}" height="${H}"/></clipPath></defs>${g}<g class="tr" clip-path="url(#clp)">${lines}</g></svg>`;
    const terms = {};
    trains(state.day, dk).forEach(tr => { terms[tr.term] = (terms[tr.term] || 0) + 1; });
    const xr = T.routes.filter(r => /X$/.test(r.short));
    legend.innerHTML = Object.entries(terms).sort((a, b) => b[1] - a[1]).map(([si, c]) => `<span><i style="background:${tc(dk, +si)}"></i>终点 ${esc(S[si].n)} · ${c} 班</span>`).join('') +
      (xr.length ? `<span class="mute">虚线是 ${xr.map(r => esc(r.short)).join('、')} 快车</span>` : '') + `<span class="mute">${vis} 班车在图上 · 白线是 ${esc(S[T.trunk].n)}</span>`;
  }

  // ---------- 车站发车表 ----------
  function drawDeps() {
    const si = state.st, s = S[si];
    document.getElementById('stLink').innerHTML = s.sid ? `<a class="more" href="station.html?id=${encodeURIComponent(s.sid)}">${esc(s.osm || s.n)}站资料 ›</a>` : '';
    document.getElementById('deps').innerHTML = ['0', '1'].map(dk => {
      const deps = departures(state.day, dk, si);
      const ends = arrivalsEnd(state.day, dk, si);
      const byH = {};
      deps.forEach(d => { const m = Math.round(d.t), h = Math.floor(m / 60); (byH[h] = byH[h] || []).push({ ...d, m }); });
      const terms = [...new Set(deps.map(d => d.term))];
      return `<div class="panel ln-dep">
        <div class="ln-dep-h"><b>${esc(dirName(dk))}</b><span>开往 ${esc(T.dirs[dk].heads.slice(0, 3).join(' / '))}</span></div>
        <div class="ln-off">${deps.length ? `首班 <b>${hm(deps[0].t)}</b> · 末班 <b>${hm(deps[deps.length - 1].t)}</b> · ${deps.length} 班` : '这个方向没有从本站发出的车'}${ends ? ` · 另有 ${ends} 班在本站终到` : ''}</div>
        <div class="ln-tag ok">官方排班 · ${DAYN[state.day]}</div>
        <table class="ln-tt"><tbody>${Object.keys(byH).sort((a, b) => a - b).map(h => `<tr><th>${h % 24}</th><td>${byH[h].map(d => {
          const mm = String(d.m % 60).padStart(2, '0');
          const main = terms.length < 2 || tc(dk, d.term) === col;
          return `<span class="${main ? '' : 'tm'}" style="--tc:${tc(dk, d.term)}" title="${esc(d.route)} · 终点 ${esc(S[d.term].n)}">${mm}${/X$/.test(d.route) ? '<sup>◆</sup>' : ''}</span>`;
        }).join('')}</td></tr>`).join('')}</tbody></table>
        <div class="ln-legend">${terms.map(t => `<span><i style="background:${tc(dk, t)}"></i>终点 ${esc(S[t].n)}</span>`).join('')}${deps.some(d => /X$/.test(d.route)) ? '<span class="mute">◆ 快车</span>' : ''}</div>
      </div>`;
    }).join('');
  }

  // ---------- 间隔表（所选车站） ----------
  function drawHw() {
    const by = {}, hours = new Set();
    ['0', '1'].forEach(dk => days.forEach(day => {
      const m = {};
      departures(day, dk, state.st).forEach(d => { const h = Math.floor(d.t / 60); (m[h] = m[h] || []).push(d.t); hours.add(h); });
      by[dk + day] = m;
    }));
    const hs = [...hours].sort((a, b) => a - b);
    const cell = (m, h) => {
      const a = m[h] || [];
      if (!a.length) return '<td class="mute">—</td>';
      const g = a.slice(1).map((t, i) => t - a[i]);
      const f = x => +x.toFixed(1);
      return `<td><b>${a.length} 班</b><span>${g.length ? `间隔 ${f(Math.min(...g))}–${f(Math.max(...g))} 分` : ''}</span></td>`;
    };
    document.getElementById('hw').innerHTML = `<thead><tr><th>${esc(S[state.st].n)}</th>${['0', '1'].map(dk => days.map(d => `<th>${esc(T.dirs[dk].name)} · ${DAYN[d]}</th>`).join('')).join('')}</tr></thead>` +
      '<tbody>' + hs.map(h => `<tr><th>${h % 24}:00</th>${['0', '1'].map(dk => days.map(d => cell(by[dk + d], h)).join('')).join('')}</tr>`).join('') + '</tbody>';
  }

  // ---------- 交互 ----------
  const sync = () => {
    document.querySelectorAll('#dirTabs .tab').forEach(b => b.classList.toggle('on', b.dataset.v === state.dir));
    document.querySelectorAll('#dayTabs .tab').forEach(b => b.classList.toggle('on', b.dataset.v === state.day));
    const u = new URL(location.href);
    u.searchParams.set('dir', state.dir); u.searchParams.set('day', state.day); u.searchParams.set('st', String(state.st)); u.searchParams.delete('sid');
    history.replaceState(null, '', u);
  };
  const all = () => { sync(); fillWin(); drawDia(); drawDeps(); };
  document.getElementById('dirTabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) { state.dir = b.dataset.v; all(); } });
  document.getElementById('dayTabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) { state.day = b.dataset.v; state.win = null; all(); } });
  winSel.addEventListener('change', () => { const v = winSel.value; state.win = v ? [+v, +v + 60] : null; drawDia(); });
  const shift = d => {
    const opts = [...winSel.options].map(o => o.value).filter(Boolean);
    if (!opts.length) return;
    let i = state.win ? opts.indexOf(String(state.win[0])) + d : (d > 0 ? 0 : opts.length - 1);
    i = Math.max(0, Math.min(opts.length - 1, i));
    state.win = [+opts[i], +opts[i] + 60]; winSel.value = opts[i]; drawDia();
  };
  document.getElementById('winPrev').addEventListener('click', () => shift(-1));
  document.getElementById('winNext').addEventListener('click', () => shift(1));
  document.getElementById('stSel').addEventListener('change', e => { state.st = +e.target.value; sync(); drawDia(); drawDeps(); drawHw(); });
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(drawDia, 150); });
  all(); drawHw();
})();
