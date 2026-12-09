// ===== 地铁形态研究 · 站间距全景：分布直方图 + 线路条形码 =====
(async function () {
  const data = await fetch('data/spacing.json').then(r => r.json());
  const C = data.cities;
  const NS = 'http://www.w3.org/2000/svg';
  const BAR = '#2997ff';
  const km = m => (m / 1000).toFixed(m < 10000 ? 2 : 1).replace(/\.?0+$/, '') + ' km';
  const mtxt = m => m >= 1000 ? km(m) : Math.round(m / 10) * 10 + ' m';
  const el = (tag, attrs = {}, text) => {
    const e = tag === 'svg' || ['rect', 'line', 'text', 'g', 'path', 'circle'].includes(tag) ? document.createElementNS(NS, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  };

  // ---------- 提示框（只用 textContent） ----------
  const tip = document.getElementById('tip');
  function showTip(x, y, rows) {
    tip.replaceChildren(...rows.map(([v, l]) => { const p = el('div'); p.append(el('b', {}, v), el('span', {}, l)); return p; }));
    tip.classList.add('on');
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(innerWidth - r.width - 12, Math.max(12, x + 14)) + 'px';
    tip.style.top = Math.max(12, y - r.height - 12) + 'px';
  }
  const hideTip = () => tip.classList.remove('on');
  const inner = e => { const cs = getComputedStyle(e); return e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };

  // ---------- 头部指标 ----------
  const byMed = [...C].sort((a, b) => a.median - b.median);
  const nLines = C.reduce((s, c) => s + c.lines.length, 0), nIv = C.reduce((s, c) => s + c.d.length, 0);
  document.getElementById('kpi').replaceChildren(...[
    [C.length, '座城市'], [nLines, '条线路'],
    [km(byMed[0].median), `站最密 · ${byMed[0].name}中位站距`],
    [km(byMed[byMed.length - 1].median), `站最疏 · ${byMed[byMed.length - 1].name}中位站距`],
  ].map(([v, l]) => { const d = el('div', { class: 'stat' }); d.append(el('b', {}, String(v)), el('span', {}, l)); return d; }));
  document.getElementById('fetched').textContent = `共 ${nLines} 条线路、${nIv} 段区间，数据抓取于 ${data.fetched}。`;

  // ---------- 各城市：按中位站距排序的区间图（P10 — P90，圆点是中位数） ----------
  const rank = document.getElementById('rank');
  function drawRank() {
    const W = inner(rank), LW = W < 560 ? 64 : 96, RW = 64, RH = 28, TOP = 24;
    const XMAX = Math.ceil(Math.max(...C.map(c => c.p90)) / 1000) * 1000;
    const H = TOP + byMed.length * RH + 4;
    const x = m => LW + (m / XMAX) * (W - LW - RW);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': '各城市站间距：按中位数排序，数值见下方表格' });
    for (let m = 0; m <= XMAX; m += 1000) {
      svg.append(el('line', { x1: x(m), x2: x(m), y1: TOP - 6, y2: H, class: 'grid' }));
      svg.append(el('text', { x: x(m), y: 12, class: 'tick', 'text-anchor': m ? 'middle' : 'start' }, `${m / 1000} km`));
    }
    byMed.forEach((c, i) => {
      const y = TOP + i * RH + RH / 2;
      const g = el('g', { class: 'rk', tabindex: 0 });
      g.setAttribute('aria-label', `${c.name}：中位 ${km(c.median)}，P10 ${mtxt(c.p10)}，P90 ${mtxt(c.p90)}`);
      g.dataset.tip = JSON.stringify([[km(c.median), `${c.name} · 中位站距`], [`${mtxt(c.p10)} – ${mtxt(c.p90)}`, 'P10 – P90'], [`${c.lines.length} 条线 · ${c.d.length} 段区间`, '']]);
      g.append(el('rect', { x: 0, y: y - RH / 2, width: W, height: RH, class: 'rk-hit' }));
      g.append(el('text', { x: 0, y: y + 5, class: c.country === 'cn' ? 'lab rk-lab' : 'lab rk-lab ovs' }, c.name));
      g.append(el('rect', { x: x(c.p10), y: y - 3, width: Math.max(2, x(c.p90) - x(c.p10)), height: 6, rx: 3, fill: BAR, opacity: .35 }));
      g.append(el('circle', { cx: x(c.median), cy: y, r: 5.5, fill: BAR, class: 'rk-dot' }));
      g.append(el('text', { x: W, y: y + 5, class: 'medlab', 'text-anchor': 'end' }, km(c.median)));
      svg.append(g);
    });
    rank.replaceChildren(svg);
  }
  for (const box of [rank]) {
    box.addEventListener('pointermove', e => { const t = e.target.closest('[data-tip]'); t ? showTip(e.clientX, e.clientY, JSON.parse(t.dataset.tip).filter(r => r[0])) : hideTip(); });
    box.addEventListener('pointerleave', hideTip);
    box.addEventListener('focusin', e => { const t = e.target.closest('[data-tip]'); if (t) { const r = t.getBoundingClientRect(); showTip(r.left + 120, r.top, JSON.parse(t.dataset.tip)); } });
    box.addEventListener('focusout', hideTip);
  }

  // ---------- 分布：每座城市一张小直方图，纵轴统一 ----------
  const STEP = 200, MAX = 4000, NB = MAX / STEP + 1; // 最后一档是 ≥ 4 km
  const bins = C.map(c => {
    const b = new Array(NB).fill(0);
    c.d.forEach(d => b[Math.min(NB - 1, Math.floor(d / STEP))]++);
    return b.map(n => ({ n, p: n / c.d.length }));
  });
  const yMax = Math.ceil(Math.max(...bins.flat().map(b => b.p)) * 20) / 20; // 向上取整到 5%
  const yTop = yMax * 1.08;
  const hist = document.getElementById('hist');

  function drawHist() {
    hist.replaceChildren(...C.map((c, i) => {
      const cell = el('div', { class: 'sp-mini' });
      const h = el('div', { class: 'sp-mini-h' });
      h.append(el('b', {}, c.name), el('span', {}, `${c.d.length} 段 · 中位 ${km(c.median)}`));
      cell.append(h);
      return cell;
    }));
    const cells = [...hist.children];
    cells.forEach((cell, i) => {
      const c = C[i];
      const W = inner(cell) || 280, RH = 72, AX = 18, H = RH + AX;
      const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `${c.name}站间距分布，中位 ${km(c.median)}` });
      const bw = W / NB, w = Math.max(2, Math.min(14, bw - 2));
      const y = p => RH - (p / yTop) * RH;
      for (let p = 0.1; p <= yMax + 1e-9; p += 0.1) {
        svg.append(el('line', { x1: 0, x2: W, y1: y(p), y2: y(p), class: 'grid' }));
        svg.append(el('text', { x: W, y: y(p) - 3, class: 'tick', 'text-anchor': 'end' }, `${Math.round(p * 100)}%`));
      }
      svg.append(el('line', { x1: 0, x2: W, y1: RH, y2: RH, class: 'axis' }));
      bins[i].forEach((b, j) => {
        if (!b.n) return;
        const hh = Math.max(1, (b.p / yTop) * RH), bx = j * bw + (bw - w) / 2, by = RH - hh, r = Math.min(3, hh, w / 2);
        const p = el('path', { class: 'bar', fill: BAR, tabindex: 0, d: `M${bx},${RH}V${by + r}Q${bx},${by} ${bx + r},${by}H${bx + w - r}Q${bx + w},${by} ${bx + w},${by + r}V${RH}Z` });
        const range = j === NB - 1 ? '≥ 4 km' : `${mtxt(j * STEP)}–${mtxt((j + 1) * STEP)}`;
        p.dataset.tip = JSON.stringify([[`${b.n} 段 · ${(b.p * 100).toFixed(1)}%`, `${c.name} · ${range}`]]);
        p.setAttribute('aria-label', `${c.name} ${range}：${b.n} 段区间，占 ${(b.p * 100).toFixed(1)}%`);
        svg.append(p);
      });
      const mx = (c.median / STEP) * bw;
      svg.append(el('line', { x1: mx, x2: mx, y1: 0, y2: RH, class: 'med' }));
      [[0, '0', 'start'], [1000, '1', 'middle'], [2000, '2', 'middle'], [3000, '3', 'middle'], [MAX, '≥ 4 km', 'end']]
        .forEach(([m, t, a]) => svg.append(el('text', { x: m === MAX ? W : (m / STEP) * bw, y: H - 2, class: 'tick', 'text-anchor': a }, t)));
      cell.append(svg);
    });
  }
  hist.addEventListener('pointermove', e => { const t = e.target.closest('[data-tip]'); t ? showTip(e.clientX, e.clientY, JSON.parse(t.dataset.tip)) : hideTip(); });
  hist.addEventListener('pointerleave', hideTip);
  hist.addEventListener('focusin', e => { const t = e.target.closest('[data-tip]'); if (t) { const r = t.getBoundingClientRect(); showTip(r.right, r.top, JSON.parse(t.dataset.tip)); } });
  hist.addEventListener('focusout', hideTip);

  // 城市数据表（直方图的表格视图）
  const ct = document.getElementById('citytable');
  const head = cols => { const tr = el('tr'); cols.forEach(c => tr.append(el('th', {}, c))); const th = el('thead'); th.append(tr); return th; };
  const ext = x => `${x.a} ⇄ ${x.b}（${x.line}，${mtxt(x.d)}）`;
  const ctb = el('tbody');
  C.forEach(c => {
    const tr = el('tr');
    [c.name, c.lines.length, c.d.length, mtxt(c.p10), mtxt(c.median), mtxt(c.p90), ext(c.shortest[0]), ext(c.longest[0])]
      .forEach((v, i) => tr.append(el('td', { class: i >= 1 && i <= 5 ? 'num' : i >= 6 ? 'wrap' : '' }, String(v))));
    ctb.append(tr);
  });
  ct.replaceChildren(head(['城市', '线路', '区间', '偏短（P10）', '中位', '偏长（P90）', '最短区间', '最长区间']), ctb);

  // ---------- 条形码 ----------
  const lines = C.flatMap(c => c.lines.map(l => {
    const st = l.st, len = st[st.length - 1][1];
    const gaps = st.slice(1).map((s, i) => s[1] - st[i][1]);
    return { ...l, city: c.name, len, avg: len / (st.length - 1), min: Math.min(...gaps), max: Math.max(...gaps), col: visible(l.colour) };
  }));
  let LMAX = 1; // 当前视图里最长线路的长度：同一视图内的线路共用比例尺
  let city = C[0].name, sortBy = 'name';
  const pickCity = document.getElementById('barCity');
  pickCity.replaceChildren(...C.map(c => el('option', { value: c.name }, `${c.name}（${c.lines.length} 条线）`)),
    el('option', { value: '全部' }, `全部城市（${lines.length} 条线）`));
  pickCity.value = city;
  pickCity.addEventListener('change', e => { city = e.target.value; drawBars(); });
  document.getElementById('sortBy').addEventListener('change', e => { sortBy = e.target.value; drawBars(); });
  const bars = document.getElementById('bars');
  const natural = (a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true });

  function drawBars() {
    const list = lines.filter(l => city === '全部' || l.city === city);
    const order = C.map(c => c.name);
    list.sort(sortBy === 'avg' ? (a, b) => a.avg - b.avg : sortBy === 'len' ? (a, b) => b.len - a.len
      : (a, b) => order.indexOf(a.city) - order.indexOf(b.city) || natural(a.label, b.label));
    const PW = Math.max(200, inner(bars) - (bars.clientWidth < 620 ? 0 : 260));
    LMAX = Math.max(...list.map(l => l.len));
    const sx = m => 2 + (m / LMAX) * (PW - 4);
    // 比例尺
    const scale = el('div', { class: 'bc-row bc-scale' });
    const ssvg = el('svg', { width: PW, height: 18, viewBox: `0 0 ${PW} 18`, 'aria-hidden': 'true' });
    // 刻度间距至少约 56 像素
    const stepKm = [5, 10, 20, 25, 50].find(k => (k * 1000 / LMAX) * PW >= 56) || 50;
    for (let k = 0; k * 1000 <= LMAX; k += stepKm) ssvg.append(el('text', { x: sx(k * 1000), y: 12, class: 'tick', 'text-anchor': k ? 'middle' : 'start' }, `${k} km`));
    scale.append(el('div', { class: 'bc-name' }), ssvg);
    const grouped = sortBy === 'name';
    const rows = [];
    list.forEach((l, i) => {
      if (grouped && city === '全部' && (i === 0 || list[i - 1].city !== l.city)) {
        rows.push(el('div', { class: 'bc-group' }, `${l.city} · ${list.filter(x => x.city === l.city).length} 条线`));
      }
      rows.push(row(l));
    });
    function row(l) {
      const row = el('div', { class: 'bc-row', tabindex: 0 });
      row.setAttribute('aria-label', `${l.label}：${l.st.length} 站，长 ${km(l.len)}，平均站距 ${mtxt(l.avg)}`);
      const name = el('div', { class: 'bc-name' });
      const dot = el('i'); dot.style.background = l.col;
      name.append(dot, el('span', {}, l.label));
      if (city === '全部' && !grouped) name.append(el('em', {}, l.city));
      const svg = el('svg', { width: PW, height: 22, viewBox: `0 0 ${PW} 22` });
      svg.append(el('line', { x1: sx(0), x2: sx(l.len), y1: 11, y2: 11, stroke: l.col, class: 'bc-base' }));
      l.st.forEach(s => svg.append(el('rect', { x: sx(s[1]) - 1, y: 3, width: 2, height: 16, rx: 1, fill: l.col })));
      const hl = el('rect', { x: -10, y: 0, width: 4, height: 22, rx: 2, class: 'bc-hl' });
      svg.append(hl);
      row.append(name, svg);
      row._l = l; row._sx = sx; row._hl = hl;
      return row;
    }
    bars.replaceChildren(scale, ...rows);
  }
  function pick(row, clientX) {
    const l = row._l, svg = row.querySelector('svg'), r = svg.getBoundingClientRect();
    const m = ((clientX - r.left - 2) / (r.width - 4)) * LMAX;
    let i = 0;
    l.st.forEach((s, j) => { if (Math.abs(s[1] - m) < Math.abs(l.st[i][1] - m)) i = j; });
    return i;
  }
  function tipFor(row, i, x, y) {
    const l = row._l, s = l.st[i];
    row._hl.setAttribute('x', row._sx(s[1]) - 2);
    const rows = [[s[0], `${l.label} · 第 ${i + 1} / ${l.st.length} 站`]];
    if (i > 0) rows.push([mtxt(s[1] - l.st[i - 1][1]), `距上一站 ${l.st[i - 1][0]}`]);
    if (i < l.st.length - 1) rows.push([mtxt(l.st[i + 1][1] - s[1]), `距下一站 ${l.st[i + 1][0]}`]);
    showTip(x, y, rows);
  }
  bars.addEventListener('pointermove', e => {
    const row = e.target.closest('.bc-row'); if (!row || !row._l) return hideTip();
    bars.querySelectorAll('.bc-row.on').forEach(r => r !== row && r.classList.remove('on'));
    row.classList.add('on');
    tipFor(row, pick(row, e.clientX), e.clientX, e.clientY);
  });
  bars.addEventListener('pointerleave', () => { hideTip(); bars.querySelectorAll('.bc-row.on').forEach(r => r.classList.remove('on')); });
  // 键盘：聚焦一行后用左右键逐站移动
  bars.addEventListener('keydown', e => {
    const row = e.target.closest('.bc-row'); if (!row || !row._l || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    row._i = Math.max(0, Math.min(row._l.st.length - 1, (row._i ?? -1) + (e.key === 'ArrowRight' ? 1 : -1)));
    const r = row.querySelector('svg').getBoundingClientRect();
    tipFor(row, row._i, r.left + row._sx(row._l.st[row._i][1]), r.top);
  });
  bars.addEventListener('focusout', hideTip);

  // 每条线的数据表（条形码的表格视图）
  const lt = document.getElementById('linetable'), ltb = el('tbody');
  lines.forEach(l => {
    const tr = el('tr');
    [l.city, l.label, l.st.length, km(l.len), mtxt(l.avg), mtxt(l.min), mtxt(l.max)]
      .forEach((v, i) => tr.append(el('td', { class: i >= 2 ? 'num' : '' }, String(v))));
    ltb.append(tr);
  });
  lt.replaceChildren(head(['城市', '线路', '车站', '长度', '平均站距', '最短', '最长']), ltb);

  // 太暗的线路颜色（如 Northern line 的黑色）在深色背景上提亮到 3:1 对比度
  function visible(hex) {
    let h = String(hex || '').trim().replace('#', '');
    if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, c => c + c);
    if (!/^[0-9a-f]{6}$/i.test(h)) h = '9aa0a6';
    let [r, g, b] = h.match(/../g).map(x => parseInt(x, 16));
    const lum = (r, g, b) => [r, g, b].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; })
      .reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
    const bg = lum(13, 13, 15);
    for (let t = 0; t < 1 && (lum(r, g, b) + .05) / (bg + .05) < 3; t += .05) {
      r = r + (255 - r) * .08; g = g + (255 - g) * .08; b = b + (255 - b) * .08;
    }
    return `rgb(${r | 0},${g | 0},${b | 0})`;
  }

  drawRank(); drawHist(); drawBars();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { drawRank(); drawHist(); drawBars(); }, 150); });
})();
