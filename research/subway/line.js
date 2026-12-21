// ===== 地铁 · 线路页：line.html?id=cn-bj-10[&st=车站名][&dir=inner][&day=weekday] =====
// 推算时刻表的数据由 tools/timetable/build.py 生成（research/subway/data/timetable/<key>.json）。
(async function () {
  const { esc, colour } = ST;
  const root = document.getElementById('ln-root');
  const q = new URLSearchParams(location.search);
  const key = q.get('id') || '';
  const fail = (h, p) => { root.innerHTML = `<section class="fhero"><h1>${h}</h1><p class="lede">${p}<a class="more" href="beijing.html">回到北京线网 ›</a></p></section>`; };
  if (!/^cn-bj-[a-z0-9]+$/.test(key)) return fail('没有这条线路', '');

  let geo, T = null;
  try {
    geo = await fetch(`geo/${key}.json`).then(r => { if (!r.ok) throw 0; return r.json(); });
  } catch (e) { return fail('没有这条线路', ''); }
  // 先看总览索引：只有「完成」或「数据不全」的线路才有推算时刻表文件（避免无谓的 404）
  try {
    const idx = await fetch('data/timetable/bj-index.json').then(r => r.json());
    const row = idx.lines.find(l => l.key === key);
    // 直线线路的推算时刻表和纽约一样是「每班车」格式，在 schedule.html 里画
    if (row && row.page === 'schedule') {
      const u = new URLSearchParams({ id: key });
      if (q.get('st')) u.set('st', q.get('st'));
      if (['weekday', 'weekend'].includes(q.get('day'))) u.set('day', q.get('day'));
      location.replace(`schedule.html?${u}`);
      return;
    }
    if (row && (row.status === 'done' || row.status === 'partial')) T = await fetch(`data/timetable/${key}.json`).then(r => (r.ok ? r.json() : null));
  } catch (e) { T = null; }

  const label = geo.label;
  const col = colour(T ? T.colour : geo.colour);
  document.title = `${label} · 北京线网 · 地铁 · DADA.YOU 创意台`;
  const crumb = `<div class="crumb"><a href="../../">首页</a> › <a href="../">研究</a> › <a href="./">地铁</a> › <a href="beijing.html">北京线网</a> › ${esc(label.replace(/^北京地铁\s*/, ''))}</div>`;
  const mapBox = '<div class="mapbox ln-map"><div class="mapview"></div><div class="maploading">地图加载中…</div><div class="maphint">点击地图后可滚轮缩放</div></div>';

  // ---------- 还没有推算时刻表的线路：只给走向和状态 ----------
  if (!T) {
    root.innerHTML = `<section class="fhero ln-hero" style="--lc:${col}">${crumb}
      <span class="kicker">北京 · 线路</span><h1><i class="ln-dot"></i>${esc(label)}</h1>
      <p class="lede">这条线的推算时刻表还没有做。北京线网的进度见 <a class="inline" href="beijing.html">北京线网</a>。</p></section>
      <section class="sec"><div class="sec-h"><h2>走向。</h2><span class="crumb">OpenStreetMap 线路数据</span></div><div class="panel ln-mappanel">${mapBox}</div></section>`;
    SUBWAY_MAP.lazy(root.querySelector('.ln-map'), { lines: [key], focus: [], mark: [] });
    return;
  }

  // ---------- 推算 ----------
  const ring = T.ring, n = ring.length, refI = ring.indexOf(T.ref);
  const hm = m => { m = Math.round(m); const h = Math.floor(m / 60) % 24; return `${h}:${String(m % 60).padStart(2, '0')}`; };
  const mm = s => { if (!s || /[—-]/.test(s)) return null; const [h, m] = s.split(':').map(Number); return (h < 4 ? h + 24 : h) * 60 + m; };
  const stepI = (i, dk) => (T.dirs[dk].order === 'ring' ? (i + 1) % n : (i - 1 + n) % n);
  const backI = (i, dk) => (T.dirs[dk].order === 'ring' ? (i - 1 + n) % n : (i + 1) % n);
  // 一班车经过的 [车站序号, 分钟]；最后一点若回到参照站，是下一圈的起点（标 cont）
  function path(tr, dk) {
    const seg = T.seg[dk], pts = [];
    let i = refI, t = tr.t;
    const back = [];
    for (let k = 0; k < tr.b; k++) { const j = backI(i, dk); t -= seg[j] / 60; back.unshift([j, t]); i = j; }
    pts.push(...back, [refI, tr.t, 'ref']);
    i = refI; t = tr.t;
    for (let k = 0; k < tr.f; k++) {
      t += seg[i] / 60; i = stepI(i, dk);
      pts.push([i, t, i === refI ? 'cont' : (k === tr.f - 1 && tr.term ? 'end' : '')]);
    }
    return pts;
  }
  const cache = {};
  const trainsOf = (day, dk) => cache[day + dk] || (cache[day + dk] = T.days[day][dk].map(tr => ({ ...tr, p: path(tr, dk) })));
  // 某站某方向的发车（终到站不算发车；回到参照站的点属于下一圈）
  function departures(day, dk, si) {
    const out = [];
    trainsOf(day, dk).forEach(tr => tr.p.forEach(([i, t, tag]) => {
      if (i === si && tag !== 'cont' && tag !== 'end') out.push({ t, term: tr.term, official: tag === 'ref' });
    }));
    return out.sort((a, b) => a.t - b.t);
  }

  // ---------- 状态 ----------
  const state = {
    dir: T.dirs[q.get('dir')] ? q.get('dir') : 'inner',
    day: ['weekday', 'weekend'].includes(q.get('day')) ? q.get('day') : 'weekday',
    st: ring.includes(q.get('st')) ? q.get('st') : T.ref,
    win: null // null = 全天；否则 [起, 止] 分钟
  };
  const DAYN = { weekday: '工作日', weekend: '双休日' };
  const dirName = dk => `${T.dirs[dk].name}（${T.dirs[dk].sense}）`;

  // ---------- 头部数字 ----------
  const offM = T.interval.filter(x => x.official).reduce((s, x) => s + x.m, 0);
  const estM = T.interval.filter(x => !x.official).reduce((s, x) => s + x.m, 0);
  const loopMin = Math.round((T.calib.inner.loop_min + T.calib.outer.loop_min) / 2);
  function minGap(day, dk, h0, h1) {
    const ts = T.days[day][dk].map(x => x.t).filter(t => t >= h0 * 60 && t < h1 * 60).sort((a, b) => a - b);
    let g = Infinity; for (let i = 1; i < ts.length; i++) g = Math.min(g, ts[i] - ts[i - 1]);
    return isFinite(g) ? g : null;
  }
  const peakGap = Math.min(minGap('weekday', 'inner', 7, 10), minGap('weekday', 'outer', 7, 10));
  const facts = [
    [String(n), '座车站'],
    [`${(offM / 1000).toFixed(1)} km`, `官网站距合计（${T.interval.filter(x => x.official).length} 段；另有 1 段约 ${(estM / 1000).toFixed(1)} km 未公开）`],
    [`约 ${loopMin} 分`, '环行一周（按官网末班车推算）'],
    [`${peakGap} 分`, '工作日早高峰最短间隔（苏州街站官方时刻表）']
  ];

  // ---------- 页面骨架 ----------
  const fp = T.facts.service_pattern;
  root.innerHTML = `
  <section class="fhero ln-hero" style="--lc:${col}">
    ${crumb}
    <span class="kicker">北京 · ${n} 站 · 环线</span>
    <h1><i class="ln-dot"></i>${esc(label)}</h1>
    <div class="ln-banner" role="note"><span class="tag-est">推算</span> 只有${esc(T.ref)}站的班次来自北京地铁官网，其他车站是按站间距离算出来的。仅供研究，乘车以现场广播为准。</div>
    <div class="stats ln-facts">${facts.map(([v, t]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(t)}</span></div>`).join('')}</div>
    <div class="ln-pattern">
      <h3>运营方式</h3>
      <ul>
        <li><a class="lb" href="form.html?id=T2">T2 双向环线</a> 内环（顺时针，官网写「开往车道沟方向」）和外环（逆时针，「开往巴沟方向」）两个方向都绕全线环行，没有终点站。</li>
        <li><a class="lb" href="form.html?id=T6">T6 大小交路</a> 不是固定的大小交路，但工作日早晚高峰后有一批车次中途终到：内环在成寿寺，外环在宋家庄、车道沟（多半是回车辆段）；深夜车次在巴沟、成寿寺、车道沟终到。这些车次开到中途站就结束运行，不再绕完一圈。</li>
        <li class="mute">${esc(fp.history.text)}</li>
      </ul>
    </div>
  </section>

  <section class="sec" id="diagram">
    <div class="sec-h"><h2>运行图。</h2><span class="crumb">横轴是时间，纵轴是车站；每条斜线是一班车。实线来自官方时刻表在参照站的车次，斜率按站距推算</span></div>
    <div class="ln-ctrl">
      <div class="tabs" id="dirTabs">${Object.keys(T.dirs).map(dk => `<button class="tab" type="button" data-v="${dk}">${esc(dirName(dk))}</button>`).join('')}</div>
      <div class="tabs" id="dayTabs">${Object.keys(DAYN).map(d => `<button class="tab" type="button" data-v="${d}">${DAYN[d]}</button>`).join('')}</div>
      <div class="ln-win"><button class="btn" type="button" id="winPrev" aria-label="前一小时">‹</button><select id="winSel" aria-label="时间范围"></select><button class="btn" type="button" id="winNext" aria-label="后一小时">›</button></div>
    </div>
    <div class="panel ln-dia"><div id="dia"></div><div class="ln-legend" id="legend"></div></div>
  </section>

  <section class="sec" id="station">
    <div class="sec-h"><h2>车站发车。</h2><span class="crumb">选一个车站，看两个方向的每一班车</span></div>
    <div class="ln-ctrl"><label class="ln-pick">车站 <select id="stSel" aria-label="选择车站">${ring.map(s => `<option${s === state.st ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></label><span id="stLink"></span></div>
    <div class="ln-deps" id="deps"></div>
  </section>

  <section class="sec" id="headway">
    <div class="sec-h"><h2>行车间隔。</h2><span class="crumb">按 ${esc(T.ref)}站官方时刻表逐小时统计；每格是这个小时的班次数和相邻两班的间隔范围</span></div>
    <div class="sp-tablewrap"><table class="sp-table ln-hw" id="hw"></table></div>
    <p class="sp-note">历史数据：北京市交通委员会 2020-04-20 发布，10 号线工作日早高峰最小运行间隔由 2 分缩至 1 分 45 秒，晚高峰仍为 2 分（<a class="inline" href="${esc(T.facts.peak_min_headway[0].url)}" target="_blank" rel="noopener noreferrer">来源 ↗</a>）。现行时刻表里早高峰最短为 ${peakGap} 分。</p>
  </section>

  <section class="sec" id="map">
    <div class="sec-h"><h2>走向。</h2><span class="crumb">OpenStreetMap 线路数据；白点是参照站 ${esc(T.ref)}</span></div>
    <div class="panel ln-mappanel">${mapBox}</div>
  </section>

  <section class="sec" id="method">
    <details class="fold">
    <summary><b>怎么推算的</b><span>哪些数字是官方的、哪些是推算的，和官方首末车差多少；点开看</span></summary>
    <div class="method">
      <div class="panel"><h3>哪些是官方的</h3><ul class="ln-src">
        <li><b>${esc(T.ref)}站每一班车的时刻和终点</b>：北京地铁官网车站页的「列车时刻表」图片（两个方向 × 工作日 / 双休日，共四张），逐格转录。${Object.entries(T.timetable_src).map(([dk, v]) => Object.entries(v).map(([d, x]) => `<a class="inline" href="${esc(x.image)}" target="_blank" rel="noopener noreferrer">${esc(T.dirs[dk].name)}${DAYN[d]} ↗</a>`).join(' ')).join(' ')}</li>
        <li><b>各站首车、末车</b>：官网「首末车时间」（<a class="inline" href="https://www.bjsubway.com/station/smcsj/" target="_blank" rel="noopener noreferrer">bjsubway.com ↗</a>）。</li>
        <li><b>站间距离</b>：官网「站间公里数」（<a class="inline" href="https://www.bjsubway.com/station/zjgls/" target="_blank" rel="noopener noreferrer">bjsubway.com ↗</a>），44 段；巴沟—苏州街一段官网表里没有，用 OSM 坐标直线距离约 ${(estM / 1000).toFixed(1)} km 代替。</li>
        <li><b>内环 = 顺时针</b>：${esc(T.sources.sense.text)}（<a class="inline" href="${esc(T.sources.sense.url)}" target="_blank" rel="noopener noreferrer">来源 ↗</a>）。</li>
      </ul><p class="sp-note">官网时刻表图上原文：「${esc(T.sources.page_note)}」。${esc(T.sources.legend_note)} 访问日期 ${esc(T.sources.accessed)}。</p></div>
      <div class="panel"><h3>哪些是推算的</h3><ul class="ln-src">
        <li><b>站间运行时间</b>：加速度、减速度 ${T.model.accel} m/s²，最高 ${T.model.vmax_kmh} km/h（官方最高速度本次没找到，用常见值），停站 ${T.dwell.normal_s} 秒、换乘站 ${T.dwell.interchange_s} 秒；再整体放大，使官网末班车在两站之间的时间对上（内环 ${esc(T.calib.inner.from)}→${esc(T.calib.inner.to)} ${T.calib.inner.official_min} 分，放大 ${T.calib.inner.scale} 倍；外环 ${esc(T.calib.outer.from)}→${esc(T.calib.outer.to)} ${T.calib.outer.official_min} 分，放大 ${T.calib.outer.scale} 倍）。环行一周约内环 ${T.calib.inner.loop_min} 分、外环 ${T.calib.outer.loop_min} 分。</li>
        <li><b>其他车站的时刻</b> = 参照站时刻 ± 推算的运行时间。当天第一圈的车次往回推到它出发的地方，只保留不早于该站官方首车的部分。图例没写终点的车次按继续环行处理；中途出入车辆段的位置没有公开，不画。</li>
        <li><b>和官方对比</b>：推算出的各站首车与官网首末车表平均差 ${T.validation.inner.first_train_mae_min} 分（内环）/ ${T.validation.outer.first_train_mae_min} 分（外环），最大 ${Math.max(T.validation.inner.first_train_max_min, T.validation.outer.first_train_max_min)} 分；按终点分的末班车平均差 ${T.validation.inner.last_by_terminus_mae_min} 分 / ${T.validation.outer.last_by_terminus_mae_min} 分。</li>
        ${(T.facts.checks || []).map(c => `<li><b>抽查 ${esc(c.station)}站</b>：${esc(c.result)}（<a class="inline" href="${esc(c.image)}" target="_blank" rel="noopener noreferrer">官网时刻表 ↗</a>）</li>`).join('')}
      </ul></div>
    </div>
    </details>
  </section>`;

  SUBWAY_MAP.lazy(root.querySelector('.ln-map'), { lines: [key], focus: [T.ref], mark: [T.ref] });

  // ---------- 运行图（SVG） ----------
  const dia = document.getElementById('dia'), legend = document.getElementById('legend');
  const winSel = document.getElementById('winSel');
  const dayRange = () => {
    let a = Infinity, b = -Infinity;
    ['inner', 'outer'].forEach(dk => trainsOf(state.day, dk).forEach(tr => { a = Math.min(a, tr.p[0][1]); b = Math.max(b, tr.p[tr.p.length - 1][1]); }));
    return [Math.floor(a / 60) * 60, Math.ceil(b / 60) * 60];
  };
  function fillWin() {
    const [a, b] = dayRange();
    const opts = ['<option value="">全天</option>'];
    for (let h = a; h < b; h += 60) opts.push(`<option value="${h}">${hm(h)}–${hm(h + 60)}</option>`);
    winSel.innerHTML = opts.join('');
    winSel.value = state.win ? String(state.win[0]) : '';
  }
  const TERMC = { 巴沟: '#30d158', 成寿寺: '#ff453a', 车道沟: '#ff9f0a', 宋家庄: '#64d2ff' };
  function drawDia() {
    const W = Math.max(320, dia.clientWidth), narrow = W < 560;
    const L = narrow ? 70 : 96, R = 10, TP = 22, rowH = narrow ? 11 : 13, H = TP + n * rowH + 26;
    const [d0, d1] = dayRange();
    const [t0, t1] = state.win || [d0, d1];
    const x = t => L + (t - t0) / (t1 - t0) * (W - L - R);
    // y：环线按 ring 顺序排，巴沟在顶部和底部各出现一次（第 0 行和第 n 行）
    const y = r => TP + r * rowH;
    const dk = state.dir;
    let g = '';
    // 网格：每小时（窗口内每 10 分钟）
    const stepM = state.win ? 10 : 60;
    for (let t = Math.ceil(t0 / stepM) * stepM; t <= t1; t += stepM) {
      g += `<line class="gl${t % 60 ? ' m' : ''}" x1="${x(t)}" x2="${x(t)}" y1="${TP}" y2="${y(n)}"/>`;
      if (!state.win || t % 60 === 0 || !narrow) g += `<text class="gt" x="${x(t)}" y="${y(n) + 16}" text-anchor="middle">${state.win ? hm(t) : Math.floor(t / 60) % 24}</text>`;
    }
    for (let r = 0; r <= n; r++) {
      const s = ring[r % n], show = !narrow || r % 2 === 0 || s === T.ref || s === state.st || r === n;
      g += `<line class="gs${s === T.ref ? ' ref' : ''}${s === state.st ? ' sel' : ''}" x1="${L}" x2="${W - R}" y1="${y(r)}" y2="${y(r)}"/>`;
      if (show) g += `<text class="gn${s === T.ref ? ' ref' : ''}${s === state.st ? ' sel' : ''}" x="${L - 6}" y="${y(r) + 3.5}" text-anchor="end">${esc(s)}</text>`;
    }
    // 车次
    let lines = '', nTr = 0;
    trainsOf(state.day, dk).forEach(tr => {
      const segs = []; let cur = [];
      tr.p.forEach(([i, t], k) => {
        if (k > 0) {
          const pi = tr.p[k - 1][0];
          // 跨过巴沟（ring 的首尾）：在第 n 行和第 0 行之间断开
          if (T.dirs[dk].order === 'ring' && pi === n - 1 && i === 0) { cur.push([t, n]); segs.push(cur); cur = [[t, 0]]; return; }
          if (T.dirs[dk].order !== 'ring' && pi === 0 && i === n - 1) { segs.push(cur); cur = [[tr.p[k - 1][1], n], [t, i]]; return; }
        }
        cur.push([t, i]);
      });
      segs.push(cur);
      const c = tr.term ? TERMC[tr.term] || '#fff' : col;
      let vis = false;
      segs.forEach(sg => {
        if (sg.length < 2 || sg[sg.length - 1][0] < t0 || sg[0][0] > t1) return;
        vis = true;
        lines += `<polyline points="${sg.map(([t, r]) => `${x(t).toFixed(1)},${y(r).toFixed(1)}`).join(' ')}" stroke="${c}"/>`;
      });
      if (vis) nTr++;
    });
    dia.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)} ${esc(dirName(dk))} ${DAYN[state.day]} 推算运行图"><defs><clipPath id="clp"><rect x="${L}" y="0" width="${W - L - R}" height="${H}"/></clipPath></defs>${g}<g class="tr" clip-path="url(#clp)">${lines}</g></svg>`;
    const terms = [...new Set(T.days[state.day][dk].map(x => x.term).filter(Boolean))];
    legend.innerHTML = `<span><i style="background:${col}"></i>继续环行</span>${terms.map(t => `<span><i style="background:${TERMC[t] || '#fff'}"></i>终到${esc(t)}</span>`).join('')}<span class="mute">${nTr} 班车 · 白线是参照站 ${esc(T.ref)}（官方时刻）</span>`;
  }

  // ---------- 车站发车表 ----------
  function drawDeps() {
    const si = ring.indexOf(state.st);
    const sid = T.stid[state.st];
    document.getElementById('stLink').innerHTML = sid ? `<a class="more" href="station.html?id=${encodeURIComponent(sid)}">${esc(state.st)}站资料 ›</a>` : '';
    document.getElementById('deps').innerHTML = Object.keys(T.dirs).map(dk => {
      const deps = departures(state.day, dk, si);
      const off = T.official[dk].st[state.st] || {};
      const byH = {};
      deps.forEach(d => { const h = Math.floor(Math.round(d.t) / 60); (byH[h] = byH[h] || []).push(d); });
      const isRef = state.st === T.ref;
      const halves = (T.official[dk].half || []).map((h, k) => off.half && off.half[k] && !/[—-]/.test(off.half[k]) ? `终到${esc(h)} ${esc(off.half[k])}` : '').filter(Boolean);
      return `<div class="panel ln-dep">
        <div class="ln-dep-h"><b>${esc(dirName(dk))}</b><span>${esc(T.dirs[dk].official_label)}</span></div>
        <div class="ln-off">官方首车 <b>${esc(off.first || '—')}</b> · 末车（全程）<b>${esc(off.last || '—')}</b>${halves.length ? ' · ' + halves.join(' · ') : ''}</div>
        <div class="ln-tag ${isRef ? 'ok' : ''}">${isRef ? '这一站的时刻来自官方时刻表' : `推算：${esc(T.ref)}站官方时刻 ± 站间运行时间`}</div>
        <table class="ln-tt"><tbody>${Object.keys(byH).sort((a, b) => a - b).map(h => `<tr><th>${h % 24}</th><td>${byH[h].map(d => {
          const m = String(Math.round(d.t) % 60).padStart(2, '0');
          return d.term ? `<span class="tm" style="--tc:${TERMC[d.term] || '#fff'}" title="终点 ${esc(d.term)}">${m}</span>` : `<span>${m}</span>`;
        }).join('')}</td></tr>`).join('')}</tbody></table>
        <div class="ln-legend">${[...new Set(deps.map(d => d.term).filter(Boolean))].map(t => `<span><i style="background:${TERMC[t] || '#fff'}"></i>终点${esc(t)}</span>`).join('')}<span class="mute">${deps.length} 班 · ${DAYN[state.day]}</span></div>
      </div>`;
    }).join('');
  }

  // ---------- 间隔表 ----------
  function drawHw() {
    const rows = [];
    const hours = new Set();
    const by = {};
    Object.keys(T.dirs).forEach(dk => ['weekday', 'weekend'].forEach(day => {
      const ts = T.days[day][dk].map(x => x.t).sort((a, b) => a - b);
      const m = {};
      ts.forEach(t => { const h = Math.floor(t / 60); (m[h] = m[h] || []).push(t); hours.add(h); });
      by[dk + day] = m;
    }));
    const hs = [...hours].sort((a, b) => a - b);
    const cell = (m, h) => {
      const a = m[h] || [];
      if (!a.length) return '<td class="mute">—</td>';
      const g = a.slice(1).map((t, i) => t - a[i]);
      return `<td><b>${a.length} 班</b><span>${g.length ? `间隔 ${Math.min(...g)}–${Math.max(...g)} 分` : ''}</span></td>`;
    };
    rows.push(`<thead><tr><th>时段</th>${Object.keys(T.dirs).map(dk => ['weekday', 'weekend'].map(day => `<th>${esc(T.dirs[dk].name)} · ${DAYN[day]}</th>`).join('')).join('')}</tr></thead>`);
    rows.push('<tbody>' + hs.map(h => `<tr><th>${h % 24}:00</th>${Object.keys(T.dirs).map(dk => ['weekday', 'weekend'].map(day => cell(by[dk + day], h)).join('')).join('')}</tr>`).join('') + '</tbody>');
    document.getElementById('hw').innerHTML = rows.join('');
  }

  // ---------- 交互 ----------
  const sync = () => {
    document.querySelectorAll('#dirTabs .tab').forEach(b => b.classList.toggle('on', b.dataset.v === state.dir));
    document.querySelectorAll('#dayTabs .tab').forEach(b => b.classList.toggle('on', b.dataset.v === state.day));
    const u = new URL(location.href);
    u.searchParams.set('dir', state.dir); u.searchParams.set('day', state.day); u.searchParams.set('st', state.st);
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
  document.getElementById('stSel').addEventListener('change', e => { state.st = e.target.value; sync(); drawDia(); drawDeps(); });
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(drawDia, 150); });
  all(); drawHw();
})();
