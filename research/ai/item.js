// ===== AI 单品深度研究页（research/ai/item.html?id=<slug>） =====
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TYPE_LABEL = { official: '官网', paper: '论文', repo: '开源', docs: '文档' };
  const root = document.getElementById('itemRoot');

  function hostOf(url) {
    try {
      const u = new URL(url);
      const path = u.pathname.replace(/\/$/, '');
      return u.hostname.replace(/^www\./, '') + (path.length > 0 && path.length <= 28 ? path : '');
    } catch {
      return url;
    }
  }

  function linkSummary(links) {
    const seen = [];
    (links || []).forEach(l => {
      const lb = TYPE_LABEL[l.type];
      if (lb && !seen.includes(lb)) seen.push(lb);
    });
    return seen.join(' · ');
  }

  function formatPoint(text) {
    const idx = text.indexOf('：');
    if (idx > 0 && idx < 28) {
      return `<strong>${esc(text.slice(0, idx + 1))}</strong>${esc(text.slice(idx + 1))}`;
    }
    return esc(text);
  }

  function renderNotFound(id) {
    document.title = '未找到该研究档案 · AI · DADA.YOU 创意台';
    root.innerHTML = `<div class="empty ai-notfound">
      <b>没有找到「${esc(id || '未指定')}」对应的 AI 研究档案</b>
      <p>可以返回 AI 行业全景重新浏览，或直接查看以下代表研究：</p>
      <div class="ai-notfound-links">
        <a href="./">← 返回 AI 行业全景</a>
        <a href="item.html?id=tesla-optimus">Tesla · Optimus</a>
        <a href="item.html?id=deepseek">DeepSeek-R1 / V3</a>
        <a href="item.html?id=nvidia-gpu">NVIDIA · Blackwell</a>
        <a href="item.html?id=asml-euv">ASML · EUV 光刻机</a>
      </div>
    </div>`;
  }

  function renderChainNodes(list, lookup) {
    return (list || []).map(entry => {
      if (entry.id && lookup.has(entry.id)) {
        const rec = lookup.get(entry.id);
        return `<a class="ai-node-chip" href="item.html?id=${encodeURIComponent(entry.id)}" data-level="${rec.layer.level}">
          <div class="ai-node-chip-l">
            <div class="ai-node-chip-top">
              <span class="ai-node-dot"></span>
              <span class="ai-node-lvl">${esc(rec.layer.code)}</span>
              <span class="ai-node-title">${esc(rec.item.company)} · ${esc(rec.item.product)}</span>
            </div>
            ${entry.note ? `<div class="ai-node-note">${esc(entry.note)}</div>` : ''}
          </div>
          <span class="ai-node-go" aria-hidden="true">›</span>
        </a>`;
      }
      return `<div class="ai-node-chip">
        <div class="ai-node-chip-l">
          <div class="ai-node-chip-top"><span class="ai-node-title">${esc(entry.label || '')}</span></div>
          ${entry.note ? `<div class="ai-node-note">${esc(entry.note)}</div>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  const DATA_SHA = '06410ec';
  const CACHE_NAME = 'dada-ai-' + DATA_SHA;
  const IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';
  const DATA_URLS = IS_LOCAL ? ['data/landscape.json'] : [
    `https://fastly.jsdelivr.net/gh/YangLee96/dada-hub@${DATA_SHA}/research/ai/data/landscape.json`,
    `https://testingcf.jsdelivr.net/gh/YangLee96/dada-hub@${DATA_SHA}/research/ai/data/landscape.json`,
    `https://gcore.jsdelivr.net/gh/YangLee96/dada-hub@${DATA_SHA}/research/ai/data/landscape.json`,
    'data/landscape.json',
    `https://cdn.jsdelivr.net/gh/YangLee96/dada-hub@${DATA_SHA}/research/ai/data/landscape.json`
  ];

  async function loadLandscapeData() {
    const cacheKey = `landscape.json?${DATA_SHA}`;
    let cache = null;
    try { if ('caches' in window) cache = await caches.open(CACHE_NAME); } catch {}
    if (cache) {
      try {
        const hit = await cache.match(cacheKey);
        if (hit && hit.ok) return await hit.json();
      } catch {}
    }
    const ctrls = DATA_URLS.map(() => new AbortController());
    const race = DATA_URLS.map((url, idx) => {
      const ctrl = ctrls[idx];
      const timer = setTimeout(() => ctrl.abort(), 12000);
      return fetch(url, { signal: ctrl.signal })
        .then(r => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))))
        .then(txt => {
          clearTimeout(timer);
          const data = JSON.parse(txt);
          if (!data || !Array.isArray(data.layers)) throw new Error('数据格式异常');
          ctrls.forEach((c, i) => { if (i !== idx) try { c.abort(); } catch {} });
          if (cache) {
            cache.put(cacheKey, new Response(txt, { headers: { 'Content-Type': 'application/json; charset=utf-8' } })).catch(() => {});
          }
          return data;
        })
        .catch(err => { clearTimeout(timer); throw err; });
    });
    if (typeof Promise.any === 'function') return Promise.any(race);
    for (let i = 0; i < DATA_URLS.length; i++) {
      try { const r = await fetch(DATA_URLS[i]); if (r.ok) return await r.json(); } catch {}
    }
    throw new Error('加载失败');
  }

  const targetId = new URLSearchParams(location.search).get('id');

  loadLandscapeData()
    .then(data => {
      const lookup = new Map();
      const flat = [];
      const outputMap = new Map(data.outputs.map(o => [o.id, o]));
      const glossMap = new Map((data.glossary || []).map(g => [g.id, g]));

      data.layers.forEach(layer => {
        layer.categories.forEach(cat => {
          cat.items.forEach(item => {
            const rec = {
              layer, cat, item, flatIdx: flat.length,
              upEntries: (item.upstream || []).slice(),
              downEntries: (item.downstream || []).slice(),
              upIds: new Set((item.upstream || []).map(x => x.id).filter(Boolean)),
              downIds: new Set((item.downstream || []).map(x => x.id).filter(Boolean))
            };
            lookup.set(item.id, rec);
            flat.push(rec);
          });
        });
      });

      // 双向补齐对称上下游节点，与全景大树保持 100% 一致
      lookup.forEach((r, id) => {
        (r.item.upstream || []).forEach(u => {
          const upRec = u.id && lookup.get(u.id);
          if (upRec && !upRec.downIds.has(id) && !upRec.upIds.has(id)) {
            upRec.downIds.add(id);
            upRec.downEntries.push({ id, note: u.note || '' });
          }
        });
        (r.item.downstream || []).forEach(dn => {
          const dnRec = dn.id && lookup.get(dn.id);
          if (dnRec && !dnRec.upIds.has(id) && !dnRec.downIds.has(id)) {
            dnRec.upIds.add(id);
            dnRec.upEntries.push({ id, note: dn.note || '' });
          }
        });
      });

      const rec = targetId && lookup.get(targetId);
      if (!rec) { renderNotFound(targetId); return; }

      const { layer, cat, item, flatIdx } = rec;
      document.title = `${item.company} · ${item.product} · AI 研究 · DADA.YOU 创意台`;

      const primaryLink = (item.links || []).find(l => l.type === 'official') || (item.links || [])[0];
      const chainCount = rec.upEntries.length + rec.downEntries.length;
      const relTerms = (item.terms || []).map(tid => glossMap.get(tid)).filter(Boolean);
      const prev = flatIdx > 0 ? flat[flatIdx - 1] : null;
      const next = flatIdx < flat.length - 1 ? flat[flatIdx + 1] : null;
      const arrowSvg = '<svg viewBox="0 0 36 22" aria-hidden="true"><path stroke-dasharray="3 3" d="M2 11h26"/><path stroke-linecap="round" stroke-linejoin="round" d="M24 5l6 6-6 6"/></svg>';

      root.innerHTML = `
        <section class="ai-item-hero" data-level="${layer.level}">
          <div class="crumb"><a href="../../">首页</a> › <a href="../">研究</a> › <a href="./">AI</a> › <a href="./?level=${layer.level}">${esc(layer.code)} ${esc(layer.title)}</a> › ${esc(cat.name)}</div>
          <div class="ai-item-badges">
            <span class="ai-level-pill">${esc(layer.num)} / ${esc(layer.code)} · ${esc(layer.title)}</span>
            <span class="ai-meta-pill">${esc(cat.name)}</span>
            <span class="ai-meta-pill">${esc(item.countryCode)} · ${esc(item.countryName)}</span>
            ${item.stage ? `<span class="ai-meta-pill">${esc(item.stage)}</span>` : ''}
          </div>
          <h1>${esc(item.company)}</h1>
          <p class="ai-item-sub">${esc(item.product)}</p>
          <p class="ai-item-lede">${esc(item.summary || item.plain)}</p>

          <div class="ai-item-acts">
            ${primaryLink ? `<a class="ai-btn-white" href="${esc(primaryLink.url)}" target="_blank" rel="noopener noreferrer">访问${esc(TYPE_LABEL[primaryLink.type] || '官网')} ↗</a>` : ''}
            <nav class="ai-jump-bar" aria-label="页内导航">
              <a href="#tech">技术路线</a>
              <a href="#chain">上下游链</a>
              <a href="#refs">一手资料 (${(item.links || []).length})</a>
              ${relTerms.length ? `<a href="#terms">相关术语 (${relTerms.length})</a>` : ''}
              <a href="#peers">同赛道对比 (${cat.items.length})</a>
            </nav>
          </div>

          <div id="itemQuoteSlot"></div>

          <div class="ai-facts">
            <div class="ai-fact"><span>垂直层级</span><b>${esc(layer.shortLabel || layer.code)}</b></div>
            <div class="ai-fact"><span>触达方式</span><b>${esc(item.touchpoint || '企业/开发者服务')}</b></div>
            <div class="ai-fact"><span>上下游关联</span><b>${chainCount} 个节点</b></div>
            <div class="ai-fact"><span>一手参考资料</span><b>${(item.links || []).length} 份</b></div>
          </div>
        </section>

        <!-- 白话解读 + 核心产物 -->
        <section class="ai-sec">
          <div class="ai-deep-grid">
            <div class="ai-box">
              <h3>一分钟看懂它在做什么</h3>
              <p>${esc(item.plain || item.summary)}</p>
            </div>
            <div class="ai-box accent">
              <h3>核心产物（Deliverable）</h3>
              <p>${esc(item.deliverable || layer.layerOutput)}</p>
              <div class="ai-box-tags">${(item.outputs || []).map(oid => {
                const o = outputMap.get(oid);
                if (!o) return '';
                const isDirect = (item.primaryOutputs || []).includes(oid);
                return `<a href="./?output=${encodeURIComponent(oid)}">${esc(o.title)}${isDirect ? '' : ' · 支撑'}</a>`;
              }).join('')}</div>
            </div>
          </div>
        </section>

        <!-- 技术路线 + 护城河与挑战 -->
        <section class="ai-sec" id="tech" data-level="${layer.level}">
          <div class="ai-sec-h"><h2>技术路线与产业定位</h2><span>既看核心机制，也看客观短板</span></div>
          <div class="ai-deep-grid even">
            <div class="ai-box">
              <h3>核心技术路线与关键机制</h3>
              <ul class="ai-bul">${(item.mechanisms || []).map(m => `<li>${formatPoint(m)}</li>`).join('')}</ul>
            </div>
            <div class="ai-box">
              <h3>产业链护城河</h3>
              <ul class="ai-bul moat">${(item.moat || []).map(m => `<li>${formatPoint(m)}</li>`).join('')}</ul>
              <div class="ai-sub-div"></div>
              <h4 class="ai-sub-h">当前瓶颈与挑战</h4>
              <ul class="ai-bul chal">${(item.challenges || []).map(c => `<li>${formatPoint(c)}</li>`).join('')}</ul>
            </div>
          </div>
        </section>

        <!-- 可点击上下游产业链图谱 -->
        <section class="ai-sec" id="chain" data-level="${layer.level}">
          <div class="ai-sec-h"><h2>产业链上下游传导</h2><span>点击带 › 的关联节点可直接穿梭查看对应研究档案</span></div>
          <div class="ai-chain-board">
            <div class="ai-chain-col">
              <div class="ai-chain-col-h"><span>上游依赖</span><small>UPSTREAM</small></div>
              ${renderChainNodes(rec.upEntries, lookup)}
            </div>
            <div class="ai-chain-arrow">${arrowSvg}</div>
            <div class="ai-chain-col center">
              <span class="ai-center-code">${esc(layer.num)} / ${esc(layer.code)} · 当前节点</span>
              <div class="ai-center-name">${esc(item.company)}</div>
              <div class="ai-center-prod">${esc(item.product)}</div>
              <div class="ai-center-io">${esc(item.deliverable || layer.layerOutput)}</div>
            </div>
            <div class="ai-chain-arrow">${arrowSvg}</div>
            <div class="ai-chain-col">
              <div class="ai-chain-col-h"><span>下游赋能</span><small>DOWNSTREAM</small></div>
              ${renderChainNodes(rec.downEntries, lookup)}
            </div>
          </div>
        </section>

        <!-- 一手参考资料 -->
        <section class="ai-sec" id="refs">
          <div class="ai-sec-h"><h2>一手参考资料</h2><span>官网、原始论文、开源仓库与官方文档</span></div>
          <div class="ai-refs-grid">${(item.links || []).map(lk => `
            <a class="ai-ref-card" href="${esc(lk.url)}" target="_blank" rel="noopener noreferrer">
              <div class="ai-ref-top">
                <span class="ai-badge t-${esc(lk.type)}">${esc(TYPE_LABEL[lk.type] || '参考')}</span>
                <span class="ai-ref-ext" aria-hidden="true">↗</span>
              </div>
              <h3>${esc(lk.title)}</h3>
              <p>${esc(lk.note || '')}</p>
              <span class="ai-ref-host">${esc(hostOf(lk.url))}</span>
            </a>`).join('')}
          </div>
        </section>

        ${relTerms.length ? `
        <!-- 本条目相关术语 -->
        <section class="ai-sec" id="terms">
          <div class="ai-sec-h"><h2>相关核心术语</h2><span>看不懂上面出现的缩写？直接在这里扫盲</span></div>
          <div class="ai-terms-grid">${relTerms.map(t => `
            <div class="ai-term-card">
              <div class="ai-term-top"><strong>${esc(t.term)}</strong><span>${esc(t.en)}</span></div>
              <p>${esc(t.plain)}</p>
            </div>`).join('')}
          </div>
        </section>` : ''}

        <!-- 同赛道竞品对比 -->
        <section class="ai-sec" id="peers" data-level="${layer.level}">
          <div class="ai-sec-h"><h2>同赛道横向对比 · ${esc(cat.name)}</h2><span>${esc(cat.plain || '')}</span></div>
          <div class="ai-peers-grid">${cat.items.map(p => {
            const isCur = p.id === item.id;
            const inner = `
              <div class="ai-peer-top">
                <span class="ai-country">${esc(p.countryCode)} · ${esc(p.countryName)}</span>
                ${isCur ? '<span class="ai-peer-cur">当前查看</span>' : ''}
              </div>
              <h3>${esc(p.company)}</h3>
              <div class="p">${esc(p.product)}</div>
              <p>${esc(p.plain || p.summary)}</p>
              <div class="srcs">${esc(linkSummary(p.links))}</div>`;
            return isCur
              ? `<div class="ai-peer is-cur">${inner}</div>`
              : `<a class="ai-peer" href="item.html?id=${encodeURIComponent(p.id)}">${inner}</a>`;
          }).join('')}</div>
        </section>

        <!-- 上下项研究导航 -->
        <nav class="ai-fnav" aria-label="切换研究档案">
          ${prev ? `<a href="item.html?id=${encodeURIComponent(prev.item.id)}"><small>‹ 上一项 · ${esc(prev.layer.code)}</small><b>${esc(prev.item.company)} · ${esc(prev.item.product)}</b></a>` : '<div></div>'}
          ${next ? `<a class="next" href="item.html?id=${encodeURIComponent(next.item.id)}"><small>下一项 · ${esc(next.layer.code)} ›</small><b>${esc(next.item.company)} · ${esc(next.item.product)}</b></a>` : '<div></div>'}
        </nav>
        <div class="ai-fnav-back"><a href="./?level=${layer.level}">← 返回 AI 行业全景（${esc(layer.code)} ${esc(layer.title)}）</a></div>
      `;

      const ST = window.AI_STOCKS;
      if (ST && ST.STOCK_MAP[item.id]) {
        ST.fetchQuotes().then(res => {
          const slot = document.getElementById('itemQuoteSlot');
          if (!slot || !res || !res.quotes) return;
          slot.innerHTML = ST.renderQuoteCard(item.id, res.quotes, { compact: false });
        });
      }
    })
    .catch(() => {
      root.innerHTML = '<div class="empty ai-notfound"><b>研究数据加载失败</b><p>请刷新页面重试。</p></div>';
    });
})();
