// ===== 财经 · Alphabet (Google) 深度拆解 =====
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);

  const QUOTES_API = 'https://api.dada.you/quotes';
  const QUOTE_CACHE_KEY = 'dada_fn_quotes_v1';
  const TABS = new Set(['overview', 'history', 'financials', 'stock', 'filings']);

  const state = {
    tab: 'overview',
    mixMode: 'q3_2026',    // 'q3_2026' | 'fy2025'
    era: 'all',
    finMode: 'annual',     // 'annual' | 'quarter'
    stockRange: '10y',     // '1y' | '3y' | '5y' | '10y' | 'all'
    activeEventYm: '2026-10',
    filingFilter: 'all'    // 'all' | '10-K' | '10-Q' | 'S-1'
  };

  let DATA = null;
  let PROF = null;
  let QUOTE = null;
  let QUOTE_TS = null;

  const fmtB = (v, signed = false) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const sign = v < 0 ? '-' : (signed && v > 0 ? '+' : '');
    return `${sign}$${Math.abs(v).toFixed(2)}B`;
  };
  const fmtPct = (v, signed = false) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const sign = signed && v > 0 ? '+' : '';
    return `${sign}${v.toFixed(1)}%`;
  };
  const clsVal = v => (v === null || v === undefined || !Number.isFinite(v) || Math.abs(v) < 0.05) ? 'gd-sub' : (v > 0 ? 'gd-pos' : 'gd-neg');
  const qDir = pct => (typeof pct !== 'number' || !Number.isFinite(pct) || Math.abs(pct) < 0.005) ? 'flat' : (pct > 0 ? 'up' : 'down');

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

  function sparklineSvg(series, dir, w = 112, h = 38) {
    const pts = Array.isArray(series) ? series.filter(v => typeof v === 'number' && Number.isFinite(v)) : [];
    if (pts.length < 2) return '';
    const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
    const px = 3, py = 5, uw = w - px * 2, uh = h - py * 2;
    const coords = pts.map((v, i) => [px + (i / (pts.length - 1)) * uw, py + (1 - (v - min) / span) * uh]);
    const lineD = coords.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const last = coords[coords.length - 1];
    const areaD = `${lineD} L${last[0].toFixed(1)} ${(h - 1).toFixed(1)} L${coords[0][0].toFixed(1)} ${(h - 1).toFixed(1)} Z`;
    const stroke = dir === 'up' ? '#30d158' : (dir === 'down' ? '#ff453a' : '#8e8e93');
    const fill = dir === 'up' ? 'rgba(48,209,88,0.16)' : (dir === 'down' ? 'rgba(255,69,58,0.16)' : 'rgba(142,142,147,0.14)');
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="GOOGL 近30日股价走势">
      <path d="${areaD}" fill="${fill}"/>
      <path d="${lineD}" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.6" fill="${stroke}"/>
    </svg>`;
  }

  // ---------- 视图切换 ----------
  function switchTab(next, syncHash = true) {
    const tab = TABS.has(next) ? next : 'overview';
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
    const sl = document.querySelector('.snav-l');
    const activeA = sl && sl.querySelector('a.on');
    if (sl && activeA) {
      const targetLeft = Math.max(0, activeA.offsetLeft - sl.clientWidth / 2 + activeA.offsetWidth / 2);
      sl.scrollLeft = targetLeft;
      sl.classList.toggle('end', sl.scrollLeft + sl.clientWidth >= sl.scrollWidth - 4);
    }
    if (syncHash) {
      const h = `#${tab}`;
      if (location.hash !== h) history.replaceState(null, '', h);
    }
    if (DATA && PROF) renderActive();
  }

  function applyHash() {
    const raw = (location.hash || '').replace(/^#/, '').toLowerCase();
    switchTab(TABS.has(raw) ? raw : 'overview', false);
  }

  function renderActive() {
    if (state.tab === 'overview') renderOverview();
    else if (state.tab === 'history') renderHistory();
    else if (state.tab === 'financials') renderFinancials();
    else if (state.tab === 'stock') renderStock();
    else if (state.tab === 'filings') renderFilings();
  }

  // ---------- 通用原生 SVG 图表 ----------
  function renderGroupedBarSvg(rows, labelFn, keys, colors, H = 200) {
    const W = 540, padL = 44, padR = 12, padT = 16, padB = 30;
    const uw = W - padL - padR, uh = H - padT - padB;
    const vals = rows.flatMap(r => keys.map(k => r[k]).filter(v => typeof v === 'number' && Number.isFinite(v)));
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

    const step = uw / rows.length;
    const bw = Math.max(5, Math.min(14, (step - 8) / keys.length));
    const bars = rows.map((r, ri) => {
      const cx = padL + step * ri + step / 2;
      const startX = cx - (bw * keys.length + (keys.length - 1) * 2) / 2;
      const rects = keys.map((k, ki) => {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isFinite(v)) return '';
        const y = v >= 0 ? yOf(v) : zeroY;
        const h = Math.max(1.5, Math.abs(yOf(v) - zeroY));
        const x = startX + ki * (bw + 2);
        const fill = v < 0 ? '#ff453a' : colors[ki];
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2.5" fill="${fill}"><title>${esc(labelFn(r))} ${k}: ${fmtB(v)}</title></rect>`;
      }).join('');
      return rects + `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#a1a1aa" font-size="10">${esc(labelFn(r))}</text>`;
    }).join('');

    return `<svg class="gd-svg" viewBox="0 0 ${W} ${H}">${grid}${bars}</svg>`;
  }

  function renderMarginLineSvg(rows, labelFn, H = 200) {
    const W = 540, padL = 44, padR = 14, padT = 16, padB = 30;
    const uw = W - padL - padR, uh = H - padT - padB;
    const series = [
      { k: 'gmPct', c: '#30d158', name: '毛利率' },
      { k: 'omPct', c: '#64d2ff', name: '营业利润率' },
      { k: 'nmPct', c: '#bf5af2', name: '净利率' }
    ];
    const allV = rows.flatMap(r => series.map(s => r[s.k]).filter(v => typeof v === 'number' && Number.isFinite(v)));
    const maxV = Math.max(20, Math.ceil(Math.max(...allV, 0) / 20) * 20);
    const minV = Math.min(0, Math.floor(Math.min(...allV, 0) / 20) * 20);
    const span = (maxV - minV) || 1;
    const yOf = v => padT + ((maxV - v) / span) * uh;
    const xOf = i => padL + (rows.length > 1 ? (i / (rows.length - 1)) * uw : uw / 2);

    const grid = [maxV, (maxV + minV) / 2, 0].filter((v, i, a) => a.indexOf(v) === i).map(gv => {
      const y = yOf(gv);
      const isZero = gv === 0;
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,${isZero ? '0.36' : '0.08'})" stroke-width="${isZero ? '1.2' : '1'}"/>
        <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="${isZero ? '#d1d1d6' : '#a1a1aa'}" font-size="10.5">${gv.toFixed(0)}%</text>`;
    }).join('');

    const paths = series.map(s => {
      const pts = rows.map((r, i) => (typeof r[s.k] === 'number' ? [xOf(i), yOf(r[s.k]), r[s.k], labelFn(r)] : null)).filter(Boolean);
      if (!pts.length) return '';
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
      const dots = pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.8" fill="${s.c}"><title>${esc(p[3])} ${s.name}: ${p[2].toFixed(1)}%</title></circle>`).join('');
      return `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>${dots}`;
    }).join('');

    const labels = rows.map((r, i) =>
      `<text x="${xOf(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#a1a1aa" font-size="10">${esc(labelFn(r))}</text>`
    ).join('');

    return `<svg class="gd-svg" viewBox="0 0 ${W} ${H}">${grid}${paths}${labels}</svg>`;
  }

  function renderStackedSegmentSvg(segRows, H = 200) {
    const W = 540, padL = 44, padR = 12, padT = 16, padB = 30;
    const uw = W - padL - padR, uh = H - padT - padB;
    const parts = [
      { k: 'searchB',  c: '#4285f4', name: '搜索广告' },
      { k: 'youtubeB', c: '#ea4335', name: 'YouTube 广告' },
      { k: 'networkB', c: '#8e8e93', name: '联盟广告' },
      { k: 'subsB',    c: '#fbbc05', name: '订阅/平台/硬件' },
      { k: 'cloudB',   c: '#30d158', name: 'Google Cloud' }
    ];
    const totals = segRows.map(r => parts.reduce((s, p) => s + (r[p.k] || 0), 0));
    const stepVal = niceStep(Math.max(...totals, 1));
    const maxV = Math.ceil(Math.max(...totals, 1) / stepVal) * stepVal;
    const yOf = v => padT + ((maxV - v) / maxV) * uh;

    const gridYs = [];
    for (let gv = maxV; gv >= 0; gv -= stepVal) gridYs.push(Math.round(gv * 100) / 100);
    if (!gridYs.includes(0)) gridYs.push(0);

    const grid = gridYs.map(gv => {
      const y = yOf(gv);
      const isZero = gv === 0;
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,${isZero ? '0.36' : '0.08'})" stroke-width="${isZero ? '1.2' : '1'}"/>
        <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="${isZero ? '#d1d1d6' : '#a1a1aa'}" font-size="10.5">${fmtTick(gv)}</text>`;
    }).join('');

    const step = uw / segRows.length;
    const bw = Math.min(34, step * 0.56);
    const bars = segRows.map((r, i) => {
      const cx = padL + step * i + step / 2;
      const x = cx - bw / 2;
      let acc = 0;
      const segs = parts.map(p => {
        const v = r[p.k] || 0;
        const yTop = yOf(acc + v);
        const yBot = yOf(acc);
        acc += v;
        return `<rect x="${x.toFixed(1)}" y="${yTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, yBot - yTop).toFixed(1)}" fill="${p.c}"><title>FY${r.year} ${p.name}: ${fmtB(v)}</title></rect>`;
      }).join('');
      return segs + `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#a1a1aa" font-size="10">FY${String(r.year).slice(2)}</text>`;
    }).join('');

    return `<svg class="gd-svg" viewBox="0 0 ${W} ${H}">${grid}${bars}</svg>`;
  }

  function renderSegmentProfitSvg(seg) {
    const items = [
      { label: 'Google Services', cn: '消费与广告', v: seg.servicesOiB, color: '#30d158' },
      { label: 'Google Cloud',    cn: '云与 TPU',   v: seg.cloudOiB,    color: '#64d2ff' },
      { label: 'Other Bets',      cn: '登月实验室', v: seg.otherBetsOiB, color: '#ff453a' },
      { label: '总部未分配',       cn: 'AI 研发等',  v: seg.unallocatedOiB, color: '#ff9f0a' }
    ].filter(x => typeof x.v === 'number' && Number.isFinite(x.v));

    const maxPos = Math.max(1, ...items.map(x => Math.max(0, x.v)));
    const minNeg = Math.min(0, ...items.map(x => Math.min(0, x.v)));
    const span = (maxPos - minNeg) || 1;
    const narrow = window.innerWidth <= 640;

    if (narrow) {
      const W = 320, rowH = 46, padTop = 6, padBot = 6;
      const plotLeft = 4, plotW = W - 8;
      const zeroX = plotLeft + ((-minNeg) / span) * plotW;
      const H = padTop + items.length * rowH + padBot;
      const rowsHtml = items.map((it, i) => {
        const y = padTop + i * rowH;
        const bw = Math.max(4, (Math.abs(it.v) / span) * plotW);
        const bx = it.v >= 0 ? zeroX : zeroX - bw;
        const fill = it.v < 0 ? '#ff453a' : it.color;
        return `<g>
          <text x="4" y="${y + 14}" fill="#f5f5f7" font-size="11.5" font-weight="600">${esc(it.label)} <tspan fill="#8e8e93" font-weight="400">· ${esc(it.cn)}</tspan></text>
          <text x="${W - 4}" y="${y + 14}" text-anchor="end" fill="${it.v < 0 ? '#ff6961' : '#f5f5f7'}" font-size="12" font-weight="700">${fmtB(it.v, true)}</text>
          <rect x="${plotLeft}" y="${y + 22}" width="${plotW}" height="14" rx="4" fill="rgba(255,255,255,0.04)"/>
          <rect x="${bx.toFixed(1)}" y="${y + 22}" width="${bw.toFixed(1)}" height="14" rx="4" fill="${fill}" fill-opacity="0.92"/>
        </g>`;
      }).join('');
      return `<svg class="gd-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="分部营业利润对比">
        ${rowsHtml}
        <line x1="${zeroX.toFixed(1)}" y1="${padTop + 18}" x2="${zeroX.toFixed(1)}" y2="${H - padBot}" stroke="rgba(255,255,255,0.42)" stroke-width="1.2"/>
      </svg>`;
    }

    const W = 500, rowH = 42, padTop = 8, padBot = 8;
    const labelW = 128, negPad = 68, posPad = 76;
    const plotLeft = labelW + (minNeg < 0 ? negPad : 0);
    const plotW = W - plotLeft - posPad;
    const zeroX = plotLeft + ((-minNeg) / span) * plotW;
    const H = padTop + items.length * rowH + padBot;

    const rowsHtml = items.map((it, i) => {
      const y = padTop + i * rowH;
      const bw = Math.max(3, (Math.abs(it.v) / span) * plotW);
      const bx = it.v >= 0 ? zeroX : zeroX - bw;
      const fill = it.v < 0 ? '#ff453a' : it.color;
      const tx = it.v >= 0 ? bx + bw + 7 : bx - 7;
      const anchor = it.v >= 0 ? 'start' : 'end';
      return `<g>
        <text x="2" y="${y + 18}" fill="#f5f5f7" font-size="12.5" font-weight="600">${esc(it.label)}</text>
        <text x="2" y="${y + 33}" fill="#8e8e93" font-size="10.5">${esc(it.cn)}</text>
        <rect x="${bx.toFixed(1)}" y="${y + 11}" width="${bw.toFixed(1)}" height="18" rx="4" fill="${fill}" fill-opacity="0.9"/>
        <text x="${tx.toFixed(1)}" y="${y + 24}" text-anchor="${anchor}" fill="${it.v < 0 ? '#ff6961' : '#f5f5f7'}" font-size="12" font-weight="700">${fmtB(it.v, true)}</text>
      </g>`;
    }).join('');

    return `<svg class="gd-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="分部营业利润对比">
      <line x1="${zeroX.toFixed(1)}" y1="${padTop}" x2="${zeroX.toFixed(1)}" y2="${H - padBot}" stroke="rgba(255,255,255,0.34)" stroke-width="1.2"/>
      ${rowsHtml}
    </svg>`;
  }

  // ---------- 视图 ①：总览、赚钱逻辑与旗下业务 ----------
  function renderQuoteBoxHtml() {
    const q = QUOTE;
    const fallbackP = DATA.stockHistory.lastClose;
    const dir = q ? qDir(q.pct) : 'flat';
    const priceStr = q ? `$${q.p.toFixed(2)}` : `$${fallbackP.toFixed(2)}`;
    const chgStr = q
      ? `${q.c >= 0 ? '+' : ''}${q.c.toFixed(2)} (${q.pct >= 0 ? '+' : ''}${q.pct.toFixed(2)}%)`
      : '点击刷新获取最新行情';
    const tsStr = QUOTE_TS
      ? (() => { const d = new Date(QUOTE_TS * 1000); return `更新于 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; })()
      : '美股绿涨红跌 · 延迟行情';
    const fallbackSeries = DATA.stockHistory.monthly.slice(-18).map(p => p[1]);
    const sparkHtml = q ? sparklineSvg(q.s, dir) : sparklineSvg(fallbackSeries, 'up');
    return `
      <div class="gd-qbox is-${dir}">
        <div class="gd-qtop">
          <div>
            <div class="gd-qsym">GOOGL · NASDAQ</div>
            <div class="gd-qprice">${priceStr}</div>
            <div class="gd-qchg ${dir === 'up' ? 'gd-pos' : (dir === 'down' ? 'gd-neg' : 'gd-sub')}">${chgStr}</div>
          </div>
          <div>${sparkHtml}</div>
        </div>
        <div class="gd-qfoot">
          <span class="gd-qmeta">${tsStr}</span>
          <button type="button" class="gd-btn" data-refresh-quote="1">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
            <span>刷新股价</span>
          </button>
        </div>
      </div>`;
  }

  function renderOverview() {
    const c = PROF.company;
    const ttm = DATA.ttm;
    const fy25 = DATA.annuals[DATA.annuals.length - 1];
    const segQ3 = DATA.segmentsLatest.q3_2026;
    const segFY25 = DATA.segmentsAnnual[DATA.segmentsAnnual.length - 1];
    const activeSeg = state.mixMode === 'q3_2026' ? segQ3 : segFY25;
    const activeTitle = state.mixMode === 'q3_2026' ? '2026 Q3 单季' : 'FY2025 全年';

    const mixItems = [
      { name: 'Google 搜索及其他', sub: 'Search & other', v: activeSeg.searchB, color: '#4285f4' },
      { name: 'Google Cloud 云与 TPU', sub: '含 TPU 系统外售', v: activeSeg.cloudB, color: '#30d158' },
      { name: '订阅、平台与硬件', sub: 'YouTube 会员 / Play / Pixel', v: activeSeg.subsB, color: '#fbbc05' },
      { name: 'YouTube 广告', sub: '长视频 + Shorts', v: activeSeg.youtubeB, color: '#ea4335' },
      { name: 'Google 联盟广告', sub: 'AdSense / AdMob', v: activeSeg.networkB, color: '#8e8e93' },
      { name: 'Other Bets 登月项目', sub: 'Waymo / Verily 等', v: activeSeg.otherBetsB, color: '#bf5af2' }
    ].sort((a, b) => b.v - a.v);
    const mixSum = mixItems.reduce((s, x) => s + (x.v || 0), 0) || 1;

    const cloudYoY = ((segQ3.cloudB - DATA.segmentsLatest.q3_2025.cloudB) / DATA.segmentsLatest.q3_2025.cloudB * 100);
    const cloudOm = (segQ3.cloudOiB / segQ3.cloudB * 100);
    const svcOm = (segQ3.servicesOiB / segQ3.servicesB * 100);

    $('overviewRoot').innerHTML = `
      <section class="gd-card gd-hero">
        <div class="gd-hero-l">
          <div class="gd-badges">
            <span class="gd-badge">龙头深研 · Alphabet</span>
            <span class="gd-badge-sub">创立于 ${esc(c.founded)} · ${esc(c.hq)}</span>
            <span class="gd-badge-sub">数据对齐 SEC ${esc(ttm.latestQuarter)}</span>
          </div>
          <h1>
            <span class="gd-dots" aria-hidden="true">
              <i style="background:#4285f4"></i><i style="background:#ea4335"></i><i style="background:#fbbc05"></i><i style="background:#30d158"></i>
            </span>${esc(c.name)}<small>${esc(c.cnName)}</small>
          </h1>
          <p class="gd-tagl">${esc(c.tagline)}</p>
          <div class="gd-links">
            ${c.officialLinks.map((lk, i) => lk.internal
              ? `<a class="gd-link" href="${esc(lk.url)}">${esc(lk.label)} ›</a>`
              : `<a class="gd-link${i === 0 ? ' primary' : ''}" href="${esc(lk.url)}" target="_blank" rel="noopener noreferrer">${esc(lk.label)} ↗</a>`
            ).join('')}
          </div>
        </div>
        ${renderQuoteBoxHtml()}
      </section>

      <section class="gd-kpi-4">
        <div class="gd-kpi">
          <span>TTM 滚动年营收</span>
          <strong>${fmtB(ttm.revB)}</strong>
          <small>FY2025 全年 ${fmtB(fy25.revB)} · <span class="gd-pos gd-nowrap">2026 Q3 单季 ${fmtB(segQ3.totalB)}</span></small>
        </div>
        <div class="gd-kpi">
          <span>TTM 滚动净利润</span>
          <strong class="gd-pos">${fmtB(ttm.niB)}</strong>
          <small>FY2025 净利率 ${fmtPct(fy25.nmPct)} · <span class="gd-nowrap">全年研发 ${fmtB(fy25.rdB)}</span></small>
        </div>
        <div class="gd-kpi">
          <span>Google Cloud 最新单季</span>
          <strong style="color:#64d2ff">${fmtB(segQ3.cloudB)}</strong>
          <small><span class="gd-pos">同比 +${cloudYoY.toFixed(1)}%</span> · <span class="gd-nowrap">单季净赚 ${fmtB(segQ3.cloudOiB)} (${cloudOm.toFixed(1)}%)</span></small>
        </div>
        <div class="gd-kpi">
          <span>账上现金与短期投资</span>
          <strong>${fmtB(ttm.cashB)}</strong>
          <small>TTM AI CapEx ${fmtB(ttm.capexB)} · <span class="gd-nowrap">备战算力弹药充足</span></small>
        </div>
      </section>

      <div class="gd-sec-h">
        <h2>主要靠什么赚钱？</h2>
        <div class="gd-pills" role="group" aria-label="切换分部统计周期">
          <button type="button" class="gd-pill${state.mixMode === 'q3_2026' ? ' on' : ''}" data-mix="q3_2026">2026 Q3 最新单季</button>
          <button type="button" class="gd-pill${state.mixMode === 'fy2025' ? ' on' : ''}" data-mix="fy2025">FY2025 全年</button>
        </div>
      </div>

      <div class="gd-grid-2">
        <section class="gd-card gd-pad" style="margin-bottom:0">
          <div class="gd-panel-head">
            <h3>收入构成（${activeTitle}）</h3>
            <span>总营收 ${fmtB(activeSeg.totalB)} · SEC 官方口径</span>
          </div>
          <div class="gd-mix-bar" role="img" aria-label="业务收入结构比例条">
            ${mixItems.map(x => `<div class="gd-mix-seg" style="width:${(x.v / mixSum * 100).toFixed(2)}%;background:${x.color}" title="${esc(x.name)} ${fmtB(x.v)}"></div>`).join('')}
          </div>
          <div class="gd-mix-list">
            ${mixItems.map(x => `
              <div class="gd-mix-row">
                <div class="gd-mix-name"><i style="background:${x.color}"></i><span>${esc(x.name)}<small>${esc(x.sub)}</small></span></div>
                <span class="gd-mix-val">${fmtB(x.v)}</span>
                <span class="gd-mix-pct">${(x.v / mixSum * 100).toFixed(1)}%</span>
              </div>`).join('')}
          </div>
          <div class="gd-geo-grid">
            ${DATA.geo2025.map(g => `
              <div class="gd-geo-box">
                <span>${esc(g.name.replace(/ \(.*\)/, ''))}</span>
                <strong>${fmtB(g.revB)}</strong>
                <small>FY25 占 ${g.sharePct.toFixed(1)}%</small>
              </div>`).join('')}
          </div>
        </section>

        <section class="gd-card gd-pad" style="margin-bottom:0;display:flex;flex-direction:column;justify-content:space-between;gap:12px">
          <div>
            <div class="gd-panel-head">
              <h3>谁在真正赚利润？（${activeTitle}营业利润）</h3>
              <span>合计营业利润 ${fmtB(activeSeg.totalOiB)}</span>
            </div>
            ${renderSegmentProfitSvg(activeSeg)}
          </div>
          <div class="gd-ceo-style" style="margin-top:0">
            <strong>印钞机 → 算力引擎 → 未来期权：</strong>${activeTitle}中，Google Services 以 <strong>${(activeSeg.servicesOiB / activeSeg.servicesB * 100).toFixed(1)}%</strong> 营业利润率贡献核心利润${state.mixMode === 'fy2025' ? `（2026 Q3 进一步升至 ${svcOm.toFixed(1)}%）` : ''}；Google Cloud 利润率已攀升至 <strong>${(activeSeg.cloudOiB / activeSeg.cloudB * 100).toFixed(1)}%</strong>；总部未分配费用主要为 DeepMind 基础模型研发与基础设施共用成本。
          </div>
        </section>
      </div>

      <section class="gd-pillars">
        ${PROF.moneyModel.pillars.map(p => `
          <article class="gd-pillar">
            <div class="gd-pillar-top"><h4>${esc(p.title)}</h4><span class="gd-pillar-tag">${esc(p.tag)}</span></div>
            <p>${esc(p.desc)}</p>
          </article>`).join('')}
      </section>

      <div class="gd-sec-h">
        <h2>旗下 4 大业务版图</h2>
        <span>16 个核心产品与子公司 · 点击卡片直达官方</span>
      </div>
      <div class="gd-biz-groups">
        ${PROF.businesses.map(grp => `
          <section class="gd-card gd-biz-group" style="margin-bottom:0">
            <div class="gd-bg-head">
              <div class="gd-bg-title">
                <i class="gd-bg-dot" style="background:${grp.color}"></i>
                <h3>${esc(grp.group)}</h3>
                <span>· ${esc(grp.groupCn)}</span>
              </div>
              <span class="gd-bg-sum">${esc(grp.summary)}</span>
            </div>
            <div class="gd-biz-grid">
              ${grp.items.map(it => `
                <a class="gd-biz-item" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">
                  <div class="gd-bi-top"><strong>${esc(it.name)}</strong><em>${esc(it.cn)} ↗</em></div>
                  <span class="gd-bi-model">${esc(it.model)}</span>
                  <p>${esc(it.desc)}</p>
                </a>`).join('')}
            </div>
          </section>`).join('')}
      </div>`;
  }

  // ---------- 视图 ②：发展史与 CEO / 掌舵者 ----------
  function renderHistory() {
    const ceo = PROF.ceo;
    const filtered = state.era === 'all' ? PROF.timeline : PROF.timeline.filter(x => x.era === state.era);

    $('historyRoot').innerHTML = `
      <div class="gd-sec-h" style="margin-top:16px">
        <h2>现任掌舵者：${esc(ceo.name)}（${esc(ceo.cnName)}）</h2>
        <span>${esc(ceo.role)}</span>
      </div>

      <section class="gd-card gd-pad gd-ceo-wrap">
        <div>
          <div class="gd-badges">
            <span class="gd-badge">1972 · 印度钦奈</span>
            <span class="gd-badge-sub">2004 入职 Google · 2019 执掌 Alphabet</span>
          </div>
          <h3 style="margin:4px 0 6px;font-size:20px">${esc(ceo.name)} · 成长背景与风格</h3>
          <p style="margin:0;font-size:13.5px;color:var(--sub);line-height:1.6">${esc(ceo.born)}。${esc(ceo.preGoogle)}</p>
          <ul class="gd-ceo-meta">
            ${ceo.education.map(e => `<li>${esc(e)}</li>`).join('')}
          </ul>
          <div class="gd-ceo-style">${esc(ceo.style)}</div>
        </div>
        <div class="gd-career">
          ${ceo.careerPath.map(st => `
            <div class="gd-step">
              <div class="gd-step-yr">${esc(st.year)}</div>
              <div>
                <strong>${esc(st.title)}</strong>
                <p>${esc(st.detail)}</p>
              </div>
            </div>`).join('')}
        </div>
      </section>

      <div class="gd-sec-h">
        <h2>双层超级投票权 & 核心管理层</h2>
        <span>两位创始人借 Class B 牢牢掌握表决权</span>
      </div>

      <section class="gd-share-grid">
        ${PROF.shareStructure.map(s => `
          <article class="gd-share-card">
            <div class="gd-sc-top">
              <strong>${esc(s.cls)} <span style="color:var(--sub);font-weight:500;font-size:13px">(${esc(s.ticker)})</span></strong>
              <span class="gd-sc-vote">${esc(s.votes)}</span>
            </div>
            <p>${esc(s.desc)}</p>
          </article>`).join('')}
      </section>

      <section class="gd-exec-grid">
        ${PROF.executives.map(ex => `
          <article class="gd-exec">
            <h4>${esc(ex.name)} · ${esc(ex.cnName)}<small>${esc(ex.role)}</small></h4>
            <p>${esc(ex.bio)}</p>
          </article>`).join('')}
      </section>

      <div class="gd-sec-h">
        <h2>Google / Alphabet 28 年发展史（1998–2026）</h2>
        <div class="gd-pills" role="group" aria-label="按时代筛选发展史">
          ${PROF.eras.map(e => `<button type="button" class="gd-pill${state.era === e.id ? ' on' : ''}" data-era="${esc(e.id)}">${esc(e.label)}</button>`).join('')}
        </div>
      </div>

      <section class="gd-timeline">
        ${filtered.map(ev => `
          <article class="gd-tl-item">
            <div class="gd-tl-top">
              <span class="gd-tl-yr">${esc(ev.date)}</span>
              <span class="gd-tl-tag">${esc(ev.tag)}</span>
            </div>
            <h3>${esc(ev.title)}</h3>
            <p>${esc(ev.desc)}</p>
            ${ev.refUrl ? `<a class="gd-tl-ref" href="${esc(ev.refUrl)}" target="_blank" rel="noopener noreferrer">一手资料：${esc(ev.refLabel || '查看出处')} ↗</a>` : ''}
          </article>`).join('')}
      </section>`;
  }

  // ---------- 视图 ③：财务透视（近 11 年 + 近 8 季度） ----------
  function renderFinancials() {
    const isAnnual = state.finMode === 'annual';
    const rows = isAnnual ? DATA.annuals : DATA.quarters;
    const lblFn = isAnnual ? (r => `'${String(r.year).slice(2)}`) : (r => r.label.replace(/^20/, ''));
    const modeName = isAnnual ? 'FY2015–FY2025（11 个完整财年）' : '2024 Q4–2026 Q3（最近 8 个自然季）';

    $('financialsRoot').innerHTML = `
      <div class="gd-sec-h" style="margin-top:16px">
        <h2>财务透视 · ${modeName}</h2>
        <div class="gd-pills" role="group" aria-label="切换年度与季度口径">
          <button type="button" class="gd-pill${isAnnual ? ' on' : ''}" data-fin="annual">近 11 年年度 (10-K)</button>
          <button type="button" class="gd-pill${!isAnnual ? ' on' : ''}" data-fin="quarter">近 8 季度 (10-Q/K)</button>
        </div>
      </div>

      <div class="gd-chart-grid">
        <section class="gd-card gd-chart-box">
          <div class="gd-panel-head">
            <h3>营收与净利润 ($B)</h3>
            <div class="gd-leg"><span><i style="background:#30d158"></i>总营收</span><span><i style="background:#64d2ff"></i>GAAP 净利</span></div>
          </div>
          ${renderGroupedBarSvg(rows, lblFn, ['revB', 'niB'], ['#30d158', '#64d2ff'])}
        </section>

        <section class="gd-card gd-chart-box">
          <div class="gd-panel-head">
            <h3>盈利质量三率走势 (%)</h3>
            <div class="gd-leg"><span><i style="background:#30d158"></i>毛利率</span><span><i style="background:#64d2ff"></i>营业利润率</span><span><i style="background:#bf5af2"></i>净利率</span></div>
          </div>
          ${renderMarginLineSvg(rows, lblFn)}
        </section>

        <section class="gd-card gd-chart-box">
          <div class="gd-panel-head">
            <h3>AI 算力投入与自由现金流 ($B)</h3>
            <div class="gd-leg"><span><i style="background:#64d2ff"></i>经营现金流</span><span><i style="background:#ff9f0a"></i>CapEx</span><span><i style="background:#30d158"></i>FCF (负值标红)</span></div>
          </div>
          ${renderGroupedBarSvg(rows, lblFn, ['ocfB', 'capexB', 'fcfB'], ['#64d2ff', '#ff9f0a', '#30d158'])}
        </section>

        <section class="gd-card gd-chart-box">
          <div class="gd-panel-head">
            <h3>8 年业务分部收入演变 ($B · FY18–FY25)</h3>
            <div class="gd-leg">
              <span><i style="background:#4285f4"></i>搜索</span>
              <span><i style="background:#ea4335"></i>YouTube</span>
              <span><i style="background:#8e8e93"></i>联盟</span>
              <span><i style="background:#fbbc05"></i>订阅硬件</span>
              <span><i style="background:#30d158"></i>Cloud</span>
            </div>
          </div>
          ${renderStackedSegmentSvg(DATA.segmentsAnnual)}
        </section>
      </div>

      <section class="gd-card">
        <div class="gd-pad" style="padding-bottom:8px">
          <div class="gd-panel-head" style="margin-bottom:4px">
            <h3>${isAnnual ? '历年完整 GAAP 财务总表（含研发、CapEx、回购与现金储备）' : '近 8 季度 GAAP 财报明细表'}</h3>
            <span>单位：十亿美元 ($B) · 数据源：SEC EDGAR 官方 XBRL</span>
          </div>
        </div>
        <div class="gd-scroll-hint" aria-hidden="true">← 左右滑动查看全部指标 →</div>
        <div class="gd-table-scroll">
          <table class="gd-table">
            <thead>
              <tr>
                <th>${isAnnual ? '财年' : '自然季'}</th>
                <th class="num">总营收</th>
                <th class="num">营收同比</th>
                <th class="num">毛利率</th>
                <th class="num">营业利润</th>
                <th class="num">净利润</th>
                <th class="num">净利率</th>
                <th class="num">研发 R&D</th>
                <th class="num">CapEx</th>
                <th class="num">自由现金流</th>
                ${isAnnual ? '<th class="num">股票回购</th><th class="num">现金储备</th>' : '<th class="num">类型</th>'}
              </tr>
            </thead>
            <tbody>
              ${rows.slice().reverse().map(r => `
                <tr>
                  <td><strong>${isAnnual ? `FY${r.year}` : esc(r.label)}</strong></td>
                  <td class="num"><strong>${fmtB(r.revB)}</strong></td>
                  <td class="num"><span class="${clsVal(r.revYoY)}">${fmtPct(r.revYoY, true)}</span></td>
                  <td class="num">${fmtPct(r.gmPct)}</td>
                  <td class="num">${fmtB(r.oiB)}</td>
                  <td class="num"><span class="${clsVal(r.niB)}">${fmtB(r.niB)}</span></td>
                  <td class="num"><span class="${clsVal(r.nmPct)}">${fmtPct(r.nmPct)}</span></td>
                  <td class="num gd-sub">${fmtB(r.rdB)}</td>
                  <td class="num gd-sub">${fmtB(r.capexB)}</td>
                  <td class="num"><span class="${clsVal(r.fcfB)}">${fmtB(r.fcfB)}</span></td>
                  ${isAnnual
                    ? `<td class="num gd-sub">${fmtB(r.buybackB)}</td><td class="num gd-sub">${fmtB(r.cashB)}</td>`
                    : `<td class="num"><span class="gd-badge-sub">${esc(r.form)}</span></td>`}
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  // ---------- 视图 ④：股价变迁与大事记（2004–2026） ----------
  function sliceMonthly(range) {
    const all = DATA.stockHistory.monthly;
    const map = { '1y': 13, '3y': 37, '5y': 61, '10y': 121 };
    if (!map[range] || all.length <= map[range]) return all;
    return all.slice(all.length - map[range]);
  }

  function renderStockChartSvg(pts, events) {
    const narrow = window.innerWidth <= 640;
    const W = narrow ? 360 : 960;
    const H = narrow ? 230 : 300;
    const padL = 46, padR = 16, padT = 24, padB = 30;
    const uw = W - padL - padR, uh = H - padT - padB;

    const prices = pts.map(p => p[1]);
    const rawMax = Math.max(...prices, 1);
    const stepVal = niceStep(rawMax);
    const maxV = Math.ceil(rawMax / stepVal) * stepVal;
    const minV = 0;

    const xOf = i => padL + (pts.length > 1 ? (i / (pts.length - 1)) * uw : uw / 2);
    const yOf = v => padT + ((maxV - v) / (maxV - minV || 1)) * uh;

    const gridYs = [];
    for (let gv = maxV; gv >= 0; gv -= stepVal) gridYs.push(Math.round(gv * 100) / 100);
    if (!gridYs.includes(0)) gridYs.push(0);

    const grid = gridYs.map(gv => {
      const y = yOf(gv);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,${gv === 0 ? '0.32' : '0.08'})" stroke-width="1"/>
        <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="#a1a1aa" font-size="10.5">$${fmtTick(gv)}</text>`;
    }).join('');

    const isUp = pts[pts.length - 1][1] >= pts[0][1];
    const stroke = isUp ? '#30d158' : '#ff453a';
    const fillId = isUp ? 'gdStockUp' : 'gdStockDn';
    const lineD = pts.map((p, i) => `${i ? 'L' : 'M'}${xOf(i).toFixed(1)} ${yOf(p[1]).toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${xOf(pts.length - 1).toFixed(1)} ${yOf(0).toFixed(1)} L${xOf(0).toFixed(1)} ${yOf(0).toFixed(1)} Z`;

    // X 轴均匀抽 5–7 个时间标签
    const tickCount = narrow ? 4 : 7;
    const xTicks = [];
    for (let k = 0; k < tickCount; k++) {
      const idx = Math.round(k * (pts.length - 1) / (tickCount - 1));
      xTicks.push(`<text x="${xOf(idx).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#a1a1aa" font-size="10">${esc(pts[idx][0])}</text>`);
    }

    // 把区间内的大事件钉在曲线上
    const idxByYm = new Map(pts.map((p, i) => [p[0], i]));
    const markers = events.map(ev => {
      const idx = idxByYm.get(ev.ym);
      if (idx === undefined) return '';
      const cx = xOf(idx), cy = yOf(pts[idx][1]);
      const active = ev.ym === state.activeEventYm;
      const tipX = Math.max(padL + 58, Math.min(W - padR - 58, cx));
      return `<g class="gd-ev-dot" data-ev-ym="${esc(ev.ym)}" style="cursor:pointer">
        ${active ? `<line x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="#64d2ff" stroke-dasharray="3 4" stroke-width="1.2"/>` : ''}
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${active ? 6.5 : 4.5}" fill="${active ? '#64d2ff' : '#ffd60a'}" stroke="#000" stroke-width="1.8"><title>${esc(ev.ym)} ${esc(ev.label)} ($${pts[idx][1].toFixed(2)})</title></circle>
        ${active ? `<rect x="${(tipX - 60).toFixed(1)}" y="${Math.max(2, cy - 28).toFixed(1)}" width="120" height="20" rx="6" fill="#0d1b26" stroke="#64d2ff" stroke-opacity="0.7"/>
          <text x="${tipX.toFixed(1)}" y="${Math.max(15, cy - 14).toFixed(1)}" text-anchor="middle" fill="#e5f6ff" font-size="10.5" font-weight="700">${esc(ev.ym)} · $${pts[idx][1].toFixed(2)}</text>` : ''}
      </g>`;
    }).join('');

    return `<svg class="gd-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="GOOGL 历史复权股价走势与大事件标注">
      <defs>
        <linearGradient id="gdStockUp" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#30d158" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#30d158" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="gdStockDn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ff453a" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#ff453a" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${grid}
      <path d="${areaD}" fill="url(#${fillId})"/>
      <path d="${lineD}" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      ${xTicks.join('')}
      ${markers}
    </svg>`;
  }

  function renderStock() {
    const sh = DATA.stockHistory;
    const pts = sliceMonthly(state.stockRange);
    const firstYm = pts[0][0], lastYm = pts[pts.length - 1][0];
    const rangePct = ((pts[pts.length - 1][1] - pts[0][1]) / pts[0][1] * 100);
    const visibleEvents = PROF.stockEvents.filter(e => e.ym >= firstYm && e.ym <= lastYm);
    if (visibleEvents.length && !visibleEvents.some(e => e.ym === state.activeEventYm)) {
      state.activeEventYm = visibleEvents[visibleEvents.length - 1].ym;
    }

    const r = sh.returnsPct;
    const periods = [
      { label: '近 1 年涨幅', v: r['1y'], sub: 'AI 算力重估期' },
      { label: '近 3 年涨幅', v: r['3y'], sub: 'Gemini 反击周期' },
      { label: '近 5 年涨幅', v: r['5y'], sub: '穿越加息与拆股' },
      { label: '近 10 年涨幅', v: r['10y'], sub: 'Alphabet 重组以来' },
      { label: '2004 上市至今', v: r.sinceIpo, sub: `前复权 $${sh.ipoClose.toFixed(2)} → $${sh.lastClose.toFixed(2)}` }
    ];

    $('stockRoot').innerHTML = `
      <div class="gd-sec-h" style="margin-top:16px">
        <h2>GOOGL 股价变迁与关键节点（2004–2026）</h2>
        <button type="button" class="gd-btn" data-refresh-quote="1">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
          <span>${QUOTE ? `最新 $${QUOTE.p.toFixed(2)} (${QUOTE.pct >= 0 ? '+' : ''}${QUOTE.pct.toFixed(2)}%) · 刷新` : '刷新实时股价'}</span>
        </button>
      </div>

      <section class="gd-ret-strip">
        ${periods.map(p => `
          <div class="gd-ret-box">
            <span>${esc(p.label)}</span>
            <strong class="${clsVal(p.v)}">${fmtPct(p.v, true)}</strong>
            <small>${esc(p.sub)}</small>
          </div>`).join('')}
      </section>

      <section class="gd-card gd-pad">
        <div class="gd-panel-head">
          <div>
            <h3>前复权月度收盘走势（${firstYm} → ${lastYm}，<span class="${clsVal(rangePct)}">${fmtPct(rangePct, true)}</span>）</h3>
            <span>${esc(sh.splitAdjustedNote)} · 区间最高点 ${esc(sh.athMonth)} ($${sh.athClose.toFixed(2)}) · 点击曲线黄点或下方卡片定位事件</span>
          </div>
          <div class="gd-pills" role="group" aria-label="切换股价时间区间">
            ${[['1y', '近 1 年'], ['3y', '近 3 年'], ['5y', '近 5 年'], ['10y', '近 10 年'], ['all', '2004 至今']].map(([k, lb]) =>
              `<button type="button" class="gd-pill${state.stockRange === k ? ' on' : ''}" data-srange="${k}">${lb}</button>`
            ).join('')}
          </div>
        </div>
        ${renderStockChartSvg(pts, visibleEvents)}

        <div class="gd-stock-events">
          ${visibleEvents.slice().reverse().map(ev => {
            const pt = pts.find(p => p[0] === ev.ym);
            return `<button type="button" class="gd-ev-card${ev.ym === state.activeEventYm ? ' on' : ''}" data-ev-ym="${esc(ev.ym)}">
              <div class="gd-ev-top"><b>${esc(ev.label)}</b><span>${esc(ev.ym)}${pt ? ` · $${pt[1].toFixed(2)}` : ''}</span></div>
              <p>${esc(ev.desc)}</p>
            </button>`;
          }).join('')}
        </div>
      </section>`;
  }

  // ---------- 视图 ⑤：2004–2026 SEC 官方财报原件库 ----------
  function renderFilings() {
    const annByYr = new Map(DATA.annuals.map(a => [a.year, a]));
    const qByLbl = new Map(DATA.quarters.map(q => [q.label, q]));

    const all = DATA.filings;
    const list = state.filingFilter === 'all' ? all : all.filter(f => f.form === state.filingFilter);
    const cnt10k = all.filter(f => f.form === '10-K').length;
    const cnt10q = all.filter(f => f.form === '10-Q').length;

    $('filingsRoot').innerHTML = `
      <div class="gd-sec-h" style="margin-top:16px">
        <h2>SEC 官方历年财报原件档案库（2004–2026）</h2>
        <div class="gd-pills" role="group" aria-label="按公告类型筛选">
          <button type="button" class="gd-pill${state.filingFilter === 'all' ? ' on' : ''}" data-ffilter="all">全部 (${all.length})</button>
          <button type="button" class="gd-pill${state.filingFilter === '10-K' ? ' on' : ''}" data-ffilter="10-K">10-K 年报 (${cnt10k})</button>
          <button type="button" class="gd-pill${state.filingFilter === '10-Q' ? ' on' : ''}" data-ffilter="10-Q">近期 10-Q 季报 (${cnt10q})</button>
          <button type="button" class="gd-pill${state.filingFilter === 'S-1' ? ' on' : ''}" data-ffilter="S-1">2004 IPO 招股书</button>
        </div>
      </div>

      <section class="gd-filings-grid">
        ${list.map(f => {
          const note = PROF.filingNotes[f.period] || '';
          const formCls = f.form === '10-K' ? 'f-10k' : (f.form === '10-Q' ? 'f-10q' : 'f-s1');
          const fin = f.form === '10-K' ? annByYr.get(f.year) : (f.form === '10-Q' ? qByLbl.get(f.period) : null);
          const statsHtml = fin ? `
            <div class="gd-fl-stats">
              <span class="gd-fl-stat">营收 <b>${fmtB(fin.revB)}</b></span>
              <span class="gd-fl-stat">净利 <b>${fmtB(fin.niB)}</b></span>
              <span class="gd-fl-stat">CapEx <b>${fmtB(fin.capexB)}</b></span>
              ${fin.gmPct !== null ? `<span class="gd-fl-stat">毛利率 <b>${fmtPct(fin.gmPct)}</b></span>` : ''}
            </div>` : '';
          return `<article class="gd-filing">
            <div class="gd-fl-top">
              <div class="gd-fl-title">
                <strong>${esc(f.period)}</strong>
                <span class="gd-fl-form ${formCls}">${esc(f.form)}</span>
                <span class="gd-badge-sub">${esc(f.entity)}</span>
              </div>
              <span class="gd-fl-date">披露日 ${esc(f.filingDate)}</span>
            </div>
            ${statsHtml}
            <p>${esc(note)}</p>
            <div class="gd-fl-acts">
              <a class="gd-link primary" href="${esc(f.docUrl)}" target="_blank" rel="noopener noreferrer">打开 SEC 官方原件 ↗</a>
              <a class="gd-link" href="${esc(f.indexUrl)}" target="_blank" rel="noopener noreferrer">EDGAR 附件目录 ↗</a>
            </div>
          </article>`;
        }).join('')}
      </section>`;
  }

  // ---------- 实时行情拉取（复用 api.dada.you/quotes） ----------
  async function loadQuote(force = false) {
    if (!force) {
      try {
        const raw = sessionStorage.getItem(QUOTE_CACHE_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p && p.quotes && p.quotes.GOOGL && (Date.now() - p.savedAt) < 180_000) {
            QUOTE = p.quotes.GOOGL;
            QUOTE_TS = p.updatedAt;
            if (DATA && PROF && (state.tab === 'overview' || state.tab === 'stock')) renderActive();
            return;
          }
        }
      } catch {}
    }
    const btns = document.querySelectorAll('[data-refresh-quote]');
    btns.forEach(b => { b.disabled = true; b.classList.add('is-loading'); });
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 7000);
    try {
      const url = force ? `${QUOTES_API}?fresh=1&_=${Date.now()}` : QUOTES_API;
      const res = await fetch(url, { signal: ctl.signal, cache: force ? 'no-store' : 'default' });
      if (!res.ok) return;
      const d = await res.json();
      if (!d || !d.ok || !d.quotes || !d.quotes.GOOGL) return;
      QUOTE = d.quotes.GOOGL;
      QUOTE_TS = d.updatedAt;
      try { sessionStorage.setItem(QUOTE_CACHE_KEY, JSON.stringify({ quotes: d.quotes, updatedAt: d.updatedAt, savedAt: Date.now() })); } catch {}
      if (DATA && PROF && (state.tab === 'overview' || state.tab === 'stock')) renderActive();
    } catch {} finally {
      clearTimeout(timer);
      document.querySelectorAll('[data-refresh-quote]').forEach(b => { b.disabled = false; b.classList.remove('is-loading'); });
    }
  }

  // ---------- 事件代理 ----------
  document.querySelectorAll('[data-tab]').forEach(el => {
    el.addEventListener('click', e => {
      e.preventDefault();
      switchTab(el.dataset.tab, true);
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });
  window.addEventListener('hashchange', applyHash);

  document.addEventListener('click', e => {
    const refBtn = e.target.closest('[data-refresh-quote]');
    if (refBtn) { loadQuote(true); return; }

    const mixBtn = e.target.closest('[data-mix]');
    if (mixBtn) { state.mixMode = mixBtn.dataset.mix; renderOverview(); return; }

    const eraBtn = e.target.closest('[data-era]');
    if (eraBtn) { state.era = eraBtn.dataset.era; renderHistory(); return; }

    const finBtn = e.target.closest('[data-fin]');
    if (finBtn) { state.finMode = finBtn.dataset.fin; renderFinancials(); return; }

    const srBtn = e.target.closest('[data-srange]');
    if (srBtn) { state.stockRange = srBtn.dataset.srange; renderStock(); return; }

    const evEl = e.target.closest('[data-ev-ym]');
    if (evEl) { state.activeEventYm = evEl.dataset.evYm; renderStock(); return; }

    const ffBtn = e.target.closest('[data-ffilter]');
    if (ffBtn) { state.filingFilter = ffBtn.dataset.ffilter; renderFilings(); return; }
  });

  const narrowMQ = window.matchMedia('(max-width: 640px)');
  if (narrowMQ.addEventListener) narrowMQ.addEventListener('change', () => { if (DATA && (state.tab === 'stock' || state.tab === 'overview')) renderActive(); });

  // ---------- 启动 ----------
  Promise.all([
    fetch('data/google.json').then(r => (r.ok ? r.json() : Promise.reject(r.status))),
    fetch('data/profile.json').then(r => (r.ok ? r.json() : Promise.reject(r.status)))
  ]).then(([g, p]) => {
    DATA = g;
    PROF = p;
    applyHash();
    loadQuote(false);
  }).catch(() => {
    $('overviewRoot').innerHTML = '<div class="empty"><b>Alphabet 财报与档案数据加载失败</b><p>请刷新页面重试。</p></div>';
  });
})();
