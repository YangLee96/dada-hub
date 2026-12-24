// ===== AI 产业链上市公司实时行情映射、拉取与原生 SVG 走势图 =====
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const QUOTES_API = 'https://api.dada.you/quotes';
  const CACHE_KEY = 'dada_ai_quotes_v2';
  const CACHE_TTL_MS = 180_000;

  // 严格对应 landscape.json item.id（美股 / ADR 优先；无美股主板者使用主交易所代码）
  const STOCK_MAP = {
    'tesla-optimus':        { sym: 'TSLA' },
    'tesla-fsd':            { sym: 'TSLA' },
    'unitree-g1-h1':        { sym: '688836.SS' },
    'waymo-driver':         { sym: 'GOOGL', parent: 'Alphabet' },
    'mobileye':             { sym: 'MBLY' },
    'apollo-go':            { sym: 'BIDU', parent: '百度' },
    'isomorphic-alphafold': { sym: 'GOOGL', parent: 'Alphabet' },
    'github-copilot':       { sym: 'MSFT', parent: 'Microsoft' },
    'modelscope':           { sym: 'BABA', parent: '阿里巴巴' },
    'anthropic-claude':     { sym: 'ANT' },
    'google-gemini':        { sym: 'GOOGL', parent: 'Alphabet' },
    'alibaba-qwen':         { sym: 'BABA', parent: '阿里巴巴' },
    'naver-hyperclova':     { sym: '035420.KS' },
    'google-veo':           { sym: 'GOOGL', parent: 'Alphabet' },
    'kuaishou-kling':       { sym: '1024.HK' },
    'minimax-hailuo':       { sym: '0100.HK' },
    'coreweave':            { sym: 'CRWV' },
    'nebius':               { sym: 'NBIS' },
    'aws-bedrock':          { sym: 'AMZN', parent: 'Amazon' },
    'azure-ai':             { sym: 'MSFT' },
    'gcp-vertex':           { sym: 'GOOGL', parent: 'Alphabet' },
    'aliyun-pai':           { sym: 'BABA', parent: '阿里巴巴' },
    'asml-euv':             { sym: 'ASML' },
    'tsmc-cowos':           { sym: 'TSM' },
    'nvidia-gpu':           { sym: 'NVDA' },
    'amd-instinct':         { sym: 'AMD' },
    'google-tpu':           { sym: 'GOOGL', parent: 'Alphabet' },
    'arm-arch':             { sym: 'ARM' },
    'cerebras-wse':         { sym: 'CBRS' },
    'sk-hynix-hbm':         { sym: '000660.KS' },
    'samsung-hbm':          { sym: '005930.KS' },
    'broadcom-asic':        { sym: 'AVGO' }
  };

  const CUR_PREFIX = { USD: '$', HKD: 'HK$', CNY: '¥', KRW: '₩', TWD: 'NT$', EUR: '€' };

  function dirOf(pct) {
    if (typeof pct !== 'number' || !Number.isFinite(pct) || Math.abs(pct) < 0.005) return 'flat';
    return pct > 0 ? 'up' : 'down';
  }

  function formatPrice(q) {
    if (!q || typeof q.p !== 'number') return '';
    const pre = CUR_PREFIX[q.cur] || (q.cur ? q.cur + ' ' : '');
    const digits = q.cur === 'KRW' ? 0 : (Math.abs(q.p) >= 1000 ? 1 : 2);
    return pre + q.p.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  function formatChange(q) {
    if (!q || typeof q.c !== 'number') return '';
    const digits = q.cur === 'KRW' ? 0 : 2;
    const sign = q.c > 0 ? '+' : (q.c < 0 ? '-' : '');
    return sign + Math.abs(q.c).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  function formatPct(pct) {
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return '';
    const sign = pct > 0 ? '+' : '';
    return `${sign}${pct.toFixed(2)}%`;
  }

  function sparklineSvg(series, dir, w = 136, h = 38) {
    const pts = Array.isArray(series) ? series.filter(v => typeof v === 'number' && Number.isFinite(v)) : [];
    if (pts.length < 2) return '';
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = max - min || 1;
    const padX = 3, padY = 5;
    const uw = w - padX * 2, uh = h - padY * 2;
    const coords = pts.map((v, i) => [
      padX + (i / (pts.length - 1)) * uw,
      padY + (1 - (v - min) / span) * uh
    ]);
    const lineD = coords.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const last = coords[coords.length - 1];
    const areaD = `${lineD} L${last[0].toFixed(1)} ${(h - 1).toFixed(1)} L${coords[0][0].toFixed(1)} ${(h - 1).toFixed(1)} Z`;
    const stroke = dir === 'up' ? '#30d158' : (dir === 'down' ? '#ff453a' : '#8e8e93');
    const fill = dir === 'up' ? 'rgba(48,209,88,0.16)' : (dir === 'down' ? 'rgba(255,69,58,0.16)' : 'rgba(142,142,147,0.14)');
    return `<svg class="ai-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="近30日股价走势">
      <path d="${areaD}" fill="${fill}"/>
      <path d="${lineD}" fill="none" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.6" fill="${stroke}"/>
    </svg>`;
  }

  function renderQuoteCard(itemId, quotesMap, opts = {}) {
    const info = STOCK_MAP[itemId];
    if (!info || !quotesMap || !quotesMap[info.sym]) return '';
    const q = quotesMap[info.sym];
    const dir = dirOf(q.pct);
    const pts = Array.isArray(q.s) ? q.s : [];
    const hi = pts.length ? Math.max(...pts) : null;
    const lo = pts.length ? Math.min(...pts) : null;
    const compact = !!opts.compact;
    const parentNote = info.parent ? `<span class="ai-q-parent">母公司 ${esc(info.parent)}</span>` : '';
    const rangeNote = (!compact && hi !== null && lo !== null)
      ? `<span class="ai-q-range">30日 ${esc(formatPrice({ p: lo, cur: q.cur }))} – ${esc(formatPrice({ p: hi, cur: q.cur }))}</span>`
      : '';
    return `<div class="ai-quote-card is-${dir}${compact ? ' is-compact' : ''}">
      <div class="ai-q-left">
        <div class="ai-q-top">
          <span class="ai-q-sym">${esc(info.sym)}</span>
          ${q.ex ? `<span class="ai-q-ex">${esc(q.ex)}</span>` : ''}
          ${parentNote}
        </div>
        <div class="ai-q-nums">
          <strong class="ai-q-price">${esc(formatPrice(q))}</strong>
          <span class="ai-q-chg is-${dir}">${esc(formatChange(q))} (${esc(formatPct(q.pct))})</span>
        </div>
        <div class="ai-q-foot">
          ${rangeNote}
          <span>延迟行情 · 绿涨红跌 · 仅供参考</span>
        </div>
      </div>
      <div class="ai-q-right">
        ${sparklineSvg(q.s, dir, compact ? 116 : 156, compact ? 36 : 44)}
      </div>
    </div>`;
  }

  let inflight = null;
  function fetchQuotes(force = false) {
    if (!force && inflight) return inflight;
    if (!force) {
      try {
        const raw = sessionStorage.getItem(CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.quotes && (Date.now() - parsed.savedAt) < CACHE_TTL_MS) {
            return Promise.resolve(parsed);
          }
        }
      } catch {}
    }
    const reqUrl = force ? `${QUOTES_API}?fresh=1&_=${Date.now()}` : QUOTES_API;
    const p = (async () => {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 7000);
      try {
        const res = await fetch(reqUrl, { signal: ctl.signal, cache: force ? 'no-store' : 'default' });
        if (!res.ok) return null;
        const data = await res.json();
        if (!data || !data.ok || !data.quotes) return null;
        const payload = { quotes: data.quotes, updatedAt: data.updatedAt, savedAt: Date.now() };
        try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload)); } catch {}
        return payload;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
        if (inflight === p) inflight = null;
      }
    })();
    if (!force) inflight = p;
    return p;
  }

  window.AI_STOCKS = {
    STOCK_MAP,
    dirOf,
    formatPrice,
    formatChange,
    formatPct,
    sparklineSvg,
    renderQuoteCard,
    fetchQuotes
  };
})();
