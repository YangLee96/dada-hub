// ===== 地铁形态研究 · 站间距全景：分布直方图 + 线路条形码 =====
(async function () {
  const data = await fetch('data/spacing.json').then(r => r.json());
  const C = data.cities;
  const NS = 'http://www.w3.org/2000/svg';
  const BAR = '#2997ff';
  const km = m => (m / 1000).toFixed(m < 10000 ? 2 : 1).replace(/\.?0+$/, '') + ' km';
  const mtxt = m => m >= 1000 ? km(m) : Math.round(m / 10) * 10 + ' m';
  const el = (tag, attrs = {}, text) => {
    const e = tag === 'svg' || ['rect', 'line', 'text', 'g', 'path'].includes(tag) ? document.createElementNS(NS, tag) : document.createElement(tag);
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
  document.getElementById('kpi').replaceChildren(...C.map(c => {
    const d = el('div', { class: 'stat' });
    d.append(el('b', {}, km(c.median)), el('span', {}, `${c.name} · 中位站距`));
    return d;
  }));
  document.getElementById('fetched').textContent = `共 ${C.reduce((s, c) => s + c.lines.length, 0)} 条线路、${C.reduce((s, c) => s + c.d.length, 0)} 段区间，数据抓取于 ${data.fetched}。`;

  // ---------- 分布：七座城市的小倍数直方图 ----------
  const STEP = 200, MAX = 4000, NB = MAX / STEP + 1; // 最后一档是 ≥ 4 km
  const bins = C.map(c => {
    const b = new Array(NB).fill(0);
    c.d.forEach(d => b[Math.min(NB - 1, Math.floor(d / STEP))]++);
    return b.map(n => ({ n, p: n / c.d.length }));
  });
  const yMax = Math.ceil(Math.max(...bins.flat().map(b => b.p)) * 20) / 20; // 向上取整到 5%
  const yTop = yMax * 1.18; // 顶部留给中位数标注
  const hist = document.getElementById('hist');

  function drawHist() {
    const W = inner(hist), LW = W < 560 ? 0 : 150, PW = W - LW, RH = 96, GAP = 26, AX = 28;
    const H = C.length * (RH + GAP) + AX;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': '七座城市的站间距分布直方图，数值见下方表格' });
    const bw = PW / NB, w = Math.min(24, bw - 2);
    const x = m => LW + (m / STEP) * bw;
    C.forEach((c, i) => {
      const top = i * (RH + GAP) + (LW ? 0 : 18), y = p => top + RH - (p / yTop) * RH;
      const g = el('g');
      // 网格：10% 一条
      for (let p = 0.1; p <= yMax + 1e-9; p += 0.1) {
        g.append(el('line', { x1: LW, x2: W, y1: y(p), y2: y(p), class: 'grid' }));
        g.append(el('text', { x: W, y: y(p) - 4, class: 'tick', 'text-anchor': 'end' }, `${Math.round(p * 100)}%`));
      }
      g.append(el('line', { x1: LW, x2: W, y1: top + RH, y2: top + RH, class: 'axis' }));
      if (LW) {
        g.append(el('text', { x: 0, y: top + RH - 34, class: 'lab' }, c.name));
        g.append(el('text', { x: 0, y: top + RH - 14, class: 'lab2' }, `${c.d.length} 段区间`));
      } else g.append(el('text', { x: 0, y: top - 6, class: 'lab' }, `${c.name} · ${c.d.length} 段区间`));
      bins[i].forEach((b, j) => {
        if (!b.n) return;
        const h = Math.max(1, (b.p / yTop) * RH), bx = LW + j * bw + (bw - w) / 2, by = top + RH - h, r = Math.min(4, h, w / 2);
        // 4px 圆角数据端，基线端是直角
        const p = el('path', { class: 'bar', fill: BAR, tabindex: 0, d: `M${bx},${top + RH}V${by + r}Q${bx},${by} ${bx + r},${by}H${bx + w - r}Q${bx + w},${by} ${bx + w},${by + r}V${top + RH}Z` });
        const range = j === NB - 1 ? '≥ 4 km' : `${mtxt(j * STEP)}–${mtxt((j + 1) * STEP)}`;
        p.dataset.tip = JSON.stringify([[`${b.n} 段 · ${(b.p * 100).toFixed(1)}%`, `${c.name} · ${range}`]]);
        p.setAttribute('aria-label', `${c.name} ${range}：${b.n} 段区间，占 ${(b.p * 100).toFixed(1)}%`);
        g.append(p);
      });
      // 中位数竖线 + 标注
      const mx = x(c.median);
      g.append(el('line', { x1: mx, x2: mx, y1: top - 4, y2: top + RH, class: 'med' }));
      g.append(el('text', { x: mx + 6, y: top + 8, class: 'medlab' }, `中位 ${km(c.median)}`));
      svg.append(g);
    });
    // 共享横轴
    const ay = C.length * (RH + GAP) - GAP + (LW ? 0 : 18) + 20;
    for (let m = 0; m <= MAX; m += 1000) svg.append(el('text', { x: x(m), y: ay, class: 'tick', 'text-anchor': m ? 'middle' : 'start' }, m === MAX ? '≥ 4 km' : `${m / 1000} km`));
    hist.replaceChildren(svg);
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
  const LMAX = Math.max(...lines.map(l => l.len));
  let city = '全部', sortBy = 'name';
  const tabs = document.getElementById('cityTabs');
  tabs.replaceChildren(...['全部', ...C.map(c => c.name)].map(n => { const b = el('button', { class: 'tab', type: 'button' }, n); b.dataset.city = n; return b; }));
  tabs.addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) { city = b.dataset.city; drawBars(); } });
  document.getElementById('sortBy').addEventListener('change', e => { sortBy = e.target.value; drawBars(); });
  const bars = document.getElementById('bars');
  const natural = (a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true });

  function drawBars() {
    tabs.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.city === city));
    const list = lines.filter(l => city === '全部' || l.city === city);
    const order = C.map(c => c.name);
    list.sort(sortBy === 'avg' ? (a, b) => a.avg - b.avg : sortBy === 'len' ? (a, b) => b.len - a.len
      : (a, b) => order.indexOf(a.city) - order.indexOf(b.city) || natural(a.label, b.label));
    const PW = Math.max(200, inner(bars) - (bars.clientWidth < 620 ? 0 : 260));
    const sx = m => 2 + (m / LMAX) * (PW - 4);
    // 比例尺
    const scale = el('div', { class: 'bc-row bc-scale' });
    const ssvg = el('svg', { width: PW, height: 18, viewBox: `0 0 ${PW} 18`, 'aria-hidden': 'true' });
    const stepKm = LMAX > 60000 ? 10 : 5;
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

  drawHist(); drawBars();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { drawHist(); drawBars(); }, 150); });
})();
