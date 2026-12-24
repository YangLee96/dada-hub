// ===== AI 行业全景大树 · 交互枝干图、上下游连线、三分钟看懂与术语词典 =====
(function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);

  const TYPE_LABEL = { official: '官网', paper: '论文', repo: '开源', docs: '文档' };
  const TABS = new Set(['tree', 'guide', 'glossary']);
  const GLOSS_GROUPS = [
    { id: 'all', label: '全部术语' },
    { id: 'hardware', label: '算力硬件' },
    { id: 'cloud', label: '智算与推理' },
    { id: 'model', label: '模型与架构' },
    { id: 'app', label: '开发应用与具身' }
  ];

  // 大树每层极简主干标签（一眼可读，拒绝冗长标题）
  const LAYER_SHORT = {
    6: { tag: '树冠', title: '物理与科学' },
    5: { tag: '应用', title: '智能应用' },
    4: { tag: '中台', title: '框架与生态' },
    3: { tag: '大脑', title: '基础大模型' },
    2: { tag: '算力', title: '智算云推理' },
    1: { tag: '树根', title: '芯片与光刻' }
  };

  // 大树领域分枝精简名（控制在 4-8 字，树枝利落）
  const CAT_SHORT = {
    '具身智能与人形机器人': '人形机器人',
    '自动驾驶与出行': '自动驾驶',
    'AI4S 科学研究与生命科学': 'AI4S 科研制药',
    '文本、搜索与翻译应用': '对话与搜索',
    '图像、视频与数字人创作': '图像与视频',
    '语音与音乐创作': '语音与音乐',
    'AI 编程与软件工程': 'AI 编程开发',
    '开源模型社区与数据': '开源社区与数据',
    'Agent 框架与工作流编排': 'Agent 编排',
    '向量数据库与检索': '向量检索库',
    '通用大语言模型（美 / 中）': '美中通用大模型',
    '全球主力大模型（欧 / 加 / 日 / 韩 / 中东）': '全球主力大模型',
    '多模态与世界模型基座': '多模态与世界模型',
    'AI 专属算力云（Neocloud）': 'AI 专属算力云',
    '超大规模公有云': '超大规模公有云',
    '推理加速与模型托管': '推理加速托管',
    '光刻与晶圆制造': '光刻与晶圆制造',
    'AI 算力芯片与架构': 'AI 算力芯片',
    '存力与高速互联': 'HBM 与高速互联'
  };

  // 叶片极简副标：全部严格对应 landscape.json 真实 item.id（0 死键、0 叠字、同公司必区分）
  const LEAF_SUB = {
    'tesla-optimus': 'Optimus',
    'tesla-fsd': 'FSD',
    'unitree-g1-h1': 'G1/H1',
    'agibot': '远征',
    '1x-neo': 'NEO',
    'neura-4ne1': '4NE-1',
    'mobileye': 'EyeQ',
    'huawei-ads': 'ADS',
    'isomorphic-alphafold': 'AlphaFold',
    'pfn-matlantis': 'Matlantis',
    'openai-chatgpt': 'ChatGPT',
    'moonshot-kimi': 'Kimi',
    'bytedance-dreamina': '即梦',
    'github-copilot': 'Copilot',
    'bytedance-trae': 'Trae',
    'bytedance-coze': '扣子',
    'zilliz-milvus': 'Milvus',
    'openai-gpt': 'GPT / o3',
    'anthropic-claude': 'Claude',
    'google-gemini': 'Gemini',
    'deepseek': 'R1 / V3',
    'alibaba-qwen': 'Qwen',
    'bytedance-doubao': '豆包',
    'bfl-flux': 'FLUX',
    'stability-sd': 'SD',
    'openai-sora': 'Sora',
    'google-veo': 'Veo',
    'kuaishou-kling': '可灵',
    'minimax-hailuo': '海螺',
    'aws-bedrock': 'Bedrock',
    'azure-ai': 'Azure AI',
    'gcp-vertex': 'Vertex AI',
    'aliyun-pai': 'PAI',
    'volcengine-ark': '方舟',
    'asml-euv': 'EUV',
    'tsmc-cowos': 'CoWoS',
    'nvidia-gpu': 'Blackwell',
    'amd-instinct': 'MI350',
    'google-tpu': 'TPU',
    'huawei-ascend': 'Ascend',
    'groq-lpu': 'LPU',
    'cerebras-wse': 'WSE',
    'sk-hynix-hbm': 'HBM',
    'samsung-hbm': 'HBM',
    'broadcom-asic': 'ASIC'
  };

  // 简化过长的中英双语公司名，让叶片清爽
  const COMP_SHORT = {
    '宇树科技 Unitree': '宇树科技',
    '智元机器人 AgiBot': '智元机器人',
    '1X Technologies': '1X',
    'Neura Robotics': 'Neura',
    '萝卜快跑 Apollo Go': '萝卜快跑',
    '深势科技 DP Technology': '深势科技',
    'Preferred Networks': 'PFN',
    'ModelScope 魔搭': '魔搭',
    '深度求索 DeepSeek': 'DeepSeek',
    'Google DeepMind': 'DeepMind',
    'TII 技术创新研究院': 'TII',
    'Black Forest Labs': 'Black Forest',
    'SiliconFlow 硅基流动': '硅基流动',
    'Microsoft Azure': 'Microsoft',
    'TSMC 台积电': '台积电',
    'SK Hynix SK海力士': 'SK海力士',
    'Samsung 三星': '三星',
    'Broadcom 博通': '博通'
  };

  // 严格对应 landscape.json 的 6 个真实 output id
  const OUTPUT_SHORT = {
    text: '文本对话',
    visual: '视觉空间',
    audio: '语音音乐',
    code: '代码开发',
    agent: 'Agent·工作流',
    physical: '机器人·科研'
  };

  const LAYER_COLOR = {
    6: '#ff375f',
    5: '#bf5af2',
    4: '#2997ff',
    3: '#64d2ff',
    2: '#30d158',
    1: '#ff9f0a'
  };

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

  const state = {
    tab: 'tree',       // 'tree' | 'guide' | 'glossary'
    mode: 'tree',      // 'tree' | 'list'
    order: 'topDown',  // 'topDown' (L6->L1) | 'bottomUp' (L1->L6)
    heat: false,       // 行情热力着色开关
    searchQuery: '',
    activeRegion: 'all',
    activeLevel: 'all',
    activeCat: null,
    activeOutput: null,
    glossGroup: 'all',
    guideRendered: false,
    glossRendered: false
  };

  let DATA = null;
  let QUOTES = null;
  let openModalId = null;
  const ST = window.AI_STOCKS;
  const outputTitleMap = new Map();
  const itemLookup = new Map();
  let lastTrigger = null;
  let hoveredId = null;

  const statsBar = $('statsBar');
  const searchInput = $('searchInput');
  const clearSearchBtn = $('clearSearchBtn');
  const orderTopDownBtn = $('orderTopDownBtn');
  const orderBottomUpBtn = $('orderBottomUpBtn');
  const marketHeatBtn = $('marketHeatBtn');
  const refreshQuotesBtn = $('refreshQuotesBtn');
  const modeTreeBtn = $('modeTreeBtn');
  const modeListBtn = $('modeListBtn');
  const outputFilterBar = $('outputFilterBar');
  const regionFilterBar = $('regionFilterBar');
  const activeStatusBanner = $('activeStatusBanner');
  const activeStatusText = $('activeStatusText');
  const clearAllFiltersBtn = $('clearAllFiltersBtn');
  const emptyState = $('emptyState');
  const emptyResetBtn = $('emptyResetBtn');
  const treeStage = $('treeStage');
  const treeSvg = $('treeSvg');
  const treeChainSvg = $('treeChainSvg');
  const treeRoot = $('treeRoot');
  const layersContainer = $('layersContainer');
  const hoverBar = $('hoverBar');
  const guidePane = $('guidePane');
  const scopePane = $('scopePane');
  const glossaryPane = $('glossaryPane');
  const detailModal = $('detailModal');
  const modalBackdrop = $('modalBackdrop');
  const closeModalBtn = $('closeModalBtn');
  const panels = document.querySelectorAll('[data-panel]');
  const navTabs = document.querySelectorAll('.snav-l [data-tab]');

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

  // ---------- 多源竞速 + 本地缓存加载 ----------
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

  // ---------- 顶栏三视图切换（产业大树 / 三分钟看懂 / 术语词典） ----------
  function switchTab(next, syncHash = true) {
    const tab = TABS.has(next) ? next : 'tree';
    state.tab = tab;
    panels.forEach(p => { p.hidden = p.dataset.panel !== tab; });
    navTabs.forEach(a => {
      const on = a.dataset.tab === tab;
      a.classList.toggle('on', on);
      a.setAttribute('aria-selected', String(on));
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    if (syncHash) {
      const targetHash = tab === 'tree' ? '' : '#' + tab;
      if (location.hash !== targetHash) {
        history.replaceState(null, '', targetHash || location.pathname + location.search);
      }
    }

    if (DATA) {
      if (tab === 'guide' && !state.guideRendered) renderGuideView();
      if (tab === 'glossary' && !state.glossRendered) renderGlossaryView();
      if (tab === 'tree' && state.mode === 'tree') requestAnimationFrame(drawTreeBranches);
    }
    window.scrollTo(0, 0);
  }

  function tabFromHash() {
    const h = location.hash.replace(/^#/, '');
    return TABS.has(h) ? h : 'tree';
  }

  // ---------- 数据初始化 ----------
  function initData() {
    let totalCats = 0;
    let totalItems = 0;
    const countries = new Set();

    DATA.outputs.forEach(o => outputTitleMap.set(o.id, o.title));
    DATA.layers.forEach(layer => {
      totalCats += layer.categories.length;
      layer.categories.forEach(cat => {
        cat.items.forEach(item => {
          const outNames = (item.outputs || []).map(id => outputTitleMap.get(id) || '').join(' ');
          item._search = `${layer.code} ${layer.title} ${cat.name} ${CAT_SHORT[cat.name] || ''} ${item.company} ${COMP_SHORT[item.company] || ''} ${LEAF_SUB[item.id] || ''} ${item.product} ${item.countryCode} ${item.countryName} ${item.summary} ${item.plain || ''} ${outNames}`.toLowerCase();
          itemLookup.set(item.id, {
            layer,
            categoryName: cat.name,
            item,
            upIds: new Set(),
            downIds: new Set(),
            directUpIds: new Set(),
            directDownIds: new Set(),
            upEntries: [],
            downEntries: []
          });
          item.countryCode.split('/').forEach(c => countries.add(c.trim()));
          totalItems++;
        });
      });
    });

    // 双向对称建图索引：先录入显式上下游，再全图补齐对称反链（保证 A 上游含 B ⇔ B 下游含 A）
    itemLookup.forEach(rec => {
      (rec.item.upstream || []).forEach(u => {
        rec.upEntries.push(u);
        if (u.id && itemLookup.has(u.id)) {
          rec.upIds.add(u.id);
          rec.directUpIds.add(u.id);
        }
      });
      (rec.item.downstream || []).forEach(dn => {
        rec.downEntries.push(dn);
        if (dn.id && itemLookup.has(dn.id)) {
          rec.downIds.add(dn.id);
          rec.directDownIds.add(dn.id);
        }
      });
    });
    itemLookup.forEach((rec, id) => {
      rec.directUpIds.forEach(upId => {
        const upRec = itemLookup.get(upId);
        if (upRec && !upRec.downIds.has(id) && !upRec.upIds.has(id)) {
          upRec.downIds.add(id);
          const orig = (rec.item.upstream || []).find(x => x.id === upId);
          upRec.downEntries.push({ id, note: orig ? orig.note : '' });
        }
      });
      rec.directDownIds.forEach(dnId => {
        const dnRec = itemLookup.get(dnId);
        if (dnRec && !dnRec.upIds.has(id) && !dnRec.downIds.has(id)) {
          dnRec.upIds.add(id);
          const orig = (rec.item.downstream || []).find(x => x.id === dnId);
          dnRec.upEntries.push({ id, note: orig ? orig.note : '' });
        }
      });
    });

    statsBar.textContent = `${DATA.layers.length} 层 · ${totalCats} 领域 · ${totalItems} 家代表公司 · ${countries.size} 国`;
  }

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

  // ---------- 顶部筛选条渲染 ----------
  function renderFilters() {
    if (!DATA) return;
    outputFilterBar.innerHTML = DATA.outputs.map(o => {
      const on = state.activeOutput === o.id;
      return `<button type="button" data-output="${esc(o.id)}" class="ai-pill ${on ? 'on' : ''}" aria-pressed="${on}">${esc(OUTPUT_SHORT[o.id] || o.title)}</button>`;
    }).join('');

    regionFilterBar.innerHTML = DATA.regions.map(r => {
      const on = state.activeRegion === r.id;
      const lbl = r.id === 'all' ? '全球' : r.label.replace(/（.*）/, '');
      return `<button type="button" data-region="${esc(r.id)}" class="ai-pill ${on ? 'on' : ''}" aria-pressed="${on}">${esc(lbl)}</button>`;
    }).join('');
  }

  function updateStatusBanner(visibleCount, directCount, supportCount) {
    const parts = [];
    if (state.activeLevel !== 'all') parts.push(`聚焦 L${esc(state.activeLevel)}`);
    if (state.activeCat) parts.push(`领域：${esc(CAT_SHORT[state.activeCat] || state.activeCat)}`);
    if (state.activeRegion !== 'all') {
      const reg = DATA.regions.find(r => r.id === state.activeRegion);
      if (reg) parts.push(`地区：${esc(reg.label)}`);
    }
    if (state.activeOutput) {
      const title = outputTitleMap.get(state.activeOutput);
      if (title) parts.push(`产物「${esc(title)}」：直接产出 ${directCount} · 底层支撑 ${supportCount}`);
    }
    if (state.searchQuery.trim()) {
      parts.push(`搜索「${esc(state.searchQuery.trim())}」命中 ${visibleCount} 家`);
    }

    if (parts.length) {
      activeStatusText.innerHTML = parts.join(' · ');
      activeStatusBanner.classList.remove('hidden');
    } else {
      activeStatusBanner.classList.add('hidden');
    }
  }

  // ---------- 核心过滤逻辑（大树与详单共用） ----------
  function filterDataset() {
    const q = state.searchQuery.trim().toLowerCase();
    const outId = state.activeOutput;
    let layers = DATA.layers.slice();
    if (state.order === 'bottomUp') layers.reverse();
    if (state.activeLevel !== 'all') layers = layers.filter(l => String(l.level) === state.activeLevel);

    let totalVisible = 0;
    let totalDirect = 0;
    let totalSupport = 0;
    const filteredLayers = [];

    layers.forEach(layer => {
      const cats = [];
      layer.categories.forEach(cat => {
        if (state.activeCat && cat.name !== state.activeCat) return;
        const items = cat.items.filter(item => {
          if (state.activeRegion !== 'all' && !item.regions.includes(state.activeRegion)) return false;
          if (q && !item._search.includes(q)) return false;
          return true;
        }).map(item => {
          totalVisible++;
          let role = 'normal';
          if (outId) {
            if ((item.primaryOutputs || []).includes(outId)) { role = 'direct'; totalDirect++; }
            else if ((item.outputs || []).includes(outId)) { role = 'support'; totalSupport++; }
            else role = 'dim';
          } else if (q) {
            role = 'direct';
          }
          return { item, role };
        });
        if (items.length) cats.push({ cat, items });
      });
      if (cats.length) filteredLayers.push({ layer, cats });
    });

    return { filteredLayers, totalVisible, totalDirect, totalSupport, q };
  }

  // ---------- 视图 A：AI 产业交互大树 ----------
  function renderMainView() {
    if (!DATA) return;
    const { filteredLayers, totalVisible, totalDirect, totalSupport, q } = filterDataset();
    updateStatusBanner(totalVisible, totalDirect, totalSupport);

    const isEmpty = !filteredLayers.length;
    emptyState.classList.toggle('hidden', !isEmpty);

    if (isEmpty) {
      treeStage.classList.add('hidden');
      layersContainer.classList.add('hidden');
      return;
    }

    if (state.mode === 'tree') {
      treeStage.classList.remove('hidden');
      layersContainer.classList.add('hidden');
      renderTreeDOM(filteredLayers, q);
      requestAnimationFrame(drawTreeBranches);
    } else {
      treeStage.classList.add('hidden');
      layersContainer.classList.remove('hidden');
      renderListDOM(filteredLayers, q);
    }
  }

  function renderTreeDOM(filteredLayers, q) {
    treeRoot.innerHTML = filteredLayers.map(({ layer, cats }) => {
      const meta = LAYER_SHORT[layer.level] || { tag: layer.code, title: layer.title };
      const count = cats.reduce((s, c) => s + c.items.length, 0);
      const isFocused = state.activeLevel === String(layer.level);

      const branchesHtml = cats.map(({ cat, items }) => {
        const shortCat = CAT_SHORT[cat.name] || cat.name;
        const catOn = state.activeCat === cat.name;

        const leavesHtml = items.map(({ item, role }) => {
          const comp = COMP_SHORT[item.company] || item.company;
          const sub = LEAF_SUB[item.id] || '';
          const roleCls = role === 'direct' ? 'is-direct' : (role === 'support' ? 'is-support' : (role === 'dim' ? 'is-dim' : ''));
          const stInfo = ST && ST.STOCK_MAP[item.id];
          const qObj = stInfo && QUOTES && QUOTES[stInfo.sym];
          let stockBadge = '';
          let heatCls = 'is-unlisted';
          if (qObj) {
            const dir = ST.dirOf(qObj.pct);
            const strong = Math.abs(qObj.pct) >= 2.0 ? '-strong' : '';
            heatCls = `is-mkt-${dir}${strong}`;
            stockBadge = `<span class="ai-leaf-chg is-${dir}" title="${esc(stInfo.sym)} ${esc(ST.formatPrice(qObj))}">${esc(ST.formatPct(qObj.pct))}</span>`;
          }
          return `<a class="ai-leaf ${roleCls} ${heatCls}" href="item.html?id=${encodeURIComponent(item.id)}" data-id="${esc(item.id)}" data-level="${layer.level}">
            <span class="ai-leaf-cc">${esc(item.countryCode.split('/')[0])}</span>
            <b class="ai-leaf-name">${highlight(comp, q)}</b>
            ${sub ? `<span class="ai-leaf-sub">${highlight(sub, q)}</span>` : ''}
            ${stockBadge}
          </a>`;
        }).join('');

        return `<div class="ai-branch" data-cat="${esc(cat.name)}">
          <button type="button" class="ai-cat-node ${catOn ? 'is-on' : ''}" data-pick-cat="${esc(cat.name)}" title="${esc(cat.name)}：${esc(cat.plain || '')}">
            <i class="ai-node-dot"></i>
            <span>${highlight(shortCat, q)}</span>
            <em>${items.length}</em>
          </button>
          <div class="ai-leaves">${leavesHtml}</div>
        </div>`;
      }).join('');

      return `<div class="ai-tier" data-level="${layer.level}">
        <div class="ai-trunk-col">
          <button type="button" class="ai-tier-node ${isFocused ? 'is-on' : ''}" data-pick-level="${layer.level}" title="点击仅看 ${esc(layer.code)} ${esc(layer.title)}">
            <span class="ai-tier-top"><b>${esc(layer.code)}</b><small>${esc(meta.tag)}</small></span>
            <strong>${esc(meta.title)}</strong>
            <span class="ai-tier-cnt">${cats.length} 领域 · ${count} 家</span>
          </button>
        </div>
        <div class="ai-branches">${branchesHtml}</div>
      </div>`;
    }).join('');
  }

  // 动态测量真实 DOM 坐标并绘制 SVG 三次贝塞尔树枝（主干竖线 + 层→领域弧线 + 领域→叶片短枝）
  function drawTreeBranches() {
    if (state.tab !== 'tree' || state.mode !== 'tree' || treeStage.classList.contains('hidden')) return;
    const isMob = window.innerWidth <= 820;
    const stageRect = treeStage.getBoundingClientRect();
    const W = Math.round(stageRect.width);
    const H = Math.round(stageRect.height);
    if (!W || !H) return;

    treeSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    treeChainSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    if (isMob) {
      treeSvg.innerHTML = '';
      treeChainSvg.innerHTML = '';
      return;
    }

    const tiers = [...treeRoot.querySelectorAll('.ai-tier')];
    const paths = [];
    const tierCenters = [];

    tiers.forEach(tier => {
      const lv = Number(tier.dataset.level);
      const color = LAYER_COLOR[lv] || '#64d2ff';
      const tierBtn = tier.querySelector('.ai-tier-node');
      if (!tierBtn) return;
      const tr = tierBtn.getBoundingClientRect();
      const tx = tr.right - stageRect.left;
      const tLeft = tr.left - stageRect.left;
      const ty = tr.top + tr.height / 2 - stageRect.top;
      // 独立外置竖直主干脊椎（位于层级卡左侧 14px，绝不被卡片遮挡）
      const spineX = Math.max(8, tLeft - 14);
      tierCenters.push({ x: spineX, y: ty, tLeft, color });
      // 主干树节圆点 + 水平枝干连入层级卡左缘
      paths.push(`<line x1="${spineX.toFixed(1)}" y1="${ty.toFixed(1)}" x2="${tLeft.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="${color}" stroke-opacity="0.72" stroke-width="2"/>`);
      paths.push(`<circle cx="${spineX.toFixed(1)}" cy="${ty.toFixed(1)}" r="4.2" fill="#0d0d10" stroke="${color}" stroke-width="2.2"/>`);

      tier.querySelectorAll('.ai-branch').forEach(br => {
        const catBtn = br.querySelector('.ai-cat-node');
        const leavesEl = br.querySelector('.ai-leaves');
        if (!catBtn || !leavesEl) return;
        const cr = catBtn.getBoundingClientRect();
        const cx = cr.left - stageRect.left;
        const cy = cr.top + cr.height / 2 - stageRect.top;
        const midX = tx + (cx - tx) * 0.52;
        // 优雅三次贝塞尔枝干：层级主节点 → 领域分枝节点
        paths.push(`<path d="M ${tx.toFixed(1)} ${ty.toFixed(1)} C ${midX.toFixed(1)} ${ty.toFixed(1)}, ${midX.toFixed(1)} ${cy.toFixed(1)}, ${cx.toFixed(1)} ${cy.toFixed(1)}" stroke="${color}" stroke-opacity="0.48" stroke-width="1.8" fill="none"/>`);
        // 节点末端发光圆点
        paths.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.6" fill="${color}" fill-opacity="0.85"/>`);
        // 短横枝：领域分枝节点 → 叶片集群左缘
        const lx = leavesEl.getBoundingClientRect().left - stageRect.left;
        const crRight = cr.right - stageRect.left;
        if (lx > crRight + 2) {
          paths.push(`<path d="M ${crRight.toFixed(1)} ${cy.toFixed(1)} L ${lx.toFixed(1)} ${cy.toFixed(1)}" stroke="${color}" stroke-opacity="0.34" stroke-width="1.4" fill="none"/>`);
        }
      });
    });

    // 纵向树干脊椎线（串联 L6 ↔ L1，明确可见的发光彩色主干）
    if (tierCenters.length >= 2) {
      const first = tierCenters[0];
      const last = tierCenters[tierCenters.length - 1];
      const gradId = 'aiTrunkGrad';
      const stops = tierCenters.map((pt, i) => {
        const pct = Math.round((i / (tierCenters.length - 1)) * 100);
        return `<stop offset="${pct}%" stop-color="${pt.color}"/>`;
      }).join('');
      paths.unshift(
        `<defs><linearGradient id="${gradId}" gradientUnits="userSpaceOnUse" x1="${first.x.toFixed(1)}" y1="${first.y.toFixed(1)}" x2="${last.x.toFixed(1)}" y2="${last.y.toFixed(1)}">${stops}</linearGradient></defs>`,
        `<rect x="${(first.x - 1.6).toFixed(1)}" y="${first.y.toFixed(1)}" width="3.2" height="${Math.max(1, last.y - first.y).toFixed(1)}" rx="1.6" fill="url(#${gradId})" fill-opacity="0.88"/>`
      );
    }

    treeSvg.innerHTML = paths.join('');
    if (hoveredId) drawChainOverlay(hoveredId);
  }

  // 悬停某公司叶片时：在树上叠加发光跨层上下游传导曲线 + 底部一行定位提示
  function drawChainOverlay(id) {
    hoveredId = id;
    treeChainSvg.innerHTML = '';
    treeRoot.querySelectorAll('.ai-leaf').forEach(el => {
      el.classList.remove('is-hover-self', 'is-hover-up', 'is-hover-down', 'is-hover-fade');
    });

    if (!id || !itemLookup.has(id)) {
      hoverBar.classList.add('hidden');
      return;
    }

    const rec = itemLookup.get(id);
    const { layer, categoryName, item, upIds, downIds, directUpIds, directDownIds } = rec;

    const selfEl = treeRoot.querySelector(`.ai-leaf[data-id="${id}"]`);
    if (!selfEl) return;

    const connectedUp = [];
    const connectedDown = [];
    treeRoot.querySelectorAll('.ai-leaf').forEach(el => {
      const eid = el.dataset.id;
      if (eid === id) {
        el.classList.add('is-hover-self');
      } else if (upIds.has(eid)) {
        el.classList.add('is-hover-up');
        connectedUp.push({ el, type: 'up', priority: directUpIds.has(eid) ? 0 : 1 });
      } else if (downIds.has(eid)) {
        el.classList.add('is-hover-down');
        connectedDown.push({ el, type: 'down', priority: directDownIds.has(eid) ? 0 : 1 });
      } else {
        el.classList.add('is-hover-fade');
      }
    });

    // 全部关联叶片均高亮；若超级底座节点（如 NVIDIA）单侧连线过多，曲线优先画核心显式边（每侧最多 8 条）避免乱麻
    connectedUp.sort((a, b) => a.priority - b.priority);
    connectedDown.sort((a, b) => a.priority - b.priority);
    const connected = connectedUp.slice(0, 8).concat(connectedDown.slice(0, 8));

    // 绘制跨层上下游发光曲线（位于叶片底层 z-index:1，端点锚定胶囊边缘并沿左侧安全弧道走线，零遮字）
    if (window.innerWidth > 820 && connected.length) {
      const sr = treeStage.getBoundingClientRect();
      const a = selfEl.getBoundingClientRect();
      const aLeft = a.left - sr.left;
      const aRight = a.right - sr.left;
      const aMidX = (aLeft + aRight) / 2;
      const aTop = a.top - sr.top;
      const aBot = a.bottom - sr.top;
      const aMidY = (aTop + aBot) / 2;

      const lines = connected.map(({ el, type }, idx) => {
        const b = el.getBoundingClientRect();
        const bLeft = b.left - sr.left;
        const bRight = b.right - sr.left;
        const bMidX = (bLeft + bRight) / 2;
        const bTop = b.top - sr.top;
        const bBot = b.bottom - sr.top;
        const bMidY = (bTop + bBot) / 2;

        // 锚定到胶囊边缘中点（上/下边或左边缘）避免穿透文字中心
        let sx, sy, ex, ey, c1x, c1y, c2x, c2y;
        const sameRow = Math.abs(bMidY - aMidY) < 22;
        if (sameRow) {
          sx = aMidX; ex = bMidX;
          sy = aTop; ey = bTop;
          const lift = 22 + (idx % 3) * 8;
          c1x = sx; c1y = sy - lift;
          c2x = ex; c2y = ey - lift;
        } else {
          const goDown = bMidY > aMidY;
          sx = aMidX;
          sy = goDown ? aBot : aTop;
          ex = bMidX;
          ey = goDown ? bTop : bBot;
          const dy = Math.abs(ey - sy);
          const sway = Math.max(28, Math.min(85, dy * 0.42));
          c1x = sx; c1y = goDown ? sy + sway : sy - sway;
          c2x = ex; c2y = goDown ? ey - sway : ey + sway;
        }
        const stroke = type === 'up' ? '#64d2ff' : '#30d158';
        const dash = type === 'up' ? ' stroke-dasharray="5 4"' : '';
        return `<path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${stroke}" stroke-width="1.8" stroke-opacity="0.72" fill="none"${dash}/>`
          + `<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="2.8" fill="${stroke}"/>`;
      });
      treeChainSvg.innerHTML = lines.join('');
    }

    const upCnt = upIds.size;
    const downCnt = downIds.size;
    const stInfo = ST && ST.STOCK_MAP[item.id];
    const qObj = stInfo && QUOTES && QUOTES[stInfo.sym];
    const hbStock = qObj
      ? `<span class="ai-hb-stock is-${ST.dirOf(qObj.pct)}">${stInfo.parent ? `母公司 ` : ''}${esc(stInfo.sym)} ${esc(ST.formatPrice(qObj))} ${esc(ST.formatPct(qObj.pct))}</span>`
      : '';
    hoverBar.innerHTML = `
      <span class="ai-hb-code" data-level="${layer.level}">${esc(layer.code)} · ${esc(CAT_SHORT[categoryName] || categoryName)}</span>
      <strong>${esc(item.company)} · ${esc(item.product)}</strong>
      ${hbStock}
      <span class="ai-hb-plain">${esc(item.plain || item.summary)}</span>
      <span class="ai-hb-chain">
        ${upCnt ? `<i class="up">上游 ${upCnt}</i>` : ''}
        ${downCnt ? `<i class="down">下游 ${downCnt}</i>` : ''}
        <em>点击看详情与官网论文</em>
      </span>`;
    hoverBar.classList.remove('hidden');
  }

  // ---------- 视图 B：详单卡片模式（可一键切换） ----------
  function renderListDOM(filteredLayers, q) {
    layersContainer.innerHTML = filteredLayers.map(({ layer, cats }) => {
      const catsHtml = cats.map(({ cat, items }) => `
        <div class="ai-cat">
          <div class="ai-cat-head">
            <h3>${highlight(cat.name, q)}</h3>
            <span class="ai-cat-n">${items.length}</span>
            ${cat.plain ? `<span class="ai-cat-plain">· ${esc(cat.plain)}</span>` : ''}
          </div>
          <div class="ai-cards">${items.map(({ item, role }) => {
            const cls = role === 'direct' ? 'is-highlighted' : (role === 'support' ? 'is-support' : (role === 'dim' ? 'is-dimmed' : ''));
            const badge = role === 'direct' && state.activeOutput
              ? '<span class="ai-role-tag direct">直接产出</span>'
              : (role === 'support' ? '<span class="ai-role-tag support">底层支撑</span>' : '');
            const stInfo = ST && ST.STOCK_MAP[item.id];
            const qObj = stInfo && QUOTES && QUOTES[stInfo.sym];
            const cardQuote = qObj
              ? `<span class="ai-card-quote is-${ST.dirOf(qObj.pct)}">${esc(stInfo.sym)} ${esc(ST.formatPrice(qObj))} ${esc(ST.formatPct(qObj.pct))}</span>`
              : '';
            return `<a href="item.html?id=${encodeURIComponent(item.id)}" data-id="${esc(item.id)}" class="ai-card ${cls}">
              <div>
                <div class="ai-card-top">
                  <span class="ai-country">${highlight(item.countryCode, q)} · ${highlight(item.countryName, q)}</span>
                  ${badge || cardQuote}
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
          }).join('')}</div>
        </div>`).join('');

      return `<section class="ai-layer" data-level="${layer.level}">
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
        <div class="ai-layer-body">${catsHtml}</div>
      </section>`;
    }).join('');
  }

  // ---------- 视图 ②：三分钟看懂（独立页面视图） ----------
  function renderGuideView() {
    if (!DATA || !DATA.guide) return;
    state.guideRendered = true;
    const G = DATA.guide;
    const layerMap = new Map(DATA.layers.map(l => [l.level, l]));

    guidePane.innerHTML = `
      <p class="ai-fold-intro">${esc(G.intro)}</p>
      <h2 class="ai-journey-h">${esc(G.journeyTitle)}</h2>
      <div class="ai-journey">${G.journey.map((s, i) => `
        <div class="ai-jstep" data-level="${esc(s.code.slice(1))}">
          <div class="ai-jstep-top"><span class="ai-jstep-code">0${i + 1} · ${esc(s.code)}</span><strong>${esc(s.title)}</strong></div>
          <p>${esc(s.text)}</p>
        </div>`).join('')}
      </div>
      <h2 class="ai-journey-h">6 层白话速览（点击回到大树并定位该层）</h2>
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
      <h2 class="ai-journey-h">口径与一手资料图例</h2>
      <p class="ai-fold-intro">${esc(G.scope.criteria)}</p>
      <div class="ai-scope-grid">${G.scope.legend.map(x => `
        <div class="ai-scope-row"><span class="ai-badge t-${esc(x.type)}">${esc(x.label)}</span><span>${esc(x.desc)}</span></div>`).join('')}
      </div>`;
  }

  // ---------- 视图 ③：术语词典（独立页面视图） ----------
  function renderGlossaryView() {
    if (!DATA) return;
    state.glossRendered = true;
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

  function renderModalQuote(id) {
    const box = $('modalQuoteBox');
    if (!box) return;
    const html = (ST && QUOTES) ? ST.renderQuoteCard(id, QUOTES, { compact: true }) : '';
    box.innerHTML = html;
    box.classList.toggle('hidden', !html);
  }

  function openModal(id, triggerEl) {
    const rec = itemLookup.get(id);
    if (!rec) return;
    openModalId = id;
    lastTrigger = triggerEl || null;
    const { layer, categoryName, item } = rec;
    $('modalLayerMeta').textContent = `${layer.code} ${layer.title} · ${categoryName}`;
    $('modalCountryMeta').textContent = `${item.countryCode} · ${item.countryName}`;
    $('modalStageMeta').textContent = item.stage || '';
    $('modalStageMeta').classList.toggle('hidden', !item.stage);
    $('modalCompanyTitle').textContent = item.company;
    $('modalProductName').textContent = item.product;
    renderModalQuote(id);
    $('modalPlain').textContent = item.plain || item.summary;
    $('modalTouchpoint').textContent = item.touchpoint || '具体产出';
    $('modalDeliverable').textContent = item.deliverable || layer.layerOutput;
    $('modalUpstream').innerHTML = renderMiniChain(rec.upEntries);
    $('modalDownstream').innerHTML = renderMiniChain(rec.downEntries);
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
    openModalId = null;
    detailModal.classList.add('hidden');
    document.body.style.overflow = '';
    if (lastTrigger && lastTrigger.focus) lastTrigger.focus();
  }

  function resetAllFilters() {
    state.searchQuery = '';
    state.activeRegion = 'all';
    state.activeLevel = 'all';
    state.activeCat = null;
    state.activeOutput = null;
    searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    renderFilters();
    renderMainView();
  }

  // ---------- 事件绑定 ----------
  document.querySelectorAll('[data-tab]').forEach(el => {
    el.addEventListener('click', e => {
      e.preventDefault();
      switchTab(el.dataset.tab, true);
    });
  });
  window.addEventListener('hashchange', () => switchTab(tabFromHash(), false));

  orderTopDownBtn.addEventListener('click', () => {
    state.order = 'topDown';
    orderTopDownBtn.classList.add('on');
    orderBottomUpBtn.classList.remove('on');
    renderMainView();
  });
  orderBottomUpBtn.addEventListener('click', () => {
    state.order = 'bottomUp';
    orderBottomUpBtn.classList.add('on');
    orderTopDownBtn.classList.remove('on');
    renderMainView();
  });

  if (marketHeatBtn) {
    marketHeatBtn.addEventListener('click', () => {
      state.heat = !state.heat;
      marketHeatBtn.classList.toggle('on', state.heat);
      marketHeatBtn.setAttribute('aria-pressed', String(state.heat));
      treeStage.classList.toggle('is-heat', state.heat);
    });
  }

  function formatRefreshTime(tsSec) {
    const d = tsSec ? new Date(tsSec * 1000) : new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  async function refreshMarketQuotes(force) {
    if (!ST) return;
    if (refreshQuotesBtn) {
      refreshQuotesBtn.disabled = true;
      refreshQuotesBtn.classList.add('is-loading');
    }
    try {
      const res = await ST.fetchQuotes(force);
      if (res && res.quotes) {
        QUOTES = res.quotes;
        renderMainView();
        if (openModalId && !detailModal.classList.contains('hidden')) renderModalQuote(openModalId);
        if (refreshQuotesBtn) {
          const span = refreshQuotesBtn.querySelector('span');
          const t = formatRefreshTime(res.updatedAt);
          if (span) span.textContent = force ? `已更新 ${t}` : `行情 ${t}`;
          refreshQuotesBtn.title = `行情更新时间 ${t}（点击手动刷新）`;
        }
      }
    } finally {
      if (refreshQuotesBtn) {
        refreshQuotesBtn.disabled = false;
        refreshQuotesBtn.classList.remove('is-loading');
      }
    }
  }

  if (refreshQuotesBtn) {
    refreshQuotesBtn.addEventListener('click', () => refreshMarketQuotes(true));
  }

  modeTreeBtn.addEventListener('click', () => {
    state.mode = 'tree';
    modeTreeBtn.classList.add('on');
    modeListBtn.classList.remove('on');
    renderMainView();
  });
  modeListBtn.addEventListener('click', () => {
    state.mode = 'list';
    modeListBtn.classList.add('on');
    modeTreeBtn.classList.remove('on');
    drawChainOverlay(null);
    renderMainView();
  });

  outputFilterBar.addEventListener('click', e => {
    const btn = e.target.closest('[data-output]');
    if (!btn) return;
    const id = btn.dataset.output;
    state.activeOutput = state.activeOutput === id ? null : id;
    renderFilters();
    renderMainView();
  });

  regionFilterBar.addEventListener('click', e => {
    const btn = e.target.closest('[data-region]');
    if (!btn) return;
    state.activeRegion = btn.dataset.region;
    renderFilters();
    renderMainView();
  });

  searchInput.addEventListener('input', e => {
    state.searchQuery = e.target.value;
    clearSearchBtn.classList.toggle('hidden', !state.searchQuery.trim());
    renderMainView();
  });

  clearSearchBtn.addEventListener('click', () => {
    state.searchQuery = '';
    searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    searchInput.focus();
    renderMainView();
  });

  clearAllFiltersBtn.addEventListener('click', resetAllFilters);
  emptyResetBtn.addEventListener('click', resetAllFilters);

  // 大树交互：点层级/领域聚焦，点叶片弹详情，悬停画上下游光弧
  treeRoot.addEventListener('click', e => {
    const retryBtn = e.target.closest('[data-retry-data]');
    if (retryBtn) {
      treeRoot.innerHTML = '<div class="empty"><b>正在重新加载 AI 行业大树…</b></div>';
      boot();
      return;
    }
    const lvBtn = e.target.closest('[data-pick-level]');
    if (lvBtn) {
      const lv = lvBtn.dataset.pickLevel;
      state.activeLevel = state.activeLevel === lv ? 'all' : lv;
      state.activeCat = null;
      drawChainOverlay(null);
      renderMainView();
      return;
    }
    const catBtn = e.target.closest('[data-pick-cat]');
    if (catBtn) {
      const cat = catBtn.dataset.pickCat;
      state.activeCat = state.activeCat === cat ? null : cat;
      drawChainOverlay(null);
      renderMainView();
      return;
    }
    const leaf = e.target.closest('a.ai-leaf[data-id]');
    if (!leaf) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openModal(leaf.dataset.id, leaf);
  });

  treeRoot.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return;
    const leaf = e.target.closest('a.ai-leaf[data-id]');
    if (leaf && leaf.dataset.id !== hoveredId) drawChainOverlay(leaf.dataset.id);
  });
  treeRoot.addEventListener('pointerout', e => {
    if (e.pointerType === 'touch') return;
    const leaving = e.target.closest('a.ai-leaf[data-id]');
    if (!leaving) return;
    const next = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('a.ai-leaf[data-id]');
    if (!next) drawChainOverlay(null);
  });

  // 详单卡片点击同样弹速览弹窗
  layersContainer.addEventListener('click', e => {
    const card = e.target.closest('a.ai-card[data-id]');
    if (!card) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openModal(card.dataset.id, card);
  });

  // 三分钟看懂内点 6 层类比卡 → 跳回大树并聚焦该层
  guidePane.addEventListener('click', e => {
    const btn = e.target.closest('[data-jump-level]');
    if (!btn) return;
    state.activeLevel = btn.dataset.jumpLevel;
    state.activeCat = null;
    switchTab('tree', true);
    renderMainView();
  });

  // 术语词典分组筛选
  glossaryPane.addEventListener('click', e => {
    const btn = e.target.closest('[data-gloss]');
    if (!btn) return;
    state.glossGroup = btn.dataset.gloss;
    renderGlossaryView();
  });

  closeModalBtn.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', closeModal);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !detailModal.classList.contains('hidden')) closeModal();
  });

  // 窗口变化时重绘大树 SVG 枝干曲线
  if ('ResizeObserver' in window) {
    let raf = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(drawTreeBranches);
    }).observe(treeStage);
  } else {
    window.addEventListener('resize', () => requestAnimationFrame(drawTreeBranches));
  }

  // ---------- 启动 ----------
  switchTab(tabFromHash(), false);

  function boot() {
    loadLandscapeData()
      .then(data => {
        DATA = data;
        initData();
        applyUrlParams();
        renderFilters();
        renderMainView();
        if (state.tab === 'guide') renderGuideView();
        if (state.tab === 'glossary') renderGlossaryView();
        // 异步加载实时行情，不阻塞大树首屏渲染
        refreshMarketQuotes(false);
      })
      .catch(() => {
        const err = '<div class="empty"><b>AI 产业数据加载失败</b><p>当前网络访问数据源超时，请点击重试。</p><button type="button" class="btn-primary" data-retry-data>重新加载</button></div>';
        treeRoot.innerHTML = err;
        guidePane.innerHTML = '<p class="ai-fold-intro">数据加载失败，请返回「产业大树」点击重新加载。</p>';
        glossaryPane.innerHTML = '<p class="ai-fold-intro">数据加载失败，请返回「产业大树」点击重新加载。</p>';
      });
  }

  boot();
})();
