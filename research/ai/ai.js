// ===== AI 行业全球全景专题 · 交互、导读与增强速览 =====
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const TYPE_LABEL = { official: '官网', paper: '论文', repo: '开源', docs: '文档' };
  const GLOSS_GROUPS = [
    { id: 'all', label: '全部术语' },
    { id: 'hardware', label: '算力硬件' },
    { id: 'cloud', label: '智算与推理' },
    { id: 'model', label: '模型与架构' },
    { id: 'app', label: '开发应用与具身' }
  ];

  function highlight(text, query) {
    const safe = esc(text);
    if (!query) return safe;
    const re = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    return safe.replace(re, '<mark class="ai-hl">$1</mark>');
  }

  function linkSummaryText(links) {
    const seen = [];
    (links || []).forEach(l => {
      const lb = TYPE_LABEL[l.type];
      if (lb && !seen.includes(lb)) seen.push(lb);
    });
    return seen.join(' · ');
  }

  const state = {
    searchQuery: '',
    activeRegion: 'all',
    activeLevel: 'all',
    activeOutput: null,
    order: 'topDown',
    isCompact: false,
    outputsExpanded: true,
    foldTab: 'guide',
    glossGroup: 'all'
  };

  let DATA = null;
  const outputTitleMap = new Map();
  const itemLookup = new Map();
  let lastTrigger = null;

  const $ = id => document.getElementById(id);
  const statsBar = $('statsBar');
  const guideFold = $('guideFold');
  const guidePane = $('guidePane');
  const glossaryPane = $('glossaryPane');
  const scopePane = $('scopePane');
  const regionFilterBar = $('regionFilterBar');
  const layerFilterBar = $('layerFilterBar');
  const outputsGrid = $('outputsGrid');
  const toggleOutputsBtn = $('toggleOutputsBtn');
  const toggleOutputsLabel = $('toggleOutputsLabel');
  const clearOutputFilterBtn = $('clearOutputFilterBtn');
  const activeStatusBanner = $('activeStatusBanner');
  const activeStatusText = $('activeStatusText');
  const clearAllFiltersBtn = $('clearAllFiltersBtn');
  const emptyState = $('emptyState');
  const emptyResetBtn = $('emptyResetBtn');
  const layersContainer = $('layersContainer');
  const searchInput = $('searchInput');
  const clearSearchBtn = $('clearSearchBtn');
  const orderTopDownBtn = $('orderTopDownBtn');
  const orderBottomUpBtn = $('orderBottomUpBtn');
  const compactToggleBtn = $('compactToggleBtn');
  const compactNotice = $('compactNotice');
  const exitCompactBtn = $('exitCompactBtn');
  const detailModal = $('detailModal');
  const modalBackdrop = $('modalBackdrop');
  const closeModalBtn = $('closeModalBtn');

  function applyUrlParams() {
    const p = new URLSearchParams(location.search);
    const r = p.get('region');
    if (r && DATA.regions.some(x => x.id === r)) state.activeRegion = r;
    const lv = p.get('level');
    if (lv && DATA.layers.some(l => String(l.level) === lv)) state.activeLevel = lv;
    const out = p.get('output');
    if (out && DATA.outputs.some(o => o.id === out)) state.activeOutput = out;
    const q = p.get('q');
    if (q) {
      state.searchQuery = q;
      searchInput.value = q;
      clearSearchBtn.classList.remove('hidden');
    }
    if (location.hash === '#guide') openFoldTab('guide', false);
    else if (location.hash === '#glossary') openFoldTab('glossary', false);
  }

  function initData() {
    let totalCategories = 0;
    let totalItems = 0;
    let totalLinks = 0;
    const countries = new Set();

    DATA.outputs.forEach(o => outputTitleMap.set(o.id, o.title));
    DATA.layers.forEach(layer => {
      totalCategories += layer.categories.length;
      layer.categories.forEach(cat => {
        cat.items.forEach(item => {
          const outNames = (item.outputs || []).map(id => outputTitleMap.get(id) || '').join(' ');
          item._search = `${layer.code} ${layer.title} ${layer.layerOutput} ${cat.name} ${item.company} ${item.product} ${item.countryCode} ${item.countryName} ${item.summary} ${item.plain || ''} ${item.deliverable} ${outNames}`.toLowerCase();
          itemLookup.set(item.id, { layer, categoryName: cat.name, item });
          item.countryCode.split('/').forEach(c => countries.add(c.trim()));
          totalItems++;
          totalLinks += (item.links || []).length;
        });
      });
    });

    statsBar.textContent = `${DATA.layers.length} 大垂直层级 · ${DATA.outputs.length} 类核心产物 · ${totalCategories} 个赛道 · ${totalItems} 项研究档案 · ${totalLinks} 份一手资料 · ${(DATA.glossary || []).length} 个术语 · 覆盖 ${countries.size} 个国家与地区`;
  }

  // ---------- 折叠新手导读（三分钟看懂 / 术语词典 / 口径与图例） ----------
  function renderGuideContent() {
    const G = DATA.guide;
    if (!G) return;

    const layerMap = new Map(DATA.layers.map(l => [l.level, l]));
    guidePane.innerHTML = `
      <p class="ai-fold-intro">${esc(G.intro)}</p>
      <h3 class="ai-journey-h">${esc(G.journeyTitle)}</h3>
      <div class="ai-journey">${G.journey.map((s, i) => `
        <div class="ai-jstep" data-level="${esc(s.code.slice(1))}">
          <div class="ai-jstep-top"><span class="ai-jstep-code">0${i + 1} · ${esc(s.code)}</span><strong>${esc(s.title)}</strong></div>
          <p>${esc(s.text)}</p>
        </div>`).join('')}
      </div>
      <h3 class="ai-journey-h">6 层白话速览（点击直达该层）</h3>
      <div class="ai-analogies">${G.layerAnalogies.map(a => {
        const ly = layerMap.get(a.level);
        return `<button type="button" class="ai-analogy" data-jump-level="${a.level}" data-level="${a.level}">
          <div class="ai-analogy-top"><b>${esc(ly ? ly.code : 'L' + a.level)}</b><span>${esc(ly ? ly.title : '')}</span></div>
          <strong>${esc(a.analogy)}</strong>
          <small>${esc(a.example)}</small>
        </button>`;
      }).join('')}
      </div>
      <div class="ai-faq">${G.faq.map(f => `
        <div class="ai-faq-item"><b>${esc(f.q)}</b><p>${esc(f.a)}</p></div>`).join('')}
      </div>`;

    scopePane.innerHTML = `
      <p class="ai-fold-intro">${esc(G.scope.criteria)}（最近核验：${esc(G.scope.verifiedAt)}）</p>
      <div class="ai-scope-grid">${G.scope.legend.map(x => `
        <div class="ai-scope-row"><span class="ai-badge t-${esc(x.type)}">${esc(x.label)}</span><span>${esc(x.desc)}</span></div>`).join('')}
      </div>`;

    renderGlossaryPane();
  }

  const DATA_SHA = 'e0d2037';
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

    // 多源竞速：最快返回合法 JSON 的节点胜出，其余请求立即中止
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
      try {
        const r = await fetch(DATA_URLS[i]);
        if (r.ok) return await r.json();
      } catch {}
    }
    throw new Error('所有节点均加载失败');
  }

  function syncNavHighlight(activeTab) {
    const homeLink = document.querySelector('.snav-l [data-nav-home]');
    const foldLinks = document.querySelectorAll('.snav-l [data-fold-tab]');
    const foldOn = guideFold.open && (activeTab === 'guide' || activeTab === 'glossary');
    if (homeLink) {
      homeLink.classList.toggle('on', !foldOn);
      if (!foldOn) homeLink.setAttribute('aria-current', 'page');
      else homeLink.removeAttribute('aria-current');
    }
    foldLinks.forEach(a => {
      const on = foldOn && a.dataset.foldTab === activeTab;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function renderGlossaryPane() {
    if (!DATA) return;
    const list = (DATA.glossary || []).filter(g => state.glossGroup === 'all' || g.group === state.glossGroup);
    glossaryPane.innerHTML = `
      <div class="ai-gloss-bar">${GLOSS_GROUPS.map(g =>
        `<button type="button" data-gloss="${esc(g.id)}" class="ai-pill ${state.glossGroup === g.id ? 'on' : ''}">${esc(g.label)}</button>`
      ).join('')}</div>
      <dl class="ai-gloss-dl">${list.map(t => `
        <div class="ai-gloss-item">
          <dt><strong>${esc(t.term)}</strong><span>${esc(t.en)}</span><em>${esc(t.layer)}</em></dt>
          <dd>${esc(t.plain)}</dd>
          ${t.exampleIds && t.exampleIds.length ? `<div class="ai-gloss-ex">${t.exampleIds.map(id => {
            const rec = itemLookup.get(id);
            return rec ? `<a href="item.html?id=${encodeURIComponent(id)}">${esc(rec.item.company)} ›</a>` : '';
          }).join('')}</div>` : ''}
        </div>`).join('')}
      </dl>`;
  }

  function setFoldTab(tab) {
    state.foldTab = tab;
    guideFold.querySelectorAll('[role="tab"]').forEach(btn => {
      const on = btn.dataset.tab === tab;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', String(on));
    });
    guidePane.classList.toggle('hidden', tab !== 'guide');
    glossaryPane.classList.toggle('hidden', tab !== 'glossary');
    scopePane.classList.toggle('hidden', tab !== 'scope');
    syncNavHighlight(tab);
  }

  function openFoldTab(tab, scroll = true) {
    // 全景截图模式下 .ai-fold 会被隐藏，点导读/词典前自动退出截图模式
    if (state.isCompact) setCompactMode(false);
    guideFold.open = true;
    setFoldTab(tab);
    if (scroll) {
      requestAnimationFrame(() => guideFold.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  // ---------- 筛选与渲染 ----------
  function renderRegionFilters() {
    if (!DATA) return;
    regionFilterBar.innerHTML = DATA.regions.map(r =>
      `<button type="button" data-region="${esc(r.id)}" class="ai-pill ${state.activeRegion === r.id ? 'on' : ''}">${esc(r.label)}</button>`
    ).join('');
  }

  function renderOutputsMatrix() {
    if (!DATA) return;
    outputsGrid.innerHTML = DATA.outputs.map(out => {
      const active = state.activeOutput === out.id;
      return `<button type="button" data-output="${esc(out.id)}" class="ai-out-card ${active ? 'is-active' : ''}" aria-pressed="${active}">
        <span class="ai-out-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${esc(out.iconPath)}"/></svg></span>
        <span class="ai-out-body">
          <span class="ai-out-top"><h3>${esc(out.title)}</h3><span>${esc(out.en)}</span></span>
          <p class="ai-out-desc">${esc(out.desc)}</p>
        </span>
      </button>`;
    }).join('');
    clearOutputFilterBtn.classList.toggle('hidden', !state.activeOutput);
  }

  function renderLayerFilters() {
    if (!DATA) return;
    const pills = [{ id: 'all', label: '全部层级' }, ...DATA.layers.map(l => ({ id: String(l.level), label: l.shortLabel }))];
    layerFilterBar.innerHTML = pills.map(p =>
      `<button type="button" data-level="${esc(p.id)}" class="ai-pill ${state.activeLevel === p.id ? 'on' : ''}">${esc(p.label)}</button>`
    ).join('');
  }

  function updateStatusBanner(visibleCount, directCount, supportCount) {
    const parts = [];
    if (state.activeRegion !== 'all') {
      const reg = DATA.regions.find(r => r.id === state.activeRegion);
      if (reg) parts.push(`地区：${esc(reg.label)}`);
    }
    if (state.activeOutput) {
      const title = outputTitleMap.get(state.activeOutput);
      if (title) parts.push(`产物联动：「${esc(title)}」（直接产出 ${directCount} 项 · 底层支撑 ${supportCount} 项）`);
    }
    if (state.searchQuery.trim()) {
      parts.push(`搜索：「${esc(state.searchQuery.trim())}」（命中 ${visibleCount} 项）`);
    }
    if (state.activeLevel !== 'all') {
      parts.push(`层级：L${esc(state.activeLevel)}`);
    }

    if (parts.length) {
      activeStatusText.innerHTML = `<strong>当前视图</strong> · ${parts.join(' / ')}`;
      activeStatusBanner.classList.remove('hidden');
    } else {
      activeStatusBanner.classList.add('hidden');
    }
  }

  const foldLabel = (n, open) => `<span>${open ? '收起' : `展开 ${n} 项`}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
  // 手机上每层默认收起（样式见 ai.css 的 .is-folded，只在窄屏生效）；有搜索或筛选时全部展开
  const openLevels = new Set();
  const isFiltering = () => !!(state.searchQuery.trim() || state.activeOutput || state.activeRegion !== 'all' || state.activeLevel !== 'all');

  function renderLayers() {
    if (!DATA) return;
    const filtering = isFiltering();
    const q = state.searchQuery.trim().toLowerCase();
    const outId = state.activeOutput;

    let layers = DATA.layers.slice();
    if (state.order === 'bottomUp') layers.reverse();
    if (state.activeLevel !== 'all') layers = layers.filter(l => String(l.level) === state.activeLevel);

    let totalVisible = 0;
    let totalDirect = 0;
    let totalSupport = 0;
    const blocks = [];

    layers.forEach(layer => {
      let layerVisible = 0;

      const catsHtml = layer.categories.map(cat => {
        const matched = cat.items.filter(item => {
          if (state.activeRegion !== 'all' && !item.regions.includes(state.activeRegion)) return false;
          if (q && !item._search.includes(q)) return false;
          return true;
        });
        if (!matched.length) return '';

        const cardsHtml = matched.map(item => {
          layerVisible++;
          totalVisible++;

          let cls = '';
          let roleBadge = '';
          if (outId) {
            const isDirect = (item.primaryOutputs || []).includes(outId);
            const isAny = (item.outputs || []).includes(outId);
            if (isDirect) {
              cls = 'is-highlighted';
              roleBadge = '<span class="ai-role-tag direct">直接产出</span>';
              totalDirect++;
            } else if (isAny) {
              cls = 'is-support';
              roleBadge = '<span class="ai-role-tag support">底层支撑</span>';
              totalSupport++;
            } else {
              cls = 'is-dimmed';
            }
          } else if (q) {
            cls = 'is-highlighted';
          }

          return `<a href="item.html?id=${encodeURIComponent(item.id)}" data-id="${esc(item.id)}" class="ai-card ${cls}">
            <div>
              <div class="ai-card-top">
                <span class="ai-country" title="${esc(item.countryName)}">${highlight(item.countryCode, q)} · ${highlight(item.countryName, q)}</span>
                ${roleBadge}
              </div>
              <div class="ai-card-company">${highlight(item.company, q)}</div>
              <div class="ai-card-product">${highlight(item.product, q)}</div>
              <p class="ai-card-desc">${highlight(item.summary, q)}</p>
            </div>
            <div class="ai-card-foot">
              <span class="ai-card-srcs">${esc(linkSummaryText(item.links))}</span>
              <span class="ai-card-go">详情 ›</span>
            </div>
          </a>`;
        }).join('');

        return `<div class="ai-cat">
          <div class="ai-cat-head">
            <h3>${highlight(cat.name, q)}</h3>
            <span class="ai-cat-n">${matched.length}</span>
            ${cat.plain ? `<span class="ai-cat-plain">· ${esc(cat.plain)}</span>` : ''}
          </div>
          <div class="ai-cards">${cardsHtml}</div>
        </div>`;
      }).filter(Boolean).join('');

      if (!layerVisible) return;
      blocks.push({
        layer,
        html: `<section class="ai-layer${filtering || openLevels.has(layer.level) ? '' : ' is-folded'}" data-level="${layer.level}">
          <div class="ai-layer-head">
            <div class="ai-layer-head-l">
              <div class="ai-layer-title-row">
                <span class="ai-layer-num">${esc(layer.num)} / ${esc(layer.code)}</span>
                <h2>${esc(layer.title)}</h2>
                <span class="ai-en">${esc(layer.enTitle)}</span>
              </div>
              ${layer.plain ? `<p class="ai-layer-plain">${esc(layer.plain)}</p>` : ''}
            </div>
            <div class="ai-layer-output"><b>本层产物</b><i></i><span>${highlight(layer.layerOutput, q)}</span></div>
          </div>
          ${filtering ? '' : `<button type="button" class="ai-layer-toggle" data-fold-level="${layer.level}" aria-expanded="${openLevels.has(layer.level)}" aria-controls="layer-body-${layer.level}">${foldLabel(layerVisible, openLevels.has(layer.level))}</button>`}
          <div class="ai-layer-body" id="layer-body-${layer.level}">${catsHtml}</div>
        </section>`
      });
    });

    updateStatusBanner(totalVisible, totalDirect, totalSupport);

    if (!blocks.length) {
      layersContainer.innerHTML = '';
      emptyState.classList.remove('hidden');
      return;
    }
    emptyState.classList.add('hidden');

    const isBottomUp = state.order === 'bottomUp';
    const arrowPath = isBottomUp ? 'M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3' : 'M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18';

    layersContainer.innerHTML = blocks.map((b, idx) => {
      if (idx === blocks.length - 1) return b.html;
      const curr = b.layer;
      const next = blocks[idx + 1].layer;
      const label = isBottomUp
        ? `${curr.code} 驱动 ${next.code} · ${curr.flowTextUp}`
        : `由 ${next.code} 支撑 ${curr.code} · ${next.flowTextUp}`;
      return `${b.html}<div class="ai-flow" aria-hidden="true">
        <div class="ai-flow-line"></div>
        <div class="ai-flow-pill"><svg viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${arrowPath}"/></svg><span>${esc(label)}</span></div>
        <div class="ai-flow-line"></div>
      </div>`;
    }).join('');
  }

  // ---------- 增强速览弹窗 ----------
  function renderMiniChain(list) {
    if (!list || !list.length) return '<div class="ai-mini-node is-static"><div class="ai-mini-main"><span>暂无记录</span></div></div>';
    return list.slice(0, 3).map(entry => {
      if (entry.id && itemLookup.has(entry.id)) {
        const rec = itemLookup.get(entry.id);
        return `<a class="ai-mini-node" href="item.html?id=${encodeURIComponent(entry.id)}" data-level="${rec.layer.level}">
          <div class="ai-mini-main">
            <span class="ai-mini-name"><b>${esc(rec.layer.code)}</b>${esc(rec.item.company)} · ${esc(rec.item.product)}</span>
            ${entry.note ? `<small class="ai-mini-note">${esc(entry.note)}</small>` : ''}
          </div>
          <i>›</i>
        </a>`;
      }
      return `<div class="ai-mini-node is-static">
        <div class="ai-mini-main">
          <span class="ai-mini-name">${esc(entry.label || '')}</span>
          ${entry.note ? `<small class="ai-mini-note">${esc(entry.note)}</small>` : ''}
        </div>
      </div>`;
    }).join('');
  }

  function openModal(id, triggerEl) {
    const rec = itemLookup.get(id);
    if (!rec) return;
    lastTrigger = triggerEl || null;
    const { layer, categoryName, item } = rec;
    $('modalLayerMeta').textContent = `${layer.code} ${layer.title} · ${categoryName}`;
    $('modalCountryMeta').textContent = `${item.countryCode} · ${item.countryName}`;
    $('modalStageMeta').textContent = item.stage || '';
    $('modalStageMeta').classList.toggle('hidden', !item.stage);
    $('modalCompanyTitle').textContent = item.company;
    $('modalProductName').textContent = item.product;
    $('modalPlain').textContent = item.plain || item.summary;
    $('modalTouchpoint').textContent = item.touchpoint || '具体产出';
    $('modalDeliverable').textContent = item.deliverable || layer.layerOutput;
    $('modalUpstream').innerHTML = renderMiniChain(item.upstream);
    $('modalDownstream').innerHTML = renderMiniChain(item.downstream);
    $('modalLinks').innerHTML = (item.links || []).slice(0, 4).map(lk =>
      `<a class="ai-modal-link" href="${esc(lk.url)}" target="_blank" rel="noopener noreferrer">
        <span class="ai-badge t-${esc(lk.type)}">${esc(TYPE_LABEL[lk.type] || '参考')}</span>
        <span class="t">${esc(lk.title)}</span><em>↗</em>
      </a>`
    ).join('');
    $('modalFullLink').href = `item.html?id=${encodeURIComponent(item.id)}`;

    detailModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    closeModalBtn.focus();
  }

  function closeModal() {
    detailModal.classList.add('hidden');
    document.body.style.overflow = '';
    if (lastTrigger && lastTrigger.focus) lastTrigger.focus();
  }

  function setOrder(order) {
    state.order = order;
    orderTopDownBtn.classList.toggle('on', order === 'topDown');
    orderBottomUpBtn.classList.toggle('on', order === 'bottomUp');
    renderLayers();
  }

  function setCompactMode(enabled) {
    state.isCompact = enabled;
    document.body.classList.toggle('compact-mode', enabled);
    compactNotice.classList.toggle('hidden', !enabled);
    compactToggleBtn.classList.toggle('on', enabled);
    compactToggleBtn.textContent = enabled ? '退出截图模式' : '全景截图模式';
  }

  function resetAllFilters() {
    state.searchQuery = '';
    state.activeRegion = 'all';
    state.activeLevel = 'all';
    state.activeOutput = null;
    searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    renderRegionFilters();
    renderOutputsMatrix();
    renderLayerFilters();
    renderLayers();
  }

  // ---------- 事件绑定 ----------
  document.querySelectorAll('[data-fold-tab]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      openFoldTab(a.dataset.foldTab, true);
    });
  });

  const navHomeLink = document.querySelector('.snav-l [data-nav-home]');
  if (navHomeLink) {
    navHomeLink.addEventListener('click', e => {
      e.preventDefault();
      guideFold.open = false;
      syncNavHighlight('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  guideFold.addEventListener('toggle', () => syncNavHighlight(state.foldTab));

  window.addEventListener('hashchange', () => {
    if (location.hash === '#guide') openFoldTab('guide', true);
    else if (location.hash === '#glossary') openFoldTab('glossary', true);
  });

  const closeFoldBtn = $('closeFoldBtn');
  if (closeFoldBtn) {
    closeFoldBtn.addEventListener('click', () => {
      guideFold.open = false;
      syncNavHighlight('');
      guideFold.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  guideFold.addEventListener('click', e => {
    const tabBtn = e.target.closest('[role="tab"]');
    if (tabBtn) { setFoldTab(tabBtn.dataset.tab); return; }
    const glossBtn = e.target.closest('[data-gloss]');
    if (glossBtn) { state.glossGroup = glossBtn.dataset.gloss; renderGlossaryPane(); return; }
    const jumpBtn = e.target.closest('[data-jump-level]');
    if (jumpBtn) {
      state.activeLevel = jumpBtn.dataset.jumpLevel;
      guideFold.open = false;
      syncNavHighlight('');
      renderLayerFilters();
      renderLayers();
      layersContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  regionFilterBar.addEventListener('click', e => {
    const btn = e.target.closest('[data-region]');
    if (!btn) return;
    state.activeRegion = btn.dataset.region;
    renderRegionFilters();
    renderLayers();
  });

  outputsGrid.addEventListener('click', e => {
    const card = e.target.closest('[data-output]');
    if (!card) return;
    const id = card.dataset.output;
    state.activeOutput = state.activeOutput === id ? null : id;
    renderOutputsMatrix();
    renderLayers();
  });

  layerFilterBar.addEventListener('click', e => {
    const btn = e.target.closest('[data-level]');
    if (!btn) return;
    state.activeLevel = btn.dataset.level;
    renderLayerFilters();
    renderLayers();
  });

  layersContainer.addEventListener('click', e => {
    const btn = e.target.closest('[data-fold-level]');
    if (!btn) return;
    const lv = Number(btn.dataset.foldLevel), sec = btn.closest('.ai-layer');
    const open = sec.classList.toggle('is-folded') === false;
    if (open) openLevels.add(lv); else openLevels.delete(lv);
    btn.setAttribute('aria-expanded', String(open));
    btn.innerHTML = foldLabel(sec.querySelectorAll('.ai-card').length, open);
  });

  // 卡片点击：普通左键开增强速览弹窗；按住 Ctrl/Meta/Shift 或中键走原生链接直达 item.html
  layersContainer.addEventListener('click', e => {
    const card = e.target.closest('a.ai-card[data-id]');
    if (!card) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openModal(card.dataset.id, card);
  });

  searchInput.addEventListener('input', e => {
    state.searchQuery = e.target.value;
    clearSearchBtn.classList.toggle('hidden', !state.searchQuery.trim());
    renderLayers();
  });

  clearSearchBtn.addEventListener('click', () => {
    state.searchQuery = '';
    searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    searchInput.focus();
    renderLayers();
  });

  toggleOutputsBtn.addEventListener('click', () => {
    state.outputsExpanded = !state.outputsExpanded;
    outputsGrid.classList.toggle('hidden', !state.outputsExpanded);
    toggleOutputsLabel.textContent = state.outputsExpanded ? '收起矩阵' : '展开矩阵';
    toggleOutputsBtn.setAttribute('aria-expanded', String(state.outputsExpanded));
  });

  clearOutputFilterBtn.addEventListener('click', () => {
    state.activeOutput = null;
    renderOutputsMatrix();
    renderLayers();
  });

  clearAllFiltersBtn.addEventListener('click', resetAllFilters);
  emptyResetBtn.addEventListener('click', resetAllFilters);
  orderTopDownBtn.addEventListener('click', () => setOrder('topDown'));
  orderBottomUpBtn.addEventListener('click', () => setOrder('bottomUp'));
  compactToggleBtn.addEventListener('click', () => setCompactMode(!state.isCompact));
  exitCompactBtn.addEventListener('click', () => setCompactMode(false));
  closeModalBtn.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', closeModal);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !detailModal.classList.contains('hidden')) closeModal();
  });

  function boot() {
    loadLandscapeData()
      .then(data => {
        DATA = data;
        initData();
        renderGuideContent();
        applyUrlParams();
        renderRegionFilters();
        renderOutputsMatrix();
        renderLayerFilters();
        renderLayers();
      })
      .catch(() => {
        const errHtml = '<div class="empty"><b>图谱数据加载失败</b><p>当前网络访问数据源超时，请点击重试。</p><button type="button" class="btn-primary" data-retry-data>重新加载</button></div>';
        layersContainer.innerHTML = errHtml;
        guidePane.innerHTML = '<p class="ai-fold-intro">导读数据加载失败，请点击下方「重新加载」。</p>';
        glossaryPane.innerHTML = '<p class="ai-fold-intro">术语词典加载失败，请点击下方「重新加载」。</p>';
      });
  }

  layersContainer.addEventListener('click', e => {
    if (e.target.closest('[data-retry-data]')) {
      layersContainer.innerHTML = '<div class="empty"><b>正在重新加载 AI 行业全景数据…</b></div>';
      boot();
    }
  });

  if (location.hash === '#guide') openFoldTab('guide', false);
  else if (location.hash === '#glossary') openFoldTab('glossary', false);
  boot();
})();
