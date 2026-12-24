// ===== 财经 · 美股科技与 AI 龙头官方财报解读 =====
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);

  const QUOTES_API = 'https://api.dada.you/quotes';
  const QUOTE_CACHE_KEY = 'dada_fn_quotes_v1';
  const TABS = new Set(['compare', 'detail', 'guide']);

  const METRICS = [
    { id: 'revB',    label: '单季营收 ($B)',  desc: '最近自然季（2026 Q3）总营收，单位十亿美元', fmt: v => `$${v.toFixed(2)}B`, val: c => c.latest.revB },
    { id: 'revYoY',  label: '营收同比增速',   desc: '相比去年同季度营收增长率（%）', fmt: v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`, val: c => c.latest.revYoY },
    { id: 'gmPct',   label: '毛利率 (%)',     desc: '每赚 100 美元扣除直接成本后的留存比例', fmt: v => `${v.toFixed(1)}%`, val: c => c.latest.gmPct },
    { id: 'niB',     label: '单季净利润 ($B)', desc: 'GAAP 归母净利润，直观反映真实赚钱规模', fmt: v => `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}B`, val: c => c.latest.niB },
    { id: 'capexB',  label: '单季 CapEx ($B)', desc: '资本开支（算力数据中心 / 服务器 / 厂房投入），直接体现 AI 军备赛强度', fmt: v => `$${v.toFixed(2)}B`, val: c => c.latest.capexB },
    { id: 'fcfB',    label: '自由现金流 ($B)', desc: '经营现金流减去 CapEx；负值多因巨额 AI 算力投资先行', fmt: v => `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}B`, val: c => c.latest.fcfB },
    { id: 'ttmRevB', label: 'TTM 年营收 ($B)', desc: '最近 4 个完整季度滚动总营收', fmt: v => `$${v.toFixed(2)}B`, val: c => c.ttm.revB }
  ];

  const GUIDE_CARDS = [
    {
      title: '营收 & 同比增速', en: 'Revenue / YoY',
      formula: 'YoY = (本季营收 - 去年同季) / 去年同季 × 100%',
      body: '看生意盘子有没有变大。只看环比容易被圣诞旺季（如苹果、亚马逊 Q4）干扰，看同比（YoY）能滤掉季节波动，直接衡量真实成长动能。'
    },
    {
      title: '毛利率', en: 'Gross Margin',
      formula: '毛利率 = (营收 - 营业成本) / 营收',
      body: '衡量产品定价权与技术护城河。卖软件/广告/垄断芯片的公司毛利率常在 65%–80%（如 Meta、英伟达、微软）；重制造和电商履约则低得多。'
    },
    {
      title: '净利率', en: 'Net Margin',
      formula: '净利率 = 净利润 / 营收',
      body: '扣完研发、销售、管理、折旧与税费之后，真正落进公司口袋的钱。如果毛利率很高但净利率低，通常说明正在猛砸研发或背负高额利息。'
    },
    {
      title: '资本开支（AI 时代最关键）', en: 'CapEx',
      formula: 'CapEx = 购建固定资产（数据中心 / GPU 集群 / 厂房）现金支出',
      body: '2026 年看科技股财报的头号风向标：微软、谷歌、亚马逊、Meta 的单季 CapEx 直接对应英伟达、博通、台积电的订单来源。'
    },
    {
      title: '经营现金流 vs 自由现金流', en: 'OCF / FCF',
      formula: 'FCF = 经营活动现金流 (OCF) - 资本开支 (CapEx)',
      body: '利润可以受会计折旧与投资浮盈影响，现金流更难粉饰。当云巨头为抢算力狂飙 CapEx 时，即便经营现金流极强，FCF 也可能阶段性转负。'
    },
    {
      title: '研发费用率', en: 'R&D Intensity',
      formula: '研发占比 = 研发费用 / 营收',
      body: '科技公司的未来引擎。芯片与大模型竞赛中，高研发占比说明仍在筑高壁垒；需结合营收增速看每一美元研发是否换来了增长。'
    },
    {
      title: 'TTM 滚动四季', en: 'Trailing Twelve Months',
      formula: 'TTM = 最近连续 4 个季度之和',
      body: '消除不同公司财年截止月不同（如英伟达 1 月底、微软 6 月底、苹果 9 月底）造成的年报错位，把所有公司拉到同一条年度起跑线横向对比。'
    },
    {
      title: '10-K 与 10-Q 官方口径', en: 'SEC EDGAR Filing',
      formula: '10-K = 经审计年报 · 10-Q = 季度财报（均为 GAAP 准则）',
      body: '本站全部财报数字均取自美国证监会 SEC EDGAR 原始 GAAP 报表，剔除媒体转述偏差；未单列科目直接标「—」，绝不估算填数。'
    }
  ];

  const state = {
    tab: 'compare',
    metric: 'revB',
    sortKey: 'revB',
    sortDir: -1,
    companyId: 'nvda'
  };

  let DATA = null;
  let QUOTES = null;

  const metricPills = $('metricPills');
  const chartMetricDesc = $('chartMetricDesc');
  const compareBarChart = $('compareBarChart');
  const compareBody = $('compareBody');
  const companySwitchBar = $('companySwitchBar');
  const detailRoot = $('detailRoot');
  const guideRoot = $('guideRoot');
  const refreshQuotesBtn = $('refreshQuotesBtn');

  function fmtB(v, signed = false) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const sign = v < 0 ? '-' : (signed && v > 0 ? '+' : '');
    return `${sign}$${Math.abs(v).toFixed(2)}B`;
  }
  function fmtPct(v, signed = false) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const sign = signed && v > 0 ? '+' : '';
    return `${sign}${v.toFixed(1)}%`;
  }
  function pctCls(v) {
    if (v === null || v === undefined || !Number.isFinite(v) || Math.abs(v) < 0.05) return 'fn-flat';
    return v > 0 ? 'fn-pos' : 'fn-neg';
  }
  function quoteDir(pct) {
    if (typeof pct !== 'number' || !Number.isFinite(pct) || Math.abs(pct) < 0.005) return 'flat';
    return pct > 0 ? 'up' : 'down';
  }

  function sparklineSvg(series, dir, w = 112, h = 36) {
    const pts = Array.isArray(series) ? series.filter(v => typeof v === 'number' && Number.isFinite(v)) : [];
    if (pts.length < 2) return '';
    const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
    const padX = 3, padY = 5, uw = w - padX * 2, uh = h - padY * 2;
    const coords = pts.map((v, i) => [padX + (i / (pts.length - 1)) * uw, padY + (1 - (v - min) / span) * uh]);
    const lineD = coords.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const last = coords[coords.length - 1];
    const areaD = `${lineD} L${last[0].toFixed(1)} ${(h - 1).toFixed(1)} L${coords[0][0].toFixed(1)} ${(h - 1).toFixed(1)} Z`;
    const stroke = dir === 'up' ? '#30d158' : (dir === 'down' ? '#ff453a' : '#8e8e93');
    const fill = dir === 'up' ? 'rgba(48,209,88,0.16)' : (dir === 'down' ? 'rgba(255,69,58,0.16)' : 'rgba(142,142,147,0.14)');
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="近30日股价走势">
      <path d="${areaD}" fill="${fill}"/>
      <path d="${lineD}" fill="none" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.5" fill="${stroke}"/>
    </svg>`;
  }

  // ---------- 视图切换 ----------
  function switchTab(next, syncHash = true) {
    const tab = TABS.has(next) ? next : 'compare';
    state.tab = tab;
    document.querySelectorAll('[data-panel]').forEach(sec => {
      sec.hidden = sec.dataset.panel !== tab;
    });
    document.querySelectorAll('.snav-l a[data-tab]').forEach(a => {
      const on = a.dataset.tab === tab;
      a.classList.toggle('on', on);
      a.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (syncHash) {
      const h = tab === 'detail' ? `#detail=${state.companyId}` : `#${tab}`;
      if (location.hash !== h) history.replaceState(null, '', h);
    }
    if (DATA) {
      if (tab === 'compare') renderCompare();
      if (tab === 'detail') renderDetail();
    }
  }

  function applyHash() {
    const raw = (location.hash || '').replace(/^#/, '');
    if (raw.startsWith('detail=')) {
      const id = raw.slice(7).toLowerCase();
      if (DATA && DATA.companies.some(c => c.id === id)) state.companyId = id;
      switchTab('detail', false);
    } else if (TABS.has(raw)) {
      switchTab(raw, false);
    } else {
      switchTab('compare', false);
    }
  }

  // ---------- 视图 ①：横向对比柱状图 + 排序表 ----------
  function renderMetricPills() {
    metricPills.innerHTML = METRICS.map(m =>
      `<button type="button" class="fn-pill${m.id === state.metric ? ' on' : ''}" data-metric="${m.id}">${esc(m.label)}</button>`
    ).join('');
  }

  function renderCompareBar() {
    if (!DATA) return;
    const m = METRICS.find(x => x.id === state.metric) || METRICS[0];
    chartMetricDesc.textContent = m.desc;

    const rows = DATA.companies.map(c => ({ c, v: m.val(c) }))
      .filter(r => r.v !== null && Number.isFinite(r.v))
      .sort((a, b) => b.v - a.v);

    const hasNeg = rows.some(r => r.v < 0);
    const maxPos = Math.max(0.01, ...rows.map(r => Math.max(0, r.v)));
    const minNeg = Math.min(0, ...rows.map(r => Math.min(0, r.v)));
    const span = (maxPos - minNeg) || 1;

    const narrow = window.innerWidth <= 640;
    const W = narrow ? 356 : 920;
    const rowH = narrow ? 32 : 30;
    const padTop = 8, padBot = 10;
    const labelW = narrow ? 96 : 162;
    const valPad = narrow ? 66 : 88;
    const plotLeft = labelW + (hasNeg ? valPad : 0);
    const plotW = Math.max(72, W - plotLeft - valPad);
    const zeroX = hasNeg ? plotLeft + ((-minNeg) / span) * plotW : plotLeft;
    const H = padTop + rows.length * rowH + padBot;

    const bars = rows.map((r, i) => {
      const y = padTop + i * rowH;
      const barY = y + (narrow ? 8 : 6), barH = narrow ? 16 : 18;
      const bw = Math.max(2, (Math.abs(r.v) / span) * plotW);
      const bx = r.v >= 0 ? zeroX : zeroX - bw;
      const fill = r.v < 0 ? '#ff453a' : (m.id === 'capexB' ? '#ff9f0a' : '#30d158');
      const gap = narrow ? 6 : 8;
      const tx = r.v >= 0 ? (bx + bw + gap) : (bx - gap);
      const anchor = r.v >= 0 ? 'start' : 'end';
      const shortMap = { nvda: '英伟达', msft: '微软', googl: '谷歌', amzn: '亚马逊', aapl: '苹果', meta: '', avgo: '博通', amd: '超威', tsla: '特斯拉', crwv: '' };
      const shortCn = Object.prototype.hasOwnProperty.call(shortMap, r.c.id) ? shortMap[r.c.id] : r.c.cnName.slice(0, 3);
      const lbl = narrow ? (shortCn ? `${r.c.symbol} ${shortCn}` : r.c.symbol) : `${r.c.symbol} · ${r.c.cnName}`;
      return `<g class="fn-hbar-row" data-open-co="${esc(r.c.id)}">
        <rect class="fn-hbar-bg" x="0" y="${y}" width="${W}" height="${rowH}" rx="6" fill="transparent"/>
        <text class="fn-hbar-label" x="${narrow ? 2 : 8}" y="${y + 20}" fill="#e5e5ea" font-size="${narrow ? 11 : 12.5}" font-weight="600">${esc(lbl)}</text>
        <rect x="${bx.toFixed(1)}" y="${barY}" width="${bw.toFixed(1)}" height="${barH}" rx="4" fill="${fill}" fill-opacity="0.88"/>
        <text x="${tx.toFixed(1)}" y="${y + 20}" text-anchor="${anchor}" fill="${r.v < 0 ? '#ff6961' : '#f5f5f7'}" font-size="${narrow ? 11 : 12}" font-weight="700">${esc(m.fmt(r.v))}</text>
      </g>`;
    }).join('');

    compareBarChart.innerHTML = `<svg class="fn-hbar-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(m.label)}横向对比">
      <line x1="${zeroX.toFixed(1)}" y1="${padTop}" x2="${zeroX.toFixed(1)}" y2="${H - padBot}" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
      ${bars}
    </svg>`;
  }

  function sortVal(c, key) {
    if (key === 'quote') {
      const q = QUOTES && QUOTES[c.symbol];
      return q ? q.pct : -9999;
    }
    if (key === 'ttmRevB') return c.ttm.revB ?? -9999;
    const v = c.latest[key];
    return v === null || v === undefined ? -9999 : v;
  }

  function renderCompareTable() {
    if (!DATA) return;
    const list = DATA.companies.slice().sort((a, b) => (sortVal(a, state.sortKey) - sortVal(b, state.sortKey)) * state.sortDir);
    document.querySelectorAll('#compareTable th.sortable').forEach(th => {
      const active = th.dataset.sort === state.sortKey;
      th.classList.toggle('is-sort', active);
      const base = th.textContent.replace(/[ ↑↓]+$/, '');
      th.textContent = active ? `${base} ${state.sortDir < 0 ? '↓' : '↑'}` : base;
    });

    compareBody.innerHTML = list.map(c => {
      const l = c.latest;
      const q = QUOTES && QUOTES[c.symbol];
      const qHtml = q
        ? `<span class="fn-q-pill"><span>$${q.p.toFixed(2)}</span><span class="fn-q-chg is-${quoteDir(q.pct)}">${q.pct > 0 ? '+' : ''}${q.pct.toFixed(2)}%</span></span>`
        : '<span class="fn-sub-num">—</span>';
      const displayName = c.name === c.cnName ? c.name : `${c.name} · ${c.cnName}`;
      return `<tr data-open-co="${esc(c.id)}">
        <td><div class="fn-co-cell"><span class="fn-sym">${esc(c.symbol)}</span><div><div class="fn-co-name">${esc(displayName)}</div><div class="fn-co-sec">${esc(c.sector)} · ${esc(l.label)}</div></div></div></td>
        <td class="num">${qHtml}</td>
        <td class="num"><strong>${fmtB(l.revB)}</strong></td>
        <td class="num"><span class="${pctCls(l.revYoY)}">${fmtPct(l.revYoY, true)}</span></td>
        <td class="num">${fmtPct(l.gmPct)}</td>
        <td class="num"><span class="${pctCls(l.niB)}">${fmtB(l.niB)}</span></td>
        <td class="num"><span class="${pctCls(l.nmPct)}">${fmtPct(l.nmPct)}</span></td>
        <td class="num"><span class="fn-sub-num">${fmtB(l.capexB)}</span></td>
        <td class="num"><span class="${pctCls(l.fcfB)}">${fmtB(l.fcfB)}</span></td>
        <td class="num"><span class="fn-sub-num">${fmtB(c.ttm.revB)}</span></td>
        <td class="num"><span class="fn-row-go">解剖 ›</span></td>
      </tr>`;
    }).join('');
  }

  function renderCompare() {
    renderMetricPills();
    renderCompareBar();
    renderCompareTable();
  }

  // ---------- 视图 ②：单公司 8 季度原生 SVG 趋势图 ----------
  function niceStep(rawMax) {
    if (rawMax <= 0) return 1;
    const rough = rawMax / 2.8;
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const frac = rough / pow;
    const nice = frac <= 1 ? 1 : (frac <= 2 ? 2 : (frac <= 2.5 ? 2.5 : (frac <= 4 ? 4 : (frac <= 5 ? 5 : 10))));
    return nice * pow;
  }
  function fmtTick(v) {
    if (Math.abs(v) < 1e-9) return '0';
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }

  function renderGroupedBarSvg(quarters, keys, colors) {
    const W = 400, H = 192, padL = 42, padR = 10, padT = 16, padB = 28;
    const uw = W - padL - padR, uh = H - padT - padB;
    const vals = quarters.flatMap(q => keys.map(k => q[k]).filter(v => typeof v === 'number' && Number.isFinite(v)));
    const rawMax = Math.max(0.1, ...vals, 0);
    const rawMin = Math.min(0, ...vals);
    const stepVal = niceStep(Math.max(rawMax, Math.abs(rawMin)));
    const maxV = Math.max(stepVal, Math.ceil(rawMax / stepVal) * stepVal);
    const minV = rawMin < 0 ? -Math.ceil(Math.abs(rawMin) / stepVal) * stepVal : 0;
    const span = (maxV - minV) || 1;
    const yOf = v => padT + ((maxV - v) / span) * uh;
    const zeroY = yOf(0);

    const gridYs = [];
    for (let gv = maxV; gv >= minV - 1e-6; gv -= stepVal) {
      const snapped = Math.abs(gv) < 1e-6 ? 0 : Math.round(gv * 100) / 100;
      if (!gridYs.includes(snapped)) gridYs.push(snapped);
    }
    if (!gridYs.includes(0)) gridYs.push(0);

    const grid = gridYs.map(gv => {
      const y = yOf(gv);
      const isZero = gv === 0;
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,${isZero ? '0.36' : '0.08'})" stroke-width="${isZero ? '1.2' : '1'}"/>
        <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="${isZero ? '#d1d1d6' : '#a1a1aa'}" font-size="10.5">${fmtTick(gv)}</text>`;
    }).join('');

    const step = uw / quarters.length;
    const bw = Math.max(5, Math.min(14, (step - 8) / keys.length));
    const bars = quarters.map((q, qi) => {
      const cx = padL + step * qi + step / 2;
      const startX = cx - (bw * keys.length + (keys.length - 1) * 2) / 2;
      const rects = keys.map((k, ki) => {
        const v = q[k];
        if (typeof v !== 'number' || !Number.isFinite(v)) return '';
        const y = v >= 0 ? yOf(v) : zeroY;
        const h = Math.max(1.5, Math.abs(yOf(v) - zeroY));
        const x = startX + ki * (bw + 2);
        const fill = v < 0 ? '#ff453a' : colors[ki];
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2.5" fill="${fill}"><title>${esc(q.label)} ${k}: ${fmtB(v)}</title></rect>`;
      }).join('');
      const shortLbl = q.label.replace(/^20/, '');
      return rects + `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#a1a1aa" font-size="10">${esc(shortLbl)}</text>`;
    }).join('');

    return `<svg class="fn-svg-chart" viewBox="0 0 ${W} ${H}">${grid}${bars}</svg>`;
  }

  function renderMarginLineSvg(quarters) {
    const W = 400, H = 192, padL = 42, padR = 10, padT = 16, padB = 28;
    const uw = W - padL - padR, uh = H - padT - padB;
    const seriesKeys = [
      { k: 'gmPct', c: '#30d158', name: '毛利率' },
      { k: 'omPct', c: '#64d2ff', name: '营业利润率' },
      { k: 'nmPct', c: '#bf5af2', name: '净利率' }
    ];
    const allV = quarters.flatMap(q => seriesKeys.map(s => q[s.k]).filter(v => typeof v === 'number' && Number.isFinite(v)));
    const maxV = Math.max(20, Math.ceil(Math.max(...allV, 0) / 20) * 20);
    const minV = Math.min(0, Math.floor(Math.min(...allV, 0) / 20) * 20);
    const span = (maxV - minV) || 1;
    const yOf = v => padT + ((maxV - v) / span) * uh;
    const xOf = i => padL + (quarters.length > 1 ? (i / (quarters.length - 1)) * uw : uw / 2);

    const grid = [maxV, (maxV + minV) / 2, 0].filter((v, i, a) => a.indexOf(v) === i).map(gv => {
      const y = yOf(gv);
      const isZero = gv === 0;
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,${isZero ? '0.36' : '0.08'})" stroke-width="${isZero ? '1.2' : '1'}"/>
        <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="${isZero ? '#d1d1d6' : '#a1a1aa'}" font-size="10.5">${gv.toFixed(0)}%</text>`;
    }).join('');

    const paths = seriesKeys.map(s => {
      const pts = quarters.map((q, i) => (typeof q[s.k] === 'number' ? [xOf(i), yOf(q[s.k]), q[s.k], q.label] : null)).filter(Boolean);
      if (!pts.length) return '';
      const d = pts.map((p, idx) => `${idx ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
      const dots = pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.6" fill="${s.c}"><title>${esc(p[3])} ${s.name}: ${p[2].toFixed(1)}%</title></circle>`).join('');
      return `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${dots}`;
    }).join('');

    const labels = quarters.map((q, i) =>
      `<text x="${xOf(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#a1a1aa" font-size="10">${esc(q.label.replace(/^20/, ''))}</text>`
    ).join('');

    return `<svg class="fn-svg-chart" viewBox="0 0 ${W} ${H}">${grid}${paths}${labels}</svg>`;
  }

  function renderDetail() {
    if (!DATA) return;
    companySwitchBar.innerHTML = DATA.companies.map(c =>
      `<button type="button" class="fn-co-chip${c.id === state.companyId ? ' on' : ''}" data-pick-co="${esc(c.id)}"><em>${esc(c.symbol)}</em>${esc(c.cnName)}</button>`
    ).join('');

    const c = DATA.companies.find(x => x.id === state.companyId) || DATA.companies[0];
    const l = c.latest;
    const q = QUOTES && QUOTES[c.symbol];
    const dir = q ? quoteDir(q.pct) : 'flat';
    const quoteBox = q ? `
      <div class="fn-d-quote is-${dir}">
        <div>
          <div class="fn-dq-sym">${esc(c.symbol)} · ${esc(q.ex || 'US')}</div>
          <div class="fn-dq-price">$${q.p.toFixed(2)}</div>
          <div class="fn-dq-chg ${dir === 'up' ? 'fn-pos' : (dir === 'down' ? 'fn-neg' : 'fn-flat')}">${q.c >= 0 ? '+' : ''}${q.c.toFixed(2)} (${q.pct >= 0 ? '+' : ''}${q.pct.toFixed(2)}%)</div>
        </div>
        <div>${sparklineSvg(q.s, dir)}</div>
      </div>` : '';

    detailRoot.innerHTML = `
      <section class="fn-card fn-d-hero">
        <div class="fn-d-left">
          <div class="fn-d-badges">
            <span class="fn-d-tag">${esc(c.sector)}</span>
            <span class="fn-d-period">最新财季 ${esc(l.label)} · ${esc(l.form)}（截止 ${esc(l.end)}）</span>
          </div>
          <h2>${esc(c.name)}${c.cnName && c.cnName !== c.name ? `<small>${esc(c.cnName)}</small>` : ''}</h2>
          <p class="fn-d-tagl">${esc(c.tagline)}</p>
          <div class="fn-d-links">
            ${c.id === 'googl' ? '<a class="fn-d-link primary" href="../google/">Google 深度拆解（发展史 / CEO / 22年原件）›</a>' : ''}
            <a class="fn-d-link${c.id === 'googl' ? '' : ' primary'}" href="${esc(c.secLatestUrl)}" target="_blank" rel="noopener noreferrer">SEC 官方最新财报原件 ↗</a>
            <a class="fn-d-link" href="${esc(c.secBrowseUrl)}" target="_blank" rel="noopener noreferrer">EDGAR 历史公告库 ↗</a>
            ${c.aiId ? `<a class="fn-d-link" href="../../research/ai/item.html?id=${encodeURIComponent(c.aiId)}">去 AI 产业大树看上下游 ›</a>` : ''}
          </div>
        </div>
        ${quoteBox}
      </section>

      <section class="fn-kpi-grid">
        <div class="fn-kpi"><span>最新单季营收</span><strong>${fmtB(l.revB)}</strong><small class="${pctCls(l.revYoY)}">同比 ${fmtPct(l.revYoY, true)} · <span class="fn-nowrap">TTM ${fmtB(c.ttm.revB)}</span></small></div>
        <div class="fn-kpi"><span>单季毛利率</span><strong>${fmtPct(l.gmPct)}</strong><small>毛利 ${fmtB(l.gpB)}</small></div>
        <div class="fn-kpi"><span>单季净利润</span><strong class="${pctCls(l.niB)}">${fmtB(l.niB)}</strong><small>净利率 ${fmtPct(l.nmPct)} · <span class="fn-nowrap">TTM ${fmtB(c.ttm.niB)}</span></small></div>
        <div class="fn-kpi"><span>单季研发 (R&D)</span><strong>${fmtB(l.rdB)}</strong><small>${l.rdPct !== null ? `占营收 ${fmtPct(l.rdPct)}` : 'SEC 未单列 R&D'}</small></div>
        <div class="fn-kpi"><span>单季资本开支 (CapEx)</span><strong>${fmtB(l.capexB)}</strong><small>占营收 ${fmtPct(l.capexPct)} · <span class="fn-nowrap">TTM ${fmtB(c.ttm.capexB)}</span></small></div>
        <div class="fn-kpi"><span>自由现金流 (FCF)</span><strong class="${pctCls(l.fcfB)}">${fmtB(l.fcfB)}</strong><small><span class="fn-nowrap">账上现金 ${fmtB(c.cashB)}</span></small></div>
      </section>

      <section class="fn-charts-3">
        <div class="fn-card fn-mini-chart">
          <div class="fn-mc-head">
            <h3>营收与净利润 ($B)</h3>
            <div class="fn-mc-leg"><span><i style="background:#30d158"></i>营收</span><span><i style="background:#64d2ff"></i>净利</span></div>
          </div>
          ${renderGroupedBarSvg(c.quarters, ['revB', 'niB'], ['#30d158', '#64d2ff'])}
        </div>
        <div class="fn-card fn-mini-chart">
          <div class="fn-mc-head">
            <h3>盈利质量 (%)</h3>
            <div class="fn-mc-leg"><span><i style="background:#30d158"></i>毛利</span><span><i style="background:#64d2ff"></i>营业</span><span><i style="background:#bf5af2"></i>净利</span></div>
          </div>
          ${renderMarginLineSvg(c.quarters)}
        </div>
        <div class="fn-card fn-mini-chart">
          <div class="fn-mc-head">
            <h3>AI 投入与现金造血 ($B)</h3>
            <div class="fn-mc-leg"><span><i style="background:#64d2ff"></i>经营现金</span><span><i style="background:#ff9f0a"></i>CapEx</span><span><i style="background:#30d158"></i>FCF</span></div>
          </div>
          ${renderGroupedBarSvg(c.quarters, ['ocfB', 'capexB', 'fcfB'], ['#64d2ff', '#ff9f0a', '#30d158'])}
        </div>
      </section>

      <section class="fn-card fn-watch-card">
        <h3>读这份财报最该盯的 3 个信号</h3>
        <ul class="fn-watch-list">${c.watchpoints.map((w, i) => `<li><b>SIGNAL 0${i + 1}</b>${esc(w)}</li>`).join('')}</ul>
      </section>

      <section class="fn-card fn-table-card">
        <div class="fn-scroll-hint" aria-hidden="true">← 左右滑动查看全部历史指标 →</div>
        <div class="fn-table-scroll">
          <table class="fn-table">
            <thead>
              <tr>
                <th>自然季</th>
                <th>报告截止日</th>
                <th>类型</th>
                <th class="num">营收</th>
                <th class="num">营收同比</th>
                <th class="num">毛利率</th>
                <th class="num">净利润</th>
                <th class="num">净利率</th>
                <th class="num">研发 R&D</th>
                <th class="num">CapEx</th>
                <th class="num">自由现金流</th>
              </tr>
            </thead>
            <tbody>${c.quarters.slice().reverse().map(row => `
              <tr>
                <td><strong>${esc(row.label)}</strong></td>
                <td class="fn-sub-num">${esc(row.end)}</td>
                <td><span class="fn-d-period">${esc(row.form)}</span></td>
                <td class="num"><strong>${fmtB(row.revB)}</strong></td>
                <td class="num"><span class="${pctCls(row.revYoY)}">${fmtPct(row.revYoY, true)}</span></td>
                <td class="num">${fmtPct(row.gmPct)}</td>
                <td class="num"><span class="${pctCls(row.niB)}">${fmtB(row.niB)}</span></td>
                <td class="num"><span class="${pctCls(row.nmPct)}">${fmtPct(row.nmPct)}</span></td>
                <td class="num fn-sub-num">${fmtB(row.rdB)}</td>
                <td class="num fn-sub-num">${fmtB(row.capexB)}</td>
                <td class="num"><span class="${pctCls(row.fcfB)}">${fmtB(row.fcfB)}</span></td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  function renderGuide() {
    guideRoot.innerHTML = GUIDE_CARDS.map(g => `
      <article class="fn-guide-item">
        <div class="fn-gi-top"><strong>${esc(g.title)}</strong><span>${esc(g.en)}</span></div>
        <div class="fn-gi-formula">${esc(g.formula)}</div>
        <p>${esc(g.body)}</p>
      </article>`).join('');
  }

  // ---------- 实时行情拉取（复用 api.dada.you/quotes） ----------
  async function loadQuotes(force = false) {
    if (!force) {
      try {
        const raw = sessionStorage.getItem(QUOTE_CACHE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p && p.quotes && (Date.now() - p.savedAt) < 180_000) {
            QUOTES = p.quotes;
            updateRefreshLabel(p.updatedAt, false);
            if (DATA) { renderCompareTable(); if (state.tab === 'detail') renderDetail(); }
            return;
          }
        }
      } catch {}
    }
    if (refreshQuotesBtn) {
      refreshQuotesBtn.disabled = true;
      refreshQuotesBtn.classList.add('is-loading');
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 7000);
    try {
      const url = force ? `${QUOTES_API}?fresh=1&_=${Date.now()}` : QUOTES_API;
      const res = await fetch(url, { signal: ctl.signal, cache: force ? 'no-store' : 'default' });
      if (!res.ok) return;
      const d = await res.json();
      if (!d || !d.ok || !d.quotes) return;
      QUOTES = d.quotes;
      try { sessionStorage.setItem(QUOTE_CACHE_KEY, JSON.stringify({ quotes: d.quotes, updatedAt: d.updatedAt, savedAt: Date.now() })); } catch {}
      updateRefreshLabel(d.updatedAt, force);
      if (DATA) {
        renderCompareTable();
        if (state.tab === 'detail') renderDetail();
      }
    } catch {} finally {
      clearTimeout(timer);
      if (refreshQuotesBtn) {
        refreshQuotesBtn.disabled = false;
        refreshQuotesBtn.classList.remove('is-loading');
      }
    }
  }

  function updateRefreshLabel(tsSec, isManual) {
    if (!refreshQuotesBtn) return;
    const d = tsSec ? new Date(tsSec * 1000) : new Date();
    const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const sp = refreshQuotesBtn.querySelector('span');
    if (sp) sp.textContent = isManual ? `已更新 ${t}` : `行情 ${t}`;
  }

  // ---------- 事件绑定 ----------
  document.querySelectorAll('[data-tab]').forEach(el => {
    el.addEventListener('click', e => {
      e.preventDefault();
      switchTab(el.dataset.tab, true);
    });
  });
  window.addEventListener('hashchange', applyHash);

  metricPills.addEventListener('click', e => {
    const btn = e.target.closest('button[data-metric]');
    if (!btn) return;
    state.metric = btn.dataset.metric;
    state.sortKey = state.metric;
    state.sortDir = -1;
    renderMetricPills();
    renderCompareBar();
    renderCompareTable();
  });

  const narrowMQ = window.matchMedia('(max-width: 640px)');
  if (narrowMQ.addEventListener) narrowMQ.addEventListener('change', () => { if (DATA && state.tab === 'compare') renderCompareBar(); });

  $('compareTable').addEventListener('click', e => {
    const th = e.target.closest('th.sortable');
    if (th) {
      const k = th.dataset.sort;
      if (state.sortKey === k) state.sortDir *= -1;
      else { state.sortKey = k; state.sortDir = -1; }
      renderCompareTable();
      return;
    }
    const tr = e.target.closest('tr[data-open-co]');
    if (tr) {
      state.companyId = tr.dataset.openCo;
      switchTab('detail', true);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  });

  compareBarChart.addEventListener('click', e => {
    const g = e.target.closest('[data-open-co]');
    if (!g) return;
    state.companyId = g.dataset.openCo;
    switchTab('detail', true);
    window.scrollTo({ top: 0, behavior: 'instant' });
  });

  companySwitchBar.addEventListener('click', e => {
    const btn = e.target.closest('button[data-pick-co]');
    if (!btn) return;
    state.companyId = btn.dataset.pickCo;
    history.replaceState(null, '', `#detail=${state.companyId}`);
    renderDetail();
  });

  if (refreshQuotesBtn) {
    refreshQuotesBtn.addEventListener('click', () => loadQuotes(true));
  }

  // ---------- 启动 ----------
  renderGuide();
  fetch('data/earnings.json')
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(data => {
      DATA = data;
      applyHash();
      loadQuotes(false);
    })
    .catch(() => {
      compareBarChart.innerHTML = '<div class="empty"><b>官方财报数据加载失败</b><p>请刷新页面重试。</p></div>';
    });
})();
