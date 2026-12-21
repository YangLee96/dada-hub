// ===== AI 行业全球全景专题 · 交互与渲染 =====
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function highlight(text, query) {
    const safe = esc(text);
    if (!query) return safe;
    const re = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    return safe.replace(re, '<mark class="ai-hl">$1</mark>');
  }

  const state = {
    searchQuery: '',
    activeRegion: 'all',
    activeLevel: 'all',
    activeOutput: null,
    order: 'topDown',
    isCompact: false,
    outputsExpanded: true
  };

  let DATA = null;
  const outputTitleMap = new Map();
  const itemLookup = new Map();
  let lastTrigger = null;

  const $ = id => document.getElementById(id);
  const statsBar = $('statsBar');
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

  // 解析 URL 初始筛选参数（如 ?level=3&region=cn&output=code&q=ASML）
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
  }

  function initData() {
    let totalCategories = 0;
    let totalItems = 0;
    const countries = new Set();

    DATA.outputs.forEach(o => outputTitleMap.set(o.id, o.title));
    DATA.layers.forEach(layer => {
      totalCategories += layer.categories.length;
      layer.categories.forEach((cat, cIdx) => {
        cat.items.forEach((item, iIdx) => {
          const uid = `L${layer.level}-C${cIdx}-I${iIdx}`;
          const outNames = (item.outputs || []).map(id => outputTitleMap.get(id) || '').join(' ');
          item._uid = uid;
          item._search = `${layer.code} ${layer.title} ${layer.layerOutput} ${cat.name} ${item.company} ${item.product} ${item.countryCode} ${item.countryName} ${item.summary} ${item.deliverable} ${outNames}`.toLowerCase();
          itemLookup.set(uid, { layer, categoryName: cat.name, item });
          item.countryCode.split('/').forEach(c => countries.add(c.trim()));
          totalItems++;
        });
      });
    });

    statsBar.textContent = `${DATA.layers.length} 大垂直层级 · ${DATA.outputs.length} 类核心产物 · ${totalCategories} 个细分赛道 · ${totalItems} 项全球代表产品 · 覆盖 ${countries.size} 个国家与地区`;
  }

  function renderRegionFilters() {
    regionFilterBar.innerHTML = DATA.regions.map(r =>
      `<button type="button" data-region="${esc(r.id)}" class="ai-pill ${state.activeRegion === r.id ? 'on' : ''}">${esc(r.label)}</button>`
    ).join('');
  }

  function renderOutputsMatrix() {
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
    const pills = [{ id: 'all', label: '全部层级' }, ...DATA.layers.map(l => ({ id: String(l.level), label: l.shortLabel }))];
    layerFilterBar.innerHTML = pills.map(p =>
      `<button type="button" data-level="${esc(p.id)}" class="ai-pill ${state.activeLevel === p.id ? 'on' : ''}">${esc(p.label)}</button>`
    ).join('');
  }

  function updateStatusBanner(visibleCount, highlightedCount) {
    const parts = [];
    if (state.activeRegion !== 'all') {
      const reg = DATA.regions.find(r => r.id === state.activeRegion);
      if (reg) parts.push(`地区：${esc(reg.label)}`);
    }
    if (state.activeOutput) {
      const title = outputTitleMap.get(state.activeOutput);
      if (title) parts.push(`产物联动：「${esc(title)}」（高亮 ${highlightedCount} 项）`);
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

  function renderLayers() {
    const q = state.searchQuery.trim().toLowerCase();
    const hasHighlight = q !== '' || state.activeOutput !== null;

    let layers = DATA.layers.slice();
    if (state.order === 'bottomUp') layers.reverse();
    if (state.activeLevel !== 'all') layers = layers.filter(l => String(l.level) === state.activeLevel);

    let totalVisible = 0;
    let totalHighlighted = 0;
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
          const matchesOutput = !state.activeOutput || (item.outputs && item.outputs.includes(state.activeOutput));
          let cls = '';
          if (hasHighlight) {
            if (matchesOutput) { cls = 'is-highlighted'; totalHighlighted++; }
            else cls = 'is-dimmed';
          }
          return `<button type="button" data-uid="${esc(item._uid)}" class="ai-card ${cls}">
            <div>
              <div class="ai-card-top">
                <span class="ai-country" title="${esc(item.countryName)}">${highlight(item.countryCode, q)} · ${highlight(item.countryName, q)}</span>
                <svg class="ai-card-arrow" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5"/></svg>
              </div>
              <div class="ai-card-company">${highlight(item.company, q)}</div>
              <div class="ai-card-product">${highlight(item.product, q)}</div>
            </div>
            <p class="ai-card-desc">${highlight(item.summary, q)}</p>
          </button>`;
        }).join('');

        return `<div class="ai-cat">
          <div class="ai-cat-head"><h3>${highlight(cat.name, q)}</h3><span>${matched.length}</span></div>
          <div class="ai-cards">${cardsHtml}</div>
        </div>`;
      }).filter(Boolean).join('');

      if (!layerVisible) return;
      blocks.push({
        layer,
        html: `<section class="ai-layer" data-level="${layer.level}">
          <div class="ai-layer-head">
            <div class="ai-layer-title-row">
              <span class="ai-layer-num">${esc(layer.num)} / ${esc(layer.code)}</span>
              <h2>${esc(layer.title)}</h2>
              <span class="ai-en">${esc(layer.enTitle)}</span>
            </div>
            <div class="ai-layer-output"><b>本层产物</b><i></i><span>${highlight(layer.layerOutput, q)}</span></div>
          </div>
          <div>${catsHtml}</div>
        </section>`
      });
    });

    updateStatusBanner(totalVisible, totalHighlighted);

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
        ? `${curr.code} → ${next.code} · ${curr.flowTextUp}`
        : `${next.code} → ${curr.code} · ${next.flowTextUp}`;
      return `${b.html}<div class="ai-flow" aria-hidden="true">
        <div class="ai-flow-line"></div>
        <div class="ai-flow-pill"><svg viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="${arrowPath}"/></svg><span>${esc(label)}</span></div>
        <div class="ai-flow-line"></div>
      </div>`;
    }).join('');
  }

  function openModal(uid, triggerEl) {
    const rec = itemLookup.get(uid);
    if (!rec) return;
    lastTrigger = triggerEl || null;
    const { layer, categoryName, item } = rec;
    $('modalLayerMeta').textContent = `${layer.code} ${layer.title} · ${categoryName}`;
    $('modalCountryMeta').textContent = `${item.countryCode} · ${item.countryName}`;
    $('modalCompanyTitle').textContent = item.company;
    $('modalProductName').textContent = item.product;
    $('modalDescription').textContent = item.summary;
    $('modalDeliverable').textContent = item.deliverable || layer.layerOutput;
    $('modalUpstream').textContent = item.upstream || layer.upstreamDefault;
    $('modalDownstream').textContent = item.downstream || layer.downstreamDefault;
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

  // 统一事件委托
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
    const card = e.target.closest('.ai-card[data-uid]');
    if (card) openModal(card.dataset.uid, card);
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

  fetch('data/landscape.json')
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(data => {
      DATA = data;
      initData();
      applyUrlParams();
      renderRegionFilters();
      renderOutputsMatrix();
      renderLayerFilters();
      renderLayers();
    })
    .catch(() => {
      layersContainer.innerHTML = '<div class="empty"><b>图谱数据加载失败</b>请刷新页面重试。</div>';
    });
})();
