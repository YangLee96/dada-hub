// ===== AI 基础 · 词元大全（单页三视图切换 + 10 套官方词典离线分词） =====
(function () {
  const BPE = window.DADA_BPE;
  if (!BPE) return;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);
  const TABS = new Set(['tok', 'dist', 'lookup']);

  const DATA_VER = 'v4';
  const DATA_SHA = '4619f20';
  const CACHE_NAME = 'dada-tok-' + DATA_VER;
  const IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === 'file:';
  // 主高速池：Cloudflare / Fastly / Gcore + 同源；国内限速镜像仅在主池全失败时作为兜底
  const PRIMARY_BASES = IS_LOCAL ? [''] : [
    `https://testingcf.jsdelivr.net/gh/YangLee96/dada-hub@${DATA_SHA}/study/ai/`,
    `https://fastly.jsdelivr.net/gh/YangLee96/dada-hub@${DATA_SHA}/study/ai/`,
    `https://gcore.jsdelivr.net/gh/YangLee96/dada-hub@${DATA_SHA}/study/ai/`,
    ''
  ];
  const FALLBACK_BASES = IS_LOCAL ? [] : [
    `https://cdn.jsdmirror.com/gh/YangLee96/dada-hub@${DATA_SHA}/study/ai/`
  ];

  const state = {
    tab: 'tok',
    models: [],
    vocabs: new Map(),
    loadInfo: new Map(), // key -> { state: 'queued'|'loading'|'ready'|'err', pct: 0, msg: '' }
    fastBases: PRIMARY_BASES.slice(),
    enabled: new Set(),
    viewMode: 'blocks', // 'blocks' | 'inline'
    showIds: true,
    showBytes: false,
    distSort: 'era',
    distRendered: false
  };

  const tokInput = $('tokInput');
  const inputMeta = $('inputMeta');
  const modelPicker = $('modelPicker');
  const resultsList = $('resultsList');
  const distList = $('distList');
  const dictQuery = $('dictQuery');
  const dictMultiOnly = $('dictMultiOnly');
  const dictExactRow = $('dictExactRow');
  const selLeft = $('selLeft');
  const selRight = $('selRight');
  const leftCount = $('leftCount');
  const rightCount = $('rightCount');
  const leftGrid = $('leftGrid');
  const rightGrid = $('rightGrid');
  const panels = document.querySelectorAll('[data-panel]');
  const navTabs = document.querySelectorAll('.snav-l [data-tab]');
  const TE = new TextEncoder();

  function autoResize() {
    tokInput.style.height = 'auto';
    tokInput.style.height = Math.min(Math.max(tokInput.scrollHeight, 32), 120) + 'px';
  }

  function formatVisible(str, isInline) {
    if (!str) return '';
    return esc(str)
      .replace(/ /g, isInline ? '<span class="tok-ws">·</span>' : '<span class="tok-ws">␣</span>')
      .replace(/\t/g, '<span class="tok-ws">⇥</span>')
      .replace(/\r\n|\n|\r/g, isInline ? '<span class="tok-ws">↵</span>\n' : '<span class="tok-ws">↵</span>');
  }

  async function gunzipIfNeeded(u8) {
    // 兼容代理/CDN 自动提前解压：仅当首两字节为 gzip 魔数 1F 8B 时执行解压
    if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
      if (!('DecompressionStream' in window)) {
        throw new Error('浏览器不支持 gzip 解压');
      }
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([u8]).stream().pipeThrough(ds);
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    }
    if (u8.length >= 4) {
      const cnt = new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getUint32(0, true);
      if (cnt >= 1000 && cnt <= 600000) return u8;
    }
    throw new Error('词表格式异常');
  }

  async function readResponseWithProgress(resp, totalHint, onProgress) {
    const total = Number(resp.headers.get('content-length')) || totalHint || 0;
    if (!resp.body || !resp.body.getReader) {
      const buf = await resp.arrayBuffer();
      onProgress(100);
      return new Uint8Array(buf);
    }
    const reader = resp.body.getReader();
    const chunks = [];
    let received = 0;
    let lastPct = -1;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (total > 0) {
        const pct = Math.min(99, Math.floor(received * 100 / total));
        if (pct - lastPct >= 8 || pct === 99) {
          lastPct = pct;
          onProgress(pct);
        }
      }
    }
    const merged = new Uint8Array(received);
    let off = 0;
    for (let i = 0; i < chunks.length; i++) {
      merged.set(chunks[i], off);
      off += chunks[i].byteLength;
    }
    onProgress(100);
    return merged;
  }

  function probeFastBases() {
    if (PRIMARY_BASES.length <= 1) return Promise.resolve(PRIMARY_BASES.slice());
    return new Promise(resolve => {
      const ok = [];
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        const rest = PRIMARY_BASES.filter(b => !ok.includes(b));
        state.fastBases = ok.concat(rest);
        resolve(state.fastBases);
      };
      // 最多等 600ms 或前 2 个高速节点到达即立刻启动下载，绝不被不通的节点拖慢
      const capTimer = setTimeout(finish, 600);
      PRIMARY_BASES.forEach(base => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 2200);
        const url = base ? `${base}data/meta.json` : `data/meta.json?${DATA_VER}`;
        fetch(url, { method: 'HEAD', signal: ctrl.signal })
          .then(resp => {
            clearTimeout(timer);
            if (!resp.ok) return;
            ok.push(base);
            state.fastBases = ok.concat(PRIMARY_BASES.filter(b => !ok.includes(b)));
            if (ok.length >= 2) { clearTimeout(capTimer); finish(); }
          })
          .catch(() => clearTimeout(timer));
      });
    });
  }

  async function tryLoadFromCache(models) {
    if (!('caches' in window)) return models;
    let cache = null;
    try { cache = await caches.open(CACHE_NAME); } catch { return models; }
    const missing = [];
    await Promise.all(models.map(async m => {
      try {
        const hit = await cache.match(`${m.file}?${DATA_VER}`);
        if (hit && hit.ok) {
          const u8 = await gunzipIfNeeded(new Uint8Array(await hit.arrayBuffer()));
          state.vocabs.set(m.key, BPE.parseBinaryVocab(u8, m.mode));
          state.loadInfo.set(m.key, { state: 'ready', pct: 100, msg: '' });
          return;
        }
      } catch {}
      missing.push(m);
    }));
    if (state.vocabs.size > 0) {
      renderModelPicker();
      if (state.tab === 'tok') renderResults();
      else if (state.tab === 'lookup') renderLookup();
    }
    return missing;
  }

  async function fetchVocabBytes(m, onProgress, preferredSlot = 0) {
    const cacheKey = `${m.file}?${DATA_VER}`;
    let cache = null;
    try {
      if ('caches' in window) cache = await caches.open(CACHE_NAME);
    } catch {}

    if (cache) {
      try {
        const hit = await cache.match(cacheKey);
        if (hit && hit.ok) {
          const raw = new Uint8Array(await hit.arrayBuffer());
          return await gunzipIfNeeded(raw);
        }
      } catch {}
    }

    // 多源跨域名轮询：将不同词表分散到高速主池（Cloudflare / Fastly / Gcore / 同源），全部失败再走国内限速兜底
    const bases = state.fastBases.length ? state.fastBases : PRIMARY_BASES;
    const spread = Math.min(4, bases.length);
    const startIdx = spread > 1 ? (preferredSlot % spread) : 0;
    const ordered = bases.slice(startIdx).concat(bases.slice(0, startIdx)).concat(FALLBACK_BASES);
    const attempts = ordered.length === 1 ? [ordered[0], ordered[0], ordered[0]] : ordered;

    let lastErr = null;
    for (let i = 0; i < attempts.length; i++) {
      const base = attempts[i];
      const url = base ? `${base}${m.file}` : `${m.file}?${DATA_VER}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 18000);
      try {
        const resp = await fetch(url, { signal: ctrl.signal });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const raw = await readResponseWithProgress(resp, m.gzBytes, onProgress);
        clearTimeout(timer);
        const decoded = await gunzipIfNeeded(raw);
        if (cache) {
          cache.put(cacheKey, new Response(raw, { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => {});
        }
        return decoded;
      } catch (err) {
        clearTimeout(timer);
        lastErr = err;
        if (i < attempts.length - 1) {
          onProgress(0);
          await new Promise(r => setTimeout(r, 300));
        }
      }
    }
    if (lastErr && lastErr.name === 'AbortError') throw new Error('下载超时');
    throw lastErr || new Error('网络异常');
  }

  function updateRowLoadingStatus(key) {
    if (state.tab !== 'tok') return;
    const row = resultsList.querySelector(`.tok-row[data-model="${key}"]`);
    if (!row) return;
    const info = state.loadInfo.get(key);
    const body = row.querySelector('.tok-row-body');
    if (!info || !body) return;
    if (info.state === 'loading') {
      const tag = body.querySelector('.tok-tag');
      const txt = info.pct > 0 ? `下载 ${info.pct}%` : '连接中…';
      if (tag) { tag.className = 'tok-tag loading'; tag.textContent = txt; }
      else body.innerHTML = `<span class="tok-tag loading">${txt}</span>`;
    } else if (info.state === 'err') {
      body.innerHTML = `<span class="tok-tag broken">加载失败：${esc(info.msg || '网络异常')}</span><button type="button" class="tok-retry-btn" data-retry="${esc(key)}">重试</button>`;
    }
  }

  async function loadOneModel(m, slot = 0) {
    state.loadInfo.set(m.key, { state: 'loading', pct: 0, msg: '' });
    renderModelPicker();
    updateRowLoadingStatus(m.key);
    try {
      const u8 = await fetchVocabBytes(m, pct => {
        const cur = state.loadInfo.get(m.key);
        if (cur && cur.state === 'loading') {
          cur.pct = pct;
          updateRowLoadingStatus(m.key);
        }
      }, slot);
      state.vocabs.set(m.key, BPE.parseBinaryVocab(u8, m.mode));
      state.loadInfo.set(m.key, { state: 'ready', pct: 100, msg: '' });
      renderModelPicker();
      if (state.tab === 'tok') renderResults();
      else if (state.tab === 'lookup') renderLookup();
    } catch (err) {
      const msg = (err && err.message) ? err.message : '网络异常';
      state.loadInfo.set(m.key, { state: 'err', pct: 0, msg });
      renderModelPicker();
      if (state.tab === 'tok') updateRowLoadingStatus(m.key);
      else if (state.tab === 'lookup') renderLookup();
    }
  }

  async function startLoadQueue(models) {
    const missing = await tryLoadFromCache(models);
    if (!missing.length) return;
    await probeFastBases();
    // 按压缩体积升序，跨最快 CDN 节点以 4 并发分流拉取（单连接互不抢带宽）
    const queue = missing.slice().sort((a, b) => (a.gzBytes || 0) - (b.gzBytes || 0));
    const concurrency = IS_LOCAL ? 2 : 4;
    let cursor = 0;
    const worker = async wid => {
      while (cursor < queue.length) {
        const idx = cursor++;
        const m = queue[idx];
        if (!state.vocabs.has(m.key)) await loadOneModel(m, wid + idx);
      }
    };
    for (let i = 0; i < Math.min(concurrency, queue.length); i++) worker(i);
  }

  // ---------- 视图切换（点击加载对应模块，无上下堆叠） ----------
  function switchTab(next, syncHash = true) {
    const tab = TABS.has(next) ? next : 'tok';
    state.tab = tab;

    panels.forEach(p => { p.hidden = p.dataset.panel !== tab; });
    navTabs.forEach(a => {
      const on = a.dataset.tab === tab;
      a.classList.toggle('on', on);
      a.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    if (syncHash) {
      const targetHash = tab === 'tok' ? '' : '#' + tab;
      if (location.hash !== targetHash) {
        history.replaceState(null, '', targetHash || location.pathname + location.search);
      }
    }

    if (tab === 'tok') {
      autoResize();
      if (state.models.length) renderResults();
    } else if (tab === 'dist') {
      if (state.models.length && !state.distRendered) renderDist();
    } else if (tab === 'lookup') {
      if (state.models.length) renderLookup();
    }
    window.scrollTo(0, 0);
  }

  function tabFromHash() {
    const h = location.hash.replace(/^#/, '');
    return TABS.has(h) ? h : 'tok';
  }

  // ---------- 视图 ①：词元大全 ----------
  function renderModelPicker() {
    modelPicker.innerHTML = state.models.map(m => {
      const on = state.enabled.has(m.key);
      const info = state.loadInfo.get(m.key);
      const stCls = info ? (info.state === 'ready' ? '' : (info.state === 'err' ? 'err' : 'loading')) : 'loading';
      return `<button type="button" class="tok-mbtn ${on ? 'on' : ''} ${stCls}" data-m="${esc(m.key)}" aria-pressed="${on}">
        <i></i><span>${esc(m.short)}</span>
      </button>`;
    }).join('');
  }

  function renderResults() {
    const text = tokInput.value;
    const chars = [...text].length;
    const bytes = TE.encode(text).length;
    inputMeta.textContent = `${chars} 字 · ${bytes}B`;

    const activeModels = state.models.filter(m => state.enabled.has(m.key));
    if (!activeModels.length) {
      resultsList.innerHTML = '<div class="tok-row"><div class="tok-row-body"><p class="tok-empty-tip">请在上方勾选至少 1 个词典。</p></div></div>';
      return;
    }

    const computed = activeModels.map(m => {
      const vocab = state.vocabs.get(m.key);
      if (!vocab) return { m, ready: false, tokens: [] };
      return { m, ready: true, tokens: BPE.tokenizeDetailed(vocab, text) };
    });

    let minCount = Infinity;
    if (text.length > 0) {
      computed.forEach(c => { if (c.ready && c.tokens.length < minCount) minCount = c.tokens.length; });
    }

    resultsList.innerHTML = computed.map(({ m, ready, tokens }) => {
      const nameHtml = `<div class="tok-row-name">
        <h3>${esc(m.short)}</h3>
        <small>${esc(m.org)} · ${Math.round(m.total / 1000)}K · ${m.year}</small>
      </div>`;

      if (!ready) {
        const info = state.loadInfo.get(m.key) || { state: 'queued', pct: 0, msg: '' };
        let statusHtml;
        if (info.state === 'err') {
          statusHtml = `<span class="tok-tag broken">加载失败：${esc(info.msg || '网络异常')}</span><button type="button" class="tok-retry-btn" data-retry="${esc(m.key)}">重试</button>`;
        } else if (info.state === 'loading') {
          statusHtml = `<span class="tok-tag loading">${info.pct > 0 ? '下载 ' + info.pct + '%' : '连接中…'}</span>`;
        } else {
          statusHtml = `<span class="tok-tag queued">排队中</span>`;
        }
        return `<div class="tok-row" data-model="${esc(m.key)}">
          ${nameHtml}
          <div class="tok-row-body">${statusHtml}</div>
          <div class="tok-row-stat"><span class="tok-count">--</span></div>
        </div>`;
      }

      if (!text.length) {
        return `<div class="tok-row" data-model="${esc(m.key)}">
          ${nameHtml}
          <div class="tok-row-body"><p class="tok-empty-tip">输入文字即可查看分词</p></div>
          <div class="tok-row-stat"><span class="tok-count">0<small>tok</small></span></div>
        </div>`;
      }

      const brokenN = tokens.filter(t => t.broken).length;
      const multiN = tokens.filter(t => t.isZhMulti).length;
      const isBest = tokens.length === minCount && computed.filter(c => c.ready).length > 1;
      const idStr = tokens.map(t => t.id).join(', ');

      let bodyHtml;
      if (state.viewMode === 'inline') {
        bodyHtml = `<div class="tok-inline">${tokens.map(t => {
          const ci = t.idx % 6;
          if (t.broken) {
            const label = t.charGroup ? `${t.charGroup}[${t.groupPos}/${t.groupTotal}]` : t.hex;
            return `<span class="tok-span is-broken" title="ID ${t.id} · ${t.hex}">${esc(label)}</span>`;
          }
          return `<span class="tok-span tc-${ci} ${t.isZhMulti ? 'is-multi' : ''}" title="ID ${t.id}${t.isZhMulti ? ' · 整词' : ''} · ${t.hex}">${formatVisible(t.dec, true)}</span>`;
        }).join('')}</div>${state.showIds ? `<div class="tok-inline-ids">${esc(idStr)}</div>` : ''}`;
      } else {
        bodyHtml = `<div class="tok-blocks">${tokens.map(t => {
          const ci = t.idx % 6;
          if (t.broken) {
            const hint = t.charGroup ? `${esc(t.charGroup)} ${t.groupPos}/${t.groupTotal}` : '碎';
            const sub = (state.showIds ? '#' + t.id : '') + (state.showBytes ? (state.showIds ? '·' : '') + t.hex : '');
            return `<div class="tok-blk is-broken" title="ID ${t.id} · ${t.hex}">
              <div class="tok-blk-top"><span class="tok-blk-txt">${hint}</span></div>
              ${sub ? `<div class="tok-blk-sub">${esc(sub)}</div>` : ''}
            </div>`;
          }
          const subParts = [];
          if (state.showIds) subParts.push('#' + t.id);
          if (state.showBytes) subParts.push(t.hex);
          return `<div class="tok-blk tc-${ci} ${t.isZhMulti ? 'is-multi' : ''}" title="ID ${t.id} · ${t.hex}">
            <div class="tok-blk-top">
              <span class="tok-blk-txt">${formatVisible(t.dec, false)}</span>
              ${t.isZhMulti ? '<span class="tok-multi-badge">整词</span>' : ''}
            </div>
            ${subParts.length ? `<div class="tok-blk-sub">${esc(subParts.join(' · '))}</div>` : ''}
          </div>`;
        }).join('')}</div>`;
      }

      return `<div class="tok-row" data-model="${esc(m.key)}">
        ${nameHtml}
        <div class="tok-row-body">${bodyHtml}</div>
        <div class="tok-row-stat">
          <div class="tok-stat-top">
            <span class="tok-count">${tokens.length}<small>tok</small></span>
            <button type="button" class="tok-copy-btn" data-copy-ids="${esc(idStr)}" title="复制 Token ID 序列">复制ID</button>
          </div>
          <div class="tok-stat-tags">
            ${isBest ? '<span class="tok-tag best">最省</span>' : ''}
            ${multiN ? `<span class="tok-tag multi">${multiN} 整词</span>` : ''}
            ${brokenN ? `<span class="tok-tag broken">${brokenN} 碎</span>` : ''}
          </div>
        </div>
      </div>`;
    }).join('');
  }

  // ---------- 视图 ②：中英文占比 ----------
  function renderDist() {
    state.distRendered = true;
    const list = state.models.slice();
    if (state.distSort === 'zh') list.sort((a, b) => b.zh_pct - a.zh_pct);
    else if (state.distSort === 'total') list.sort((a, b) => b.total - a.total);

    distList.innerHTML = list.map(m => {
      const zhW = Math.max(m.zh_pct, 1.8);
      const enW = Math.min(m.ascii_pct, 100 - zhW);
      const otW = Math.max(0, 100 - enW - zhW);
      return `<div class="tok-dist-row">
        <div class="tok-dist-name">
          <b>${esc(m.name)}<span class="tok-era ${esc(m.era)}">${m.year}</span></b>
          <small>${m.total.toLocaleString()} · ${esc(m.encName)}</small>
        </div>
        <div class="tok-bar-stack" role="img" aria-label="${esc(m.name)}：英文 ${m.ascii_pct}%，中文 ${m.zh_pct}%，其他 ${m.other_pct}%">
          <div class="tok-seg-bar tok-seg-en" style="width:${enW.toFixed(2)}%">${m.ascii_pct >= 14 ? m.ascii_pct + '% 英' : ''}</div>
          <div class="tok-seg-bar tok-seg-zh" style="width:${zhW.toFixed(2)}%">${m.zh_pct >= 8 ? m.zh_pct + '% 中' : (m.zh_pct >= 5.5 ? m.zh_pct + '%' : '')}</div>
          <div class="tok-seg-bar tok-seg-ot" style="width:${otW.toFixed(2)}%">${m.other_pct >= 12 ? m.other_pct + '% 他' : ''}</div>
        </div>
        <div class="tok-dist-num">
          含中文 <span class="zh">${m.zh_cnt.toLocaleString()}</span> (${m.zh_pct}%)<br>
          多字整词 <span class="mu">${m.zh_multi_cnt.toLocaleString()}</span>
        </div>
      </div>`;
    }).join('');
  }

  // ---------- 视图 ③：词典反查 ----------
  function renderLookup() {
    const q = dictQuery.value.trim();
    const multiOnly = dictMultiOnly.checked;

    if (q) {
      dictExactRow.innerHTML = state.models.map(m => {
        const vocab = state.vocabs.get(m.key);
        if (!vocab) return `<div class="tok-exact-item"><b>${esc(m.short)}</b><span>加载中…</span></div>`;
        const hit = BPE.lookupExact(vocab, q);
        return `<div class="tok-exact-item ${hit ? 'hit' : ''}">
          <b>${esc(m.short)}</b>
          <span>${hit ? '✓ #' + hit.id : '× 未收录'}</span>
        </div>`;
      }).join('');
    } else {
      dictExactRow.innerHTML = '';
    }

    const renderSide = (key, countEl, gridEl) => {
      const vocab = state.vocabs.get(key);
      if (!vocab) {
        countEl.textContent = '加载中…';
        gridEl.innerHTML = '<p class="tok-empty-tip">加载中…</p>';
        return;
      }
      const hits = BPE.searchVocab(vocab, q, multiOnly, 60);
      countEl.textContent = hits.length >= 60 ? '前 60 条' : `${hits.length} 条`;
      gridEl.innerHTML = hits.length
        ? hits.map(h => `<div class="tok-dict-cell"><b>${esc(h.dec)}</b><small>#${h.id}</small></div>`).join('')
        : `<p class="tok-empty-tip" style="grid-column:1/-1">无匹配词条</p>`;
    };
    renderSide(selLeft.value, leftCount, leftGrid);
    renderSide(selRight.value, rightCount, rightGrid);
  }

  // ---------- 事件绑定 ----------
  document.querySelectorAll('.snav [data-tab]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      switchTab(a.dataset.tab, true);
    });
  });
  window.addEventListener('hashchange', () => switchTab(tabFromHash(), false));

  tokInput.addEventListener('input', () => { autoResize(); renderResults(); });

  $('sampleBar').addEventListener('click', e => {
    const btn = e.target.closest('[data-sample]');
    if (!btn) return;
    tokInput.value = btn.dataset.sample;
    autoResize();
    tokInput.focus();
    renderResults();
  });

  $('clearInputBtn').addEventListener('click', () => {
    tokInput.value = '';
    autoResize();
    tokInput.focus();
    renderResults();
  });

  document.querySelectorAll('[data-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.viewMode = btn.dataset.view;
      document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b === btn));
      renderResults();
    });
  });

  $('toggleIds').addEventListener('change', e => { state.showIds = e.target.checked; renderResults(); });
  $('toggleBytes').addEventListener('change', e => { state.showBytes = e.target.checked; renderResults(); });

  modelPicker.addEventListener('click', e => {
    const btn = e.target.closest('[data-m]');
    if (!btn) return;
    const k = btn.dataset.m;
    if (state.enabled.has(k)) state.enabled.delete(k);
    else state.enabled.add(k);
    renderModelPicker();
    renderResults();
  });

  resultsList.addEventListener('click', e => {
    const retryBtn = e.target.closest('[data-retry]');
    if (retryBtn) {
      const m = state.models.find(x => x.key === retryBtn.dataset.retry);
      if (m) loadOneModel(m);
      return;
    }
    const copyBtn = e.target.closest('[data-copy-ids]');
    if (!copyBtn) return;
    navigator.clipboard && navigator.clipboard.writeText(copyBtn.dataset.copyIds).then(() => {
      const old = copyBtn.textContent;
      copyBtn.textContent = '已复制';
      setTimeout(() => { copyBtn.textContent = old; }, 1200);
    }).catch(() => {});
  });

  document.querySelectorAll('[data-sort]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.distSort = btn.dataset.sort;
      document.querySelectorAll('[data-sort]').forEach(b => b.classList.toggle('on', b === btn));
      renderDist();
    });
  });

  dictQuery.addEventListener('input', renderLookup);
  dictMultiOnly.addEventListener('change', renderLookup);
  selLeft.addEventListener('change', renderLookup);
  selRight.addEventListener('change', renderLookup);

  // ---------- 启动加载 ----------
  switchTab(tabFromHash(), false);

  fetch(`data/meta.json?${DATA_VER}`)
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(meta => {
      state.models = meta.models;
      meta.models.forEach(m => {
        state.enabled.add(m.key);
        state.loadInfo.set(m.key, { state: 'queued', pct: 0, msg: '' });
        selLeft.add(new Option(`${m.name} (${m.zh_cnt.toLocaleString()} 中文)`, m.key));
        selRight.add(new Option(`${m.name} (${m.zh_cnt.toLocaleString()} 中文)`, m.key));
      });
      selLeft.value = 'gpt4o';
      selRight.value = 'kimi_k2';

      renderModelPicker();
      if (state.tab === 'tok') renderResults();
      else if (state.tab === 'dist') renderDist();
      else if (state.tab === 'lookup') renderLookup();

      startLoadQueue(meta.models);
    })
    .catch(() => {
      resultsList.innerHTML = '<div class="tok-row"><div class="tok-row-body"><p class="tok-empty-tip">词典加载失败，请刷新重试。</p></div></div>';
    });
})();
