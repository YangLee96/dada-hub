// ===== 财经 · 价值与红利 Top 10（美股 5 + A 股 5） =====
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);

  const QUOTES_API = 'https://api.dada.you/quotes';
  const QUOTE_CACHE_KEY = 'dada_vl_quotes_v1';
  const TABS = new Set(['overview', 'dividend', 'detail', 'framework']);

  const METRICS = [
    { id: 'shYield',   label: '总股东回报率 (%)', desc: '美股 = 现金股息率 + 净股票回购率；A 股 = 已实施现金股息率（含中期+年度）', fmt: v => `${v.toFixed(2)}%`, val: m => m.shYield },
    { id: 'divYield',  label: '动态股息率 (%)',   desc: '最新完整财年每股现金分红 ÷ 最新股价', fmt: v => `${v.toFixed(2)}%`, val: m => m.divYield },
    { id: 'roe5y',     label: '5Y 平均 ROE (%)',  desc: '近 5 个完整财年净资产收益率均值，衡量长期资本盈利效率', fmt: v => `${v.toFixed(1)}%`, val: m => m.roe5y },
    { id: 'roic5y',    label: '5Y 平均 ROIC (%)', desc: '近 5 年投入资本回报率均值，剔除杠杆干扰衡量护城河成色', fmt: v => `${v.toFixed(1)}%`, val: m => m.roic5y },
    { id: 'fcfConv5y', label: '5Y FCF 转化率 (%)', desc: '近 5 年自由现金流 ÷ 净利润均值，越高代表盈利现金含金量越足', fmt: v => `${v.toFixed(1)}%`, val: m => m.fcfConv5y },
    { id: 'fcfPay5y',  label: '5Y 派息/FCF (%)',  desc: '近 5 年累计现金分红 ÷ 累计自由现金流；越低说明分红安全垫越厚', fmt: v => `${v.toFixed(1)}%`, val: m => m.fcfPay5y }
  ];

  const state = {
    tab: 'overview',
    market: 'ALL',     // ALL | US | CN
    track: 'ALL',      // ALL | compounder | dividend
    metric: 'shYield',
    stockId: 'msft'
  };

  let FUND = null;
  let THESIS = null;
  let QUOTES = {};

  const srStatus = $('srStatus');
  const refreshQuotesBtn = $('refreshQuotesBtn');
  const briefingRoot = $('briefingRoot');
  const marketFilters = $('marketFilters');
  const trackFilters = $('trackFilters');
  const metricPills = $('metricPills');
  const chartMetricDesc = $('chartMetricDesc');
  const overviewBarChart = $('overviewBarChart');
  const valueTable = $('valueTable');
  const valueBody = $('valueBody');
  const divKpiStrip = $('divKpiStrip');
  const divCompareChart = $('divCompareChart');
  const divTable = $('divTable');
  const divBody = $('divBody');
  const stockSwitchBar = $('stockSwitchBar');
  const detailRoot = $('detailRoot');
  const frameworkRoot = $('frameworkRoot');

  // ---------- 数值格式化与核心衍生指标 ----------
  function curSym(stock) { return stock.currency === 'CNY' ? '¥' : '$'; }
  function fmtPrice(stock, p) {
    if (!Number.isFinite(p)) return '—';
    return `${curSym(stock)}${p >= 1000 ? p.toFixed(1) : p.toFixed(2)}`;
  }
  function fmtUnit(stock, v) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const sign = v < 0 ? '-' : '';
    const abs = Math.abs(v);
    const num = abs >= 100 ? abs.toFixed(1) : abs.toFixed(2);
    return stock.market === 'CN' ? `${sign}¥${num}亿` : `${sign}$${num}B`;
  }
  function fmtPct(v, digits = 1) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    return `${v.toFixed(digits)}%`;
  }
  function quoteDir(pct) {
    if (!Number.isFinite(pct) || Math.abs(pct) < 0.005) return 'flat';
    return pct > 0 ? 'up' : 'down';
  }

  function getQuote(stock) {
    return (QUOTES && QUOTES[stock.quoteSymbol]) || stock.fallbackQuote || null;
  }

  function computeMetrics(stock) {
    const sm = stock.summary;
    const th = (THESIS && THESIS.stocks && THESIS.stocks[stock.id]) || {};
    const q = getQuote(stock);
    const price = q && Number.isFinite(q.p) ? q.p : null;
    const pe = (price && stock.eps && stock.eps > 0) ? (price / stock.eps) : null;
    const divYield = (price && Number.isFinite(stock.dps)) ? (stock.dps / price * 100) : null;
    const mcapUnit = (price && stock.sharesUnit) ? (price * stock.sharesUnit) : null;
    const buybackYield = (mcapUnit && stock.buybackIncluded && stock.buybackUnit > 0)
      ? (stock.buybackUnit / mcapUnit * 100)
      : 0;
    const shYield = divYield !== null ? (divYield + buybackYield) : null;
    const fcfYield = (mcapUnit && sm.fcfLatest !== null) ? (sm.fcfLatest / mcapUnit * 100) : null;

    // 4 项红利/财务防雷检查
    const rf1 = sm.fcfPayout5yPct === null ? 'warn' : (sm.fcfPayout5yPct <= 85 ? 'pass' : (sm.fcfPayout5yPct <= 100 ? 'warn' : 'fail'));
    const rf2 = sm.fcfPayoutPct === null ? 'warn' : (sm.fcfPayoutPct <= 85 ? 'pass' : (sm.fcfPayoutPct <= 100 ? 'warn' : 'warn'));
    const rf2Exact = sm.fcfPayoutPct !== null && sm.fcfPayoutPct > 100 ? (rf1 === 'fail' ? 'fail' : 'warn') : rf2;
    const rf3 = sm.fcfConvAvg5y === null ? 'warn' : (sm.fcfConvAvg5y >= 80 ? 'pass' : (sm.fcfConvAvg5y >= 65 ? 'warn' : 'fail'));
    const debtLimit = stock.id === '600900' ? 68 : 65;
    const rf4 = (sm.debtRatioPct !== null && sm.debtRatioPct <= debtLimit && (sm.profitDropYears || 0) <= 1)
      ? 'pass'
      : ((sm.debtRatioPct !== null && sm.debtRatioPct > 80) || (sm.profitDropYears || 0) >= 2 ? 'fail' : 'warn');

    // 状态灯判定（综合估值区间 + 现金流预警）
    const vr = th.valuationRule || { cheapPe: 18, fairPe: 25 };
    let status = { cls: 'fair', label: '合理区间' };
    if (sm.fcfPayoutPct !== null && sm.fcfPayoutPct > 100 && stock.track === 'dividend') {
      status = { cls: 'caution', label: '盯紧现金' };
    } else if (pe !== null && pe <= vr.cheapPe) {
      status = { cls: 'cheap', label: '低估观察' };
    } else if (pe !== null && pe > vr.fairPe) {
      status = { cls: 'rich', label: '偏贵等待' };
    }

    return {
      stock, th, q, price, pe, divYield, buybackYield, shYield, fcfYield, mcapUnit,
      roe5y: sm.roeAvg5y,
      roic5y: sm.roicAvg5y,
      fcfConv5y: sm.fcfConvAvg5y,
      fcfPayLatest: sm.fcfPayoutPct,
      fcfPay5y: sm.fcfPayout5yPct,
      debtRatio: sm.debtRatioPct,
      streak: th.dividendStreak || 0,
      rfs: [
        { code: '5Y派息', state: rf1, tip: `5年累计派息/FCF: ${fmtPct(sm.fcfPayout5yPct)}` },
        { code: '单年派息', state: rf2Exact, tip: `最新单年派息/FCF: ${fmtPct(sm.fcfPayoutPct)}` },
        { code: '现金转化', state: rf3, tip: `5年平均FCF/净利: ${fmtPct(sm.fcfConvAvg5y)}` },
        { code: '稳健度', state: rf4, tip: `负债率 ${fmtPct(sm.debtRatioPct)} · 利润大幅下滑 ${sm.profitDropYears || 0} 次` }
      ],
      status
    };
  }

  function filteredStocks() {
    if (!FUND) return [];
    return FUND.stocks.filter(s =>
      (state.market === 'ALL' || s.market === state.market) &&
      (state.track === 'ALL' || s.track === state.track)
    );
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

  // ---------- Tab 切换与 Hash 路由 ----------
  function switchTab(tab, pushHash = false, focusTab = false) {
    if (!TABS.has(tab)) tab = 'overview';
    state.tab = tab;
    const tabLinks = [...document.querySelectorAll('.snav-l [role="tab"]')];
    tabLinks.forEach(a => {
      const on = a.dataset.tab === tab;
      a.classList.toggle('on', on);
      a.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) {
        a.setAttribute('aria-current', 'page');
        a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (focusTab) a.focus();
      } else {
        a.removeAttribute('aria-current');
      }
    });
    document.querySelectorAll('.vl-view').forEach(p => {
      p.hidden = p.dataset.panel !== tab;
    });
    if (pushHash) {
      const nextHash = tab === 'detail' ? `#detail/${state.stockId}` : `#${tab}`;
      if (location.hash !== nextHash) history.replaceState(null, '', nextHash);
    }
    if (tab === 'detail' && FUND && THESIS) renderDetail();
    if (tab === 'dividend' && FUND && THESIS) renderDividendView();
    if (tab === 'framework' && THESIS) renderFramework();
  }

  function openStock(id) {
    if (FUND && FUND.stocks.some(s => s.id === id)) state.stockId = id;
    switchTab('detail', true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function applyHash() {
    const raw = (location.hash || '').replace(/^#/, '');
    if (!raw) { switchTab('overview', false); return; }
    const [tab, sub] = raw.split('/');
    if (tab === 'detail' && sub && FUND && FUND.stocks.some(s => s.id === sub)) {
      state.stockId = sub;
    }
    switchTab(TABS.has(tab) ? tab : 'overview', false);
  }

  // ---------- 视图 ①：最新思路 + 筛选 + 柱图 + Top 10 表格 ----------
  function renderBriefing() {
    if (!THESIS || !THESIS.briefing) return;
    const b = THESIS.briefing;
    const stockBySym = new Map(FUND.stocks.map(s => [s.symbol, s]));
    briefingRoot.innerHTML = `
      <div class="vl-brief-top">
        <div class="vl-brief-badges">
          <span class="vl-issue-pill">${esc(b.issue)}</span>
          <span class="vl-date-pill">更新于 ${esc(b.updatedAt)}</span>
          <span class="vl-date-pill">双轨观察池 · 纯财报与长期视角</span>
        </div>
      </div>
      <h2 class="vl-brief-h">${esc(b.headline)}</h2>
      <p class="vl-brief-sum">${esc(b.summary)}</p>
      <div class="vl-hl-grid">
        ${b.highlights.map(h => `
          <article class="vl-hl">
            <span class="vl-hl-tag ${esc(h.tone)}">${esc(h.tag)}</span>
            <strong>${esc(h.title)}</strong>
            <p>${esc(h.body)}</p>
          </article>`).join('')}
      </div>
      <div class="vl-actions-row">
        <span class="vl-act-lbl">本期重点跟踪：</span>
        ${b.actions.map(a => {
          const st = stockBySym.get(a.symbol);
          const sid = st ? st.id : 'msft';
          return `<button type="button" class="vl-act-pill" data-open-stock="${esc(sid)}">
            <b>${esc(a.name)}</b>
            <em class="${esc(a.tone)}">${esc(a.badge)}</em>
            <small>${esc(a.note)}</small>
          </button>`;
        }).join('')}
      </div>`;
  }

  function renderFiltersAndPills() {
    const mOpts = [
      { id: 'ALL', label: '全部市场 (10)' },
      { id: 'US', label: '美股 (5)' },
      { id: 'CN', label: 'A 股 (5)' }
    ];
    marketFilters.innerHTML = mOpts.map(o =>
      `<button type="button" class="vl-fchip${state.market === o.id ? ' on' : ''}" data-market="${o.id}">${o.label}</button>`
    ).join('');

    const tOpts = [
      { id: 'ALL', label: '双轨全部', cls: '' },
      { id: 'compounder', label: '复利护城河 Top 5', cls: 'is-comp' },
      { id: 'dividend', label: '红利现金牛 Top 5', cls: 'is-div' }
    ];
    trackFilters.innerHTML = tOpts.map(o =>
      `<button type="button" class="vl-fchip ${o.cls}${state.track === o.id ? ' on' : ''}" data-track="${o.id}">${o.label}</button>`
    ).join('');

    metricPills.innerHTML = METRICS.map(m =>
      `<button type="button" class="vl-pill${state.metric === m.id ? ' on' : ''}" data-metric="${m.id}">${esc(m.label)}</button>`
    ).join('');
    const cur = METRICS.find(m => m.id === state.metric) || METRICS[0];
    chartMetricDesc.textContent = `${cur.desc} · 点击任意柱条查看 5 年体检卡`;
  }

  function renderOverviewBarChart() {
    const metric = METRICS.find(m => m.id === state.metric) || METRICS[0];
    const rows = filteredStocks().map(computeMetrics)
      .map(m => ({ m, v: metric.val(m) }))
      .filter(x => x.v !== null && Number.isFinite(x.v))
      .sort((a, b) => metric.id === 'fcfPay5y' ? a.v - b.v : b.v - a.v);

    if (!rows.length) {
      overviewBarChart.innerHTML = '<div class="empty"><b>当前筛选条件下暂无指标数据</b></div>';
      return;
    }

    const W = 920, rowH = 34, topPad = 8, botPad = 10, leftW = 198, rightW = 110;
    const H = topPad + rows.length * rowH + botPad;
    const plotW = W - leftW - rightW;
    const maxV = Math.max(...rows.map(r => Math.abs(r.v)), 1);

    const svgRows = rows.map(({ m, v }, idx) => {
      const y = topPad + idx * rowH;
      const bw = Math.max(4, (Math.max(0, v) / maxV) * plotW);
      const isDiv = m.stock.track === 'dividend';
      const fill = metric.id === 'fcfPay5y' && v > 85 ? '#ff9f0a' : (isDiv ? '#ffd60a' : '#30d158');
      const mkt = m.stock.market === 'CN' ? 'A股' : '美股';
      return `<g class="vl-hbar-row" data-open-stock="${esc(m.stock.id)}" tabindex="0" role="button" aria-label="查看 ${esc(m.stock.cnName)} 详情">
        <rect class="vl-hbar-bg" x="0" y="${y}" width="${W}" height="${rowH - 2}" rx="7" fill="transparent"/>
        <text class="vl-hbar-label" x="10" y="${y + 21}" fill="#d1d1d6" font-size="13" font-weight="600">${esc(m.stock.cnName)} <tspan fill="#8e8e93" font-size="11.5" font-family="ui-monospace,monospace">${esc(m.stock.symbol)}</tspan></text>
        <text x="${leftW - 10}" y="${y + 20}" text-anchor="end" fill="#8e8e93" font-size="10.5">${mkt}</text>
        <rect x="${leftW}" y="${y + 8}" width="${plotW}" height="16" rx="8" fill="rgba(255,255,255,0.05)"/>
        <rect x="${leftW}" y="${y + 8}" width="${bw.toFixed(1)}" height="16" rx="8" fill="${fill}" fill-opacity="0.9"/>
        <text x="${leftW + plotW + 12}" y="${y + 21}" fill="#f5f5f7" font-size="13" font-weight="700" font-family="ui-monospace,monospace">${esc(metric.fmt(v))}</text>
      </g>`;
    }).join('');

    overviewBarChart.innerHTML = `<svg class="vl-hbar-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(metric.label)} 横向对比图">${svgRows}</svg>`;
  }

  function renderValueTable() {
    const items = filteredStocks().map(computeMetrics);
    const activeTh = valueTable.tHead.querySelector('th[aria-sort]');
    const sortKey = activeTh ? activeTh.dataset.sort : 'shYield';
    const sortDir = activeTh && activeTh.getAttribute('aria-sort') === 'ascending' ? 1 : -1;

    items.sort((a, b) => {
      const av = a[sortKey], bv = b[sortKey];
      const an = Number.isFinite(av) ? av : -Infinity;
      const bn = Number.isFinite(bv) ? bv : -Infinity;
      return sortDir * (an - bn);
    });

    valueBody.innerHTML = items.map(m => {
      const s = m.stock;
      const q = m.q;
      const dir = q ? quoteDir(q.pct) : 'flat';
      const chgTxt = q && Number.isFinite(q.pct) ? `${q.pct > 0 ? '+' : ''}${q.pct.toFixed(2)}%` : '—';
      const isDiv = s.track === 'dividend';
      const trackLbl = isDiv ? '红利' : '复利';
      const payCls = m.fcfPay5y !== null && m.fcfPay5y > 85 ? 'vl-warn' : (m.fcfPayLatest !== null && m.fcfPayLatest > 100 ? 'vl-warn' : 'vl-pos');
      return `<tr data-open-stock="${esc(s.id)}">
        <td>
          <div class="vl-co-cell">
            <span class="vl-sym ${isDiv ? 'is-div' : 'is-comp'}">${esc(s.symbol)}</span>
            <div>
              <div class="vl-co-name">${esc(s.cnName)} <span class="vl-mkt-tag">${s.market === 'CN' ? 'A股' : '美股'}·${trackLbl}</span></div>
              <div class="vl-co-sec">${esc(s.sector)} · ${esc(s.latestFY)}</div>
            </div>
          </div>
        </td>
        <td class="num" data-value="${m.price ?? -1e9}">
          <span class="vl-q-pill">${esc(fmtPrice(s, m.price))} <span class="vl-q-chg is-${dir}">${esc(chgTxt)}</span></span>
        </td>
        <td class="num" data-value="${m.pe ?? 1e9}">${m.pe !== null ? `${m.pe.toFixed(1)}x` : '—'}</td>
        <td class="num ${m.divYield >= 3 ? 'vl-gold' : ''}" data-value="${m.divYield ?? -1e9}">${fmtPct(m.divYield, 2)}</td>
        <td class="num ${m.shYield >= 3 ? 'vl-pos' : ''}" data-value="${m.shYield ?? -1e9}">${fmtPct(m.shYield, 2)}${s.buybackIncluded && m.buybackYield > 0.1 ? '<span class="vl-sub-num" title="含股票回购"> *</span>' : ''}</td>
        <td class="num" data-value="${m.roe5y ?? -1e9}">${fmtPct(m.roe5y, 1)}</td>
        <td class="num" data-value="${m.roic5y ?? -1e9}">${fmtPct(m.roic5y, 1)}</td>
        <td class="num" data-value="${m.fcfConv5y ?? -1e9}">${fmtPct(m.fcfConv5y, 1)}</td>
        <td class="num ${payCls}" data-value="${m.fcfPay5y ?? 1e9}">${fmtPct(m.fcfPay5y, 1)}</td>
        <td><span class="vl-status ${m.status.cls}"><i></i>${esc(m.status.label)}</span></td>
        <td class="vl-row-go">体检 ›</td>
      </tr>`;
    }).join('');
  }

  // ---------- 遵循 Modern Web Guidance 的无重建 DOM 排序 ----------
  function reorderTableRows(tableEl, tbodyEl, button) {
    const th = button.closest('th');
    if (!th) return;
    const prev = th.getAttribute('aria-sort');
    const direction = prev === 'descending' ? 'ascending' : 'descending';

    for (const header of tableEl.tHead.rows[0].cells) header.removeAttribute('aria-sort');
    th.setAttribute('aria-sort', direction);

    const idx = th.cellIndex;
    const factor = direction === 'ascending' ? 1 : -1;
    const rows = [...tbodyEl.rows];
    rows.sort((a, b) => {
      const av = parseFloat(a.cells[idx].dataset.value);
      const bv = parseFloat(b.cells[idx].dataset.value);
      const an = Number.isFinite(av) ? av : (factor > 0 ? 1e9 : -1e9);
      const bn = Number.isFinite(bv) ? bv : (factor > 0 ? 1e9 : -1e9);
      return factor * (an - bn);
    });

    const applyOrder = () => {
      for (const row of rows) {
        if (typeof tbodyEl.moveBefore === 'function') {
          tbodyEl.moveBefore(row, null);
        } else {
          tbodyEl.appendChild(row);
        }
      }
    };

    if (typeof tableEl.startViewTransition === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      tableEl.startViewTransition(applyOrder);
    } else {
      applyOrder();
    }

    if (srStatus) {
      srStatus.textContent = `已按${button.textContent.trim()}${direction === 'ascending' ? '升序' : '降序'}排列，共 ${rows.length} 条记录`;
    }
  }

  function bindSortableTable(tableEl, tbodyEl) {
    tableEl.addEventListener('command', e => {
      if (e.command === '--sort' && e.source) reorderTableRows(tableEl, tbodyEl, e.source);
    });
    // Fallback：仅在不支持 invoker commands 的浏览器上挂载 click，避免重复触发两次排序
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
      for (const btn of tableEl.tHead.querySelectorAll('button[command="--sort"]')) {
        btn.addEventListener('click', () => reorderTableRows(tableEl, tbodyEl, btn));
      }
    }
  }

  // ---------- 视图 ②：红利防雷雷达 ----------
  function renderDividendView() {
    const all = FUND.stocks.map(computeMetrics);
    const divTrack = all.filter(m => m.stock.track === 'dividend');
    const avgDivY = divTrack.reduce((s, x) => s + (x.divYield || 0), 0) / divTrack.length;
    const avgShY = divTrack.reduce((s, x) => s + (x.shYield || 0), 0) / divTrack.length;
    const passAll = all.filter(m => m.rfs.every(r => r.state === 'pass')).length;
    const singleYearWarn = all.filter(m => m.fcfPayLatest !== null && m.fcfPayLatest > 100).length;

    divKpiStrip.innerHTML = `
      <div class="vl-kpi"><span>红利轨 5 只均股息率</span><strong class="vl-gold">${avgDivY.toFixed(2)}%</strong><small>JNJ · PG · 长江电力 · 神华 · 移动</small></div>
      <div class="vl-kpi"><span>红利轨总股东回报均值</span><strong class="vl-pos">${avgShY.toFixed(2)}%</strong><small>计入美股官方披露股票回购后</small></div>
      <div class="vl-kpi"><span>全池四项防雷全绿</span><strong>${passAll} / 10</strong><small>5Y 派息、单年派息、现金转化与稳健均达标</small></div>
      <div class="vl-kpi"><span>单年派息 > FCF 提醒</span><strong class="${singleYearWarn ? 'vl-warn' : 'vl-pos'}">${singleYearWarn} 只</strong><small>5Y 累计均健康，需跟踪下一财年回款/CapEx</small></div>`;

    // 股息率 vs 回购堆叠对比条形图
    const sorted = [...all].sort((a, b) => (b.shYield || 0) - (a.shYield || 0));
    const W = 920, rowH = 34, topPad = 8, botPad = 10, leftW = 198, rightW = 215;
    const H = topPad + sorted.length * rowH + botPad;
    const plotW = W - leftW - rightW;
    const maxV = Math.max(...sorted.map(x => x.shYield || 0), 5);

    divCompareChart.innerHTML = `<svg class="vl-hbar-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="股息率与股票回购总股东回报对比图">
      ${sorted.map((m, idx) => {
        const y = topPad + idx * rowH;
        const dy = Math.max(0, m.divYield || 0);
        const by = Math.max(0, m.buybackYield || 0);
        const w1 = (dy / maxV) * plotW;
        const w2 = (by / maxV) * plotW;
        const total = dy + by;
        return `<g class="vl-hbar-row" data-open-stock="${esc(m.stock.id)}" tabindex="0" role="button">
          <rect class="vl-hbar-bg" x="0" y="${y}" width="${W}" height="${rowH - 2}" rx="7" fill="transparent"/>
          <text class="vl-hbar-label" x="10" y="${y + 21}" fill="#d1d1d6" font-size="13" font-weight="600">${esc(m.stock.cnName)} <tspan fill="#8e8e93" font-size="11.5" font-family="ui-monospace,monospace">${esc(m.stock.symbol)}</tspan></text>
          <rect x="${leftW}" y="${y + 8}" width="${plotW}" height="16" rx="8" fill="rgba(255,255,255,0.05)"/>
          <rect x="${leftW}" y="${y + 8}" width="${Math.max(2, w1).toFixed(1)}" height="16" rx="4" fill="#ffd60a" fill-opacity="0.92"/>
          ${w2 > 1 ? `<rect x="${(leftW + w1 + 1).toFixed(1)}" y="${y + 8}" width="${w2.toFixed(1)}" height="16" rx="4" fill="#64d2ff" fill-opacity="0.9"/>` : ''}
          <text x="${leftW + plotW + 12}" y="${y + 21}" fill="#f5f5f7" font-size="12" font-weight="700" font-family="ui-monospace,monospace">${total.toFixed(2)}%${by > 0.1 ? ` (息${dy.toFixed(1)}%+回${by.toFixed(1)}%)` : ''}</text>
        </g>`;
      }).join('')}
    </svg>`;

    const divRows = [...all].sort((a, b) => (b.divYield || 0) - (a.divYield || 0));
    divBody.innerHTML = divRows.map(m => {
      const s = m.stock;
      const isDiv = s.track === 'dividend';
      const iconFor = st => st === 'pass' ? '●' : (st === 'warn' ? '▲' : '■');
      return `<tr data-open-stock="${esc(s.id)}">
        <td>
          <div class="vl-co-cell">
            <span class="vl-sym ${isDiv ? 'is-div' : 'is-comp'}">${esc(s.symbol)}</span>
            <div>
              <div class="vl-co-name">${esc(s.cnName)} <span class="vl-mkt-tag">${s.market === 'CN' ? 'A股' : '美股'}</span></div>
              <div class="vl-co-sec">最新年派息 ${curSym(s)}${s.dps.toFixed(2)}/股</div>
            </div>
          </div>
        </td>
        <td class="num ${m.divYield >= 3 ? 'vl-gold' : ''}" data-value="${m.divYield ?? -1e9}">${fmtPct(m.divYield, 2)}</td>
        <td class="num ${m.shYield >= 3 ? 'vl-pos' : ''}" data-value="${m.shYield ?? -1e9}">${fmtPct(m.shYield, 2)}</td>
        <td class="num" data-value="${m.streak}">${m.streak} 年</td>
        <td class="num ${m.fcfPayLatest > 100 ? 'vl-warn' : 'vl-pos'}" data-value="${m.fcfPayLatest ?? 1e9}">${fmtPct(m.fcfPayLatest, 1)}</td>
        <td class="num ${m.fcfPay5y > 85 ? 'vl-warn' : 'vl-pos'}" data-value="${m.fcfPay5y ?? 1e9}">${fmtPct(m.fcfPay5y, 1)}</td>
        <td class="num" data-value="${m.debtRatio ?? 1e9}">${fmtPct(m.debtRatio, 1)}</td>
        <td>
          <div class="vl-rf-dots">
            ${m.rfs.map(r => `<span class="vl-rf-dot ${r.state}" title="${esc(r.tip)}">${iconFor(r.state)} ${esc(r.code)}</span>`).join('')}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  // ---------- 视图 ③：单标的 5 年价值体检卡 + 交互模拟器 ----------
  function renderStockSwitcher() {
    stockSwitchBar.innerHTML = FUND.stocks.map(s => {
      const isDiv = s.track === 'dividend';
      const on = s.id === state.stockId;
      return `<button type="button" class="vl-co-chip${isDiv ? ' is-div' : ''}${on ? ' on' : ''}" data-switch-stock="${esc(s.id)}">
        <i class="dot ${isDiv ? 'div' : 'comp'}"></i>${esc(s.cnName)} <em>${esc(s.symbol)}</em>
      </button>`;
    }).join('');
  }

  function svgTrendChart(stock) {
    const ann = stock.annuals;
    const W = 540, H = 220, padL = 48, padR = 16, padT = 18, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxV = Math.max(...ann.flatMap(a => [a.rev || 0, a.ni || 0, a.fcf || 0]), 1) * 1.12;
    const yOf = v => padT + (1 - Math.max(0, v) / maxV) * plotH;
    const step = plotW / ann.length;

    const grid = [0, 0.33, 0.66, 1].map(f => {
      const y = padT + (1 - f) * plotH;
      const val = maxV * f;
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.07)"/>
        <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#8e8e93" font-size="10.5" font-family="ui-monospace,monospace">${val >= 100 ? Math.round(val) : val.toFixed(0)}</text>`;
    }).join('');

    const bars = ann.map((a, i) => {
      const cx = padL + i * step + step * 0.5;
      const bw = Math.min(24, step * 0.28);
      const yRev = yOf(a.rev || 0);
      const yNi = yOf(a.ni || 0);
      return `
        <rect x="${(cx - bw - 2).toFixed(1)}" y="${yRev.toFixed(1)}" width="${bw}" height="${Math.max(2, padT + plotH - yRev).toFixed(1)}" rx="3" fill="#30d158" fill-opacity="0.82"/>
        <rect x="${(cx + 2).toFixed(1)}" y="${yNi.toFixed(1)}" width="${bw}" height="${Math.max(2, padT + plotH - yNi).toFixed(1)}" rx="3" fill="#64d2ff" fill-opacity="0.86"/>
        <text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#a1a1a6" font-size="11" font-family="ui-monospace,monospace">${esc(a.fy.replace('年报', ''))}</text>`;
    }).join('');

    const fcfPts = ann.map((a, i) => [padL + i * step + step * 0.5, yOf(a.fcf || 0)]);
    const fcfLine = fcfPts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const fcfDots = fcfPts.map((p, i) => `
      <circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4" fill="#ffd60a" stroke="#0d0d0f" stroke-width="1.5"/>
      <text x="${p[0].toFixed(1)}" y="${(p[1] - 8).toFixed(1)}" text-anchor="middle" fill="#ffe566" font-size="10.5" font-weight="700" font-family="ui-monospace,monospace">${ann[i].fcf !== null ? (ann[i].fcf >= 100 ? Math.round(ann[i].fcf) : ann[i].fcf.toFixed(1)) : ''}</text>`).join('');

    return `<svg class="vl-svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="5年营收净利润与自由现金流趋势图">
      ${grid}${bars}
      <path d="${fcfLine}" fill="none" stroke="#ffd60a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      ${fcfDots}
    </svg>`;
  }

  function svgCashReturnChart(stock) {
    const ann = stock.annuals;
    const W = 540, H = 220, padL = 48, padR = 16, padT = 18, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxV = Math.max(...ann.flatMap(a => [(a.divTotal || 0) + (a.buyback || 0), a.fcf || 0]), 1) * 1.15;
    const yOf = v => padT + (1 - Math.max(0, v) / maxV) * plotH;
    const step = plotW / ann.length;

    const grid = [0, 0.33, 0.66, 1].map(f => {
      const y = padT + (1 - f) * plotH;
      const val = maxV * f;
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.07)"/>
        <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#8e8e93" font-size="10.5" font-family="ui-monospace,monospace">${val >= 100 ? Math.round(val) : val.toFixed(0)}</text>`;
    }).join('');

    const bars = ann.map((a, i) => {
      const cx = padL + i * step + step * 0.5;
      const bw = Math.min(34, step * 0.42);
      const divH = Math.max(0, padT + plotH - yOf(a.divTotal || 0));
      const bbH = Math.max(0, padT + plotH - yOf(a.buyback || 0));
      const yDiv = padT + plotH - divH;
      const yBb = yDiv - bbH;
      return `
        ${divH > 0 ? `<rect x="${(cx - bw / 2).toFixed(1)}" y="${yDiv.toFixed(1)}" width="${bw}" height="${divH.toFixed(1)}" rx="3" fill="#ffd60a" fill-opacity="0.9"/>` : ''}
        ${bbH > 0 ? `<rect x="${(cx - bw / 2).toFixed(1)}" y="${yBb.toFixed(1)}" width="${bw}" height="${bbH.toFixed(1)}" rx="3" fill="#64d2ff" fill-opacity="0.86"/>` : ''}
        <text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#a1a1a6" font-size="11" font-family="ui-monospace,monospace">${esc(a.fy.replace('年报', ''))}</text>`;
    }).join('');

    const fcfPts = ann.map((a, i) => [padL + i * step + step * 0.5, yOf(a.fcf || 0)]);
    const fcfLine = fcfPts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const fcfDots = fcfPts.map((p, i) => {
      const warn = (ann[i].divTotal || 0) > (ann[i].fcf || 0);
      return `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4.2" fill="${warn ? '#ff453a' : '#30d158'}" stroke="#0d0d0f" stroke-width="1.5"/>`;
    }).join('');

    return `<svg class="vl-svg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="5年分红回购与自由现金流覆盖对比图">
      ${grid}${bars}
      <path d="${fcfLine}" fill="none" stroke="#30d158" stroke-width="2.5" stroke-dasharray="5 3" stroke-linecap="round" stroke-linejoin="round"/>
      ${fcfDots}
    </svg>`;
  }

  function renderDetail() {
    renderStockSwitcher();
    const stock = FUND.stocks.find(s => s.id === state.stockId) || FUND.stocks[0];
    const m = computeMetrics(stock);
    const sm = stock.summary;
    const th = m.th;
    const vr = th.valuationRule || { cheapPe: 18, fairPe: 25, targetGrowth: 8, discountRate: 9, terminalMultiple: 18, dripGrowth: 6 };
    const isDiv = stock.track === 'dividend';
    const q = m.q;
    const dir = q ? quoteDir(q.pct) : 'flat';
    const chgStr = q && Number.isFinite(q.pct) ? `${q.c > 0 ? '+' : ''}${q.c.toFixed(2)} (${q.pct > 0 ? '+' : ''}${q.pct.toFixed(2)}%)` : '—';
    const defaultCap = stock.market === 'CN' ? 20 : 20; // 单位：万元 / 千美元
    const capUnitLbl = stock.market === 'CN' ? '万人民币' : '千美元 ($k)';

    detailRoot.innerHTML = `
      <section class="vl-card vl-d-hero">
        <div class="vl-d-left">
          <div class="vl-d-badges">
            <span class="vl-d-tag ${isDiv ? 'div' : 'comp'}">${isDiv ? '红利现金牛 Top 5' : '复利护城河 Top 5'}</span>
            <span class="vl-d-period">${stock.market === 'CN' ? 'A 股' : '美股'} · ${esc(stock.sector)}</span>
            <span class="vl-d-period">${esc(stock.sourceLabel)} · ${esc(stock.latestFY)}</span>
            <span class="vl-status ${m.status.cls}"><i></i>${esc(m.status.label)}</span>
          </div>
          <h2>${esc(stock.cnName)}<small>${esc(stock.name)} · ${esc(stock.symbol)}</small></h2>
          <p class="vl-d-tagl">${esc(th.oneLiner || '')}</p>
          <div class="vl-d-links">
            <a class="vl-d-link primary" href="${esc(stock.sourceUrl)}" target="_blank" rel="noopener noreferrer">官方财报原文 ↗</a>
            ${(th.internalLinks || []).map(l => `<a class="vl-d-link" href="${esc(l.href)}">${esc(l.label)} ›</a>`).join('')}
          </div>
        </div>
        <div class="vl-d-quote is-${dir}">
          <div>
            <div class="vl-dq-sym">${esc(stock.symbol)} · ${esc((q && q.ex) || stock.currency)}</div>
            <div class="vl-dq-price">${esc(fmtPrice(stock, m.price))}</div>
            <div class="vl-dq-chg ${dir === 'up' ? 'vl-pos' : (dir === 'down' ? 'vl-neg' : 'vl-sub-num')}">${esc(chgStr)}</div>
          </div>
          ${q && q.s ? sparklineSvg(q.s, dir, 118, 44) : ''}
        </div>
      </section>

      <div class="vl-kpi-6">
        <div class="vl-kpi"><span>动态市盈率 (PE)</span><strong>${m.pe !== null ? `${m.pe.toFixed(1)}x` : '—'}</strong><small>参考锚：≤${vr.cheapPe}x 低估 / ${vr.fairPe}x 合理上限</small></div>
        <div class="vl-kpi"><span>动态股息率</span><strong class="vl-gold">${fmtPct(m.divYield, 2)}</strong><small>年派息 ${curSym(stock)}${stock.dps.toFixed(2)} · 连续 ${m.streak} 年</small></div>
        <div class="vl-kpi"><span>总股东回报率</span><strong class="vl-pos">${fmtPct(m.shYield, 2)}</strong><small>${stock.buybackIncluded ? `含回购 ${fmtPct(m.buybackYield, 2)}` : 'A 股按现金分红口径'}</small></div>
        <div class="vl-kpi"><span>5Y 盈利效率</span><strong>${fmtPct(m.roe5y, 1)}</strong><small>5Y ROE · 5Y ROIC ${fmtPct(m.roic5y, 1)}</small></div>
        <div class="vl-kpi"><span>5Y FCF 转化率</span><strong>${fmtPct(m.fcfConv5y, 1)}</strong><small>最新 FCF ${esc(fmtUnit(stock, sm.fcfLatest))}</small></div>
        <div class="vl-kpi"><span>FCF 派息安全垫</span><strong class="${m.fcfPay5y > 85 || m.fcfPayLatest > 100 ? 'vl-warn' : 'vl-pos'}">${fmtPct(m.fcfPay5y, 1)}</strong><small>5Y 累计 · 最新单年 ${fmtPct(m.fcfPayLatest, 1)}</small></div>
      </div>

      <div class="vl-charts-2">
        <section class="vl-card vl-mini-chart">
          <div class="vl-mc-head">
            <h3>5 年营收 · 净利润 · 自由现金流（${esc(stock.unitLabel)}）</h3>
            <div class="vl-mc-leg">
              <span><i style="background:#30d158"></i>营收</span>
              <span><i style="background:#64d2ff"></i>净利润</span>
              <span><i style="background:#ffd60a"></i>自由现金流 (FCF)</span>
            </div>
          </div>
          ${svgTrendChart(stock)}
        </section>
        <section class="vl-card vl-mini-chart">
          <div class="vl-mc-head">
            <h3>5 年股东回报 vs 自由现金流覆盖（${esc(stock.unitLabel)}）</h3>
            <div class="vl-mc-leg">
              <span><i style="background:#ffd60a"></i>现金分红</span>
              ${stock.buybackIncluded ? '<span><i style="background:#64d2ff"></i>股票回购</span>' : ''}
              <span><i style="background:#30d158"></i>FCF 覆盖线</span>
            </div>
          </div>
          ${svgCashReturnChart(stock)}
        </section>
      </div>

      <div class="vl-sim-grid">
        <section class="vl-card vl-sim-card">
          <div class="vl-sim-head">
            <h3>安全边际估值模拟器（5Y FCF 折现）</h3>
            <span>每股 FCF = ${curSym(stock)}${(stock.fcfPerShare || 0).toFixed(2)}</span>
          </div>
          <p class="vl-sim-sub">拖动你对未来 5 年的保守假设，对比现价检验安全边际（纯教学测算，非目标价）</p>
          <div class="vl-sliders">
            <div class="vl-sl-row">
              <div class="vl-sl-top"><label for="simGrowth">未来 5 年 FCF 年化增速</label><output id="outGrowth">${vr.targetGrowth}%</output></div>
              <input class="vl-range" id="simGrowth" type="range" min="0" max="20" step="0.5" value="${vr.targetGrowth}">
            </div>
            <div class="vl-sl-row">
              <div class="vl-sl-top"><label for="simDisc">期望年化折现率 (WACC/目标回报)</label><output id="outDisc">${vr.discountRate}%</output></div>
              <input class="vl-range" id="simDisc" type="range" min="6" max="14" step="0.5" value="${vr.discountRate}">
            </div>
            <div class="vl-sl-row">
              <div class="vl-sl-top"><label for="simMult">第 5 年终值 FCF 倍数</label><output id="outMult">${vr.terminalMultiple}x</output></div>
              <input class="vl-range" id="simMult" type="range" min="10" max="30" step="1" value="${vr.terminalMultiple}">
            </div>
          </div>
          <div class="vl-sim-out" id="valSimOut"></div>
          <div class="vl-mos-bar" aria-hidden="true"><div class="vl-mos-fill" id="valMosFill"></div></div>
        </section>

        <section class="vl-card vl-sim-card">
          <div class="vl-sim-head">
            <h3>股息再投资复利模拟器（DRIP）</h3>
            <span>起始股息率 ${fmtPct(m.divYield, 2)}</span>
          </div>
          <p class="vl-sim-sub">假设每年收到的现金分红继续按原股息率复投，观察长期「成本股息率 (Yield on Cost)」变化</p>
          <div class="vl-sliders">
            <div class="vl-sl-row">
              <div class="vl-sl-top"><label for="dripCap">初始投入本金（${capUnitLbl}）</label><output id="outCap">${defaultCap}</output></div>
              <input class="vl-range is-gold" id="dripCap" type="range" min="5" max="200" step="5" value="${defaultCap}">
            </div>
            <div class="vl-sl-row">
              <div class="vl-sl-top"><label for="dripGrow">预期每年股息增速</label><output id="outDripGrow">${vr.dripGrowth}%</output></div>
              <input class="vl-range is-gold" id="dripGrow" type="range" min="0" max="15" step="0.5" value="${vr.dripGrowth}">
            </div>
            <div class="vl-sl-row">
              <div class="vl-sl-top"><label for="dripYears">持有复投年限</label><output id="outYears">10 年</output></div>
              <input class="vl-range is-gold" id="dripYears" type="range" min="5" max="20" step="1" value="10">
            </div>
          </div>
          <div class="vl-sim-out" id="dripSimOut"></div>
        </section>
      </div>

      <div class="vl-memo-grid">
        <section class="vl-card vl-memo-card">
          <h3>长期护城河与复利驱动</h3>
          <ul>${(th.moat || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </section>
        <section class="vl-card vl-memo-card">
          <h3>核心风险与反面论证</h3>
          <ul>${(th.risks || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        </section>
        <section class="vl-card vl-memo-card is-red">
          <h3>明确证伪红线（移出条件）</h3>
          <div class="vl-red-box">${esc(th.invalidation || '')}</div>
        </section>
      </div>

      <section class="vl-card vl-table-card">
        <div class="vl-table-scroll" role="region" tabindex="0" aria-label="${esc(stock.cnName)} 5年官方财报明细">
          <table class="vl-table">
            <thead>
              <tr>
                <th scope="col">财年</th>
                <th scope="col" class="num">营收</th>
                <th scope="col" class="num">净利润</th>
                <th scope="col" class="num">毛利率</th>
                <th scope="col" class="num">净利率</th>
                <th scope="col" class="num">ROE</th>
                <th scope="col" class="num">经营现金流</th>
                <th scope="col" class="num">CapEx</th>
                <th scope="col" class="num">自由现金流</th>
                <th scope="col" class="num">现金分红</th>
                ${stock.buybackIncluded ? '<th scope="col" class="num">股票回购</th>' : ''}
                <th scope="col" class="num">每股分红</th>
              </tr>
            </thead>
            <tbody>
              ${[...stock.annuals].reverse().map(a => `<tr>
                <td><strong>${esc(a.fy)}</strong> <span class="vl-co-sec">${esc(a.end)}</span></td>
                <td class="num">${esc(fmtUnit(stock, a.rev))}</td>
                <td class="num">${esc(fmtUnit(stock, a.ni))}</td>
                <td class="num">${fmtPct(a.gmPct, 1)}</td>
                <td class="num">${fmtPct(a.nmPct, 1)}</td>
                <td class="num">${fmtPct(a.roePct, 1)}</td>
                <td class="num">${esc(fmtUnit(stock, a.ocf))}</td>
                <td class="num">${esc(fmtUnit(stock, a.capex))}</td>
                <td class="num vl-pos">${esc(fmtUnit(stock, a.fcf))}</td>
                <td class="num vl-gold">${esc(fmtUnit(stock, a.divTotal))}</td>
                ${stock.buybackIncluded ? `<td class="num">${esc(fmtUnit(stock, a.buyback))}</td>` : ''}
                <td class="num">${curSym(stock)}${a.dps.toFixed(2)}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>`;

    bindSimulators(stock, m);
  }

  function syncSliderVisual(el, valueText) {
    el.style.setProperty('--attr-min', el.min || 0);
    el.style.setProperty('--attr-max', el.max || 100);
    el.style.setProperty('--control-value', el.value);
    if (valueText) el.setAttribute('aria-valuetext', valueText);
  }

  function bindSimulators(stock, m) {
    const gEl = $('simGrowth'), dEl = $('simDisc'), mEl = $('simMult');
    const cEl = $('dripCap'), dgEl = $('dripGrow'), yEl = $('dripYears');

    function updateValSim() {
      const g = parseFloat(gEl.value) / 100;
      const r = parseFloat(dEl.value) / 100;
      const mult = parseFloat(mEl.value);
      $('outGrowth').textContent = `${gEl.value}%`;
      $('outDisc').textContent = `${dEl.value}%`;
      $('outMult').textContent = `${mult}x`;
      syncSliderVisual(gEl, `${gEl.value}%`);
      syncSliderVisual(dEl, `${dEl.value}%`);
      syncSliderVisual(mEl, `${mult}倍`);

      // 用 5 年平均每股 FCF 与最新每股 FCF 均值做更稳健的基数（防止单年异常波动扭曲估值）
      const avgFcf = stock.annuals.reduce((s, a) => s + (a.fcf || 0), 0) / stock.annuals.length;
      const baseFcfPs = stock.sharesUnit ? ((avgFcf + (stock.summary.fcfLatest || avgFcf)) / 2 / stock.sharesUnit) : (stock.fcfPerShare || 0);
      let pv = 0;
      let fcf = baseFcfPs;
      for (let yr = 1; yr <= 5; yr++) {
        fcf = fcf * (1 + g);
        pv += fcf / Math.pow(1 + r, yr);
      }
      const terminalVal = (fcf * mult) / Math.pow(1 + r, 5);
      const intrinsic = pv + terminalVal;
      const price = m.price || 0;
      const mos = price > 0 ? ((intrinsic - price) / price * 100) : 0;
      const cls = mos >= 15 ? 'vl-pos' : (mos >= -10 ? 'vl-gold' : 'vl-warn');

      $('valSimOut').innerHTML = `
        <div class="vl-so-item"><span>估算内在价值</span><strong>${esc(fmtPrice(stock, intrinsic))}</strong><small>基数 FCF ${curSym(stock)}${baseFcfPs.toFixed(2)}/股</small></div>
        <div class="vl-so-item"><span>当前股价</span><strong>${esc(fmtPrice(stock, price))}</strong><small>${stock.currency} 实时/收盘价</small></div>
        <div class="vl-so-item"><span>安全边际</span><strong class="${cls}">${mos >= 0 ? '+' : ''}${mos.toFixed(1)}%</strong><small>${mos >= 15 ? '具备安全边际' : (mos >= -10 ? '接近合理区间' : '现价高于保守估值')}</small></div>`;

      const pctBar = Math.max(8, Math.min(100, 50 + mos));
      const fill = $('valMosFill');
      fill.style.width = `${pctBar.toFixed(0)}%`;
      fill.style.background = mos >= 15 ? '#30d158' : (mos >= -10 ? '#ffd60a' : '#ff9f0a');
    }

    function updateDripSim() {
      const cap = parseFloat(cEl.value);
      const dg = parseFloat(dgEl.value) / 100;
      const yrs = parseInt(yEl.value, 10);
      const unitSym = stock.market === 'CN' ? '万' : 'k';
      const cSym = curSym(stock);
      $('outCap').textContent = `${cSym}${cap}${unitSym}`;
      $('outDripGrow').textContent = `${dgEl.value}%`;
      $('outYears').textContent = `${yrs} 年`;
      syncSliderVisual(cEl, `${cSym}${cap}${unitSym}`);
      syncSliderVisual(dgEl, `${dgEl.value}%`);
      syncSliderVisual(yEl, `${yrs}年`);

      const y0 = Math.max(0.002, (m.divYield || 0) / 100);
      let sharesFactor = 1.0; // 初始本金对应 1 份股数
      let cumDiv = 0;
      let lastAnnualDiv = 0;
      for (let yr = 1; yr <= yrs; yr++) {
        const curYieldOnInitial = y0 * Math.pow(1 + dg, yr - 1);
        const annualDiv = cap * sharesFactor * curYieldOnInitial;
        cumDiv += annualDiv;
        lastAnnualDiv = annualDiv;
        // 假设股息再投资按稳态股息率 y0 买回新增份额
        sharesFactor += annualDiv / (cap * Math.pow(1 + dg * 0.5, yr - 1));
      }
      const yoc = (lastAnnualDiv / cap) * 100;

      $('dripSimOut').innerHTML = `
        <div class="vl-so-item"><span>第 ${yrs} 年现金分红</span><strong class="vl-gold">${cSym}${lastAnnualDiv.toFixed(2)}${unitSym}</strong><small>年度被动现金流</small></div>
        <div class="vl-so-item"><span>${yrs} 年累计股息</span><strong class="vl-pos">${cSym}${cumDiv.toFixed(2)}${unitSym}</strong><small>约收回本金 ${(cumDiv / cap * 100).toFixed(0)}%</small></div>
        <div class="vl-so-item"><span>期末成本股息率</span><strong>${yoc.toFixed(2)}%</strong><small>Yield on Cost</small></div>`;
    }

    [gEl, dEl, mEl].forEach(el => el.addEventListener('input', updateValSim));
    [cEl, dgEl, yEl].forEach(el => el.addEventListener('input', updateDripSim));
    updateValSim();
    updateDripSim();
  }

  // ---------- 视图 ④：框架与复盘 ----------
  function renderFramework() {
    const fw = THESIS.framework;
    frameworkRoot.innerHTML = `
      <div class="vl-fw-tracks">
        ${fw.tracks.map(t => `
          <section class="vl-card vl-fw-card ${esc(t.tone)}">
            <h2>${esc(t.title)}</h2>
            <ul>${t.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
          </section>`).join('')}
      </div>
      <div class="vl-rf-grid">
        ${fw.redFlags.map(r => `
          <article class="vl-rf-card">
            <span class="vl-rf-code">${esc(r.code)}</span>
            <strong>${esc(r.name)}</strong>
            <p>${esc(r.desc)}</p>
          </article>`).join('')}
      </div>
      <section class="vl-card vl-log-card">
        <h2>观察池建仓与复盘日志</h2>
        ${fw.changelog.map(c => `
          <article class="vl-log-item">
            <div class="vl-log-meta">
              <span class="vl-log-act">${esc(c.action)}</span>
              <span>${esc(c.date)}</span>
              <span>${esc(c.issue)}</span>
            </div>
            <strong>${esc(c.title)}</strong>
            <p>${esc(c.detail)}</p>
          </article>`).join('')}
      </section>`;
  }

  // ---------- 实时行情拉取（复用 api.dada.you/quotes） ----------
  function updateRefreshLabel(tsSec, isManual) {
    if (!refreshQuotesBtn) return;
    const d = tsSec ? new Date(tsSec * 1000) : new Date();
    const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const sp = refreshQuotesBtn.querySelector('span');
    if (sp) sp.textContent = isManual ? `已更新 ${t}` : `行情 ${t}`;
  }

  function rerenderDynamicViews() {
    if (!FUND || !THESIS) return;
    renderOverviewBarChart();
    renderValueTable();
    if (state.tab === 'dividend') renderDividendView();
    if (state.tab === 'detail') renderDetail();
  }

  async function loadQuotes(force = false) {
    if (!force) {
      try {
        const raw = sessionStorage.getItem(QUOTE_CACHE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p && p.quotes && (Date.now() - p.savedAt) < 180_000) {
            QUOTES = p.quotes;
            updateRefreshLabel(p.updatedAt, false);
            rerenderDynamicViews();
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
      rerenderDynamicViews();
    } catch {} finally {
      clearTimeout(timer);
      if (refreshQuotesBtn) {
        refreshQuotesBtn.disabled = false;
        refreshQuotesBtn.classList.remove('is-loading');
      }
    }
  }

  // ---------- 全局事件绑定 ----------
  document.querySelectorAll('[data-tab]').forEach(el => {
    el.addEventListener('click', e => {
      e.preventDefault();
      switchTab(el.dataset.tab, true);
    });
  });

  // Tablist 键盘方向键支持
  const tablistEl = document.querySelector('.snav-l[role="tablist"]');
  if (tablistEl) {
    tablistEl.addEventListener('keydown', e => {
      const tabs = [...tablistEl.querySelectorAll('[role="tab"]')];
      const idx = tabs.indexOf(document.activeElement);
      if (idx < 0) return;
      let next = idx;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      else return;
      e.preventDefault();
      switchTab(tabs[next].dataset.tab, true, true);
    });
  }

  window.addEventListener('hashchange', applyHash);

  if (refreshQuotesBtn) {
    refreshQuotesBtn.addEventListener('click', () => loadQuotes(true));
  }

  marketFilters.addEventListener('click', e => {
    const b = e.target.closest('button[data-market]');
    if (!b) return;
    state.market = b.dataset.market;
    renderFiltersAndPills();
    renderOverviewBarChart();
    renderValueTable();
  });

  trackFilters.addEventListener('click', e => {
    const b = e.target.closest('button[data-track]');
    if (!b) return;
    state.track = b.dataset.track;
    renderFiltersAndPills();
    renderOverviewBarChart();
    renderValueTable();
  });

  metricPills.addEventListener('click', e => {
    const b = e.target.closest('button[data-metric]');
    if (!b) return;
    state.metric = b.dataset.metric;
    renderFiltersAndPills();
    renderOverviewBarChart();
  });

  stockSwitchBar.addEventListener('click', e => {
    const b = e.target.closest('button[data-switch-stock]');
    if (!b) return;
    state.stockId = b.dataset.switchStock;
    history.replaceState(null, '', `#detail/${state.stockId}`);
    renderDetail();
  });

  // 统一委托：点击简报重点跟踪 / SVG 柱条 / 表格任意行进入标的体检卡
  document.addEventListener('click', e => {
    const target = e.target.closest('[data-open-stock]');
    if (!target || e.target.closest('a')) return;
    openStock(target.dataset.openStock);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target.closest('g[data-open-stock]');
    if (!target) return;
    e.preventDefault();
    openStock(target.dataset.openStock);
  });

  bindSortableTable(valueTable, valueBody);
  bindSortableTable(divTable, divBody);

  // ---------- 初始化加载 ----------
  Promise.all([
    fetch('data/fundamentals.json?v=1').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch('data/thesis.json?v=1').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  ]).then(([fund, thesis]) => {
    FUND = fund;
    THESIS = thesis;
    renderBriefing();
    renderFiltersAndPills();
    renderOverviewBarChart();
    renderValueTable();
    applyHash();
    loadQuotes(false);
  }).catch(err => {
    briefingRoot.innerHTML = `<div class="empty"><b>财报数据加载失败</b>请刷新页面重试（${esc(err && err.message)}）。</div>`;
  });
})();
