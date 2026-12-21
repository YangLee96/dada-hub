// ===== AI 基础 · 词元大全（单页三视图切换 + 10 套官方词典离线分词） =====
(function () {
  const BPE = window.DADA_BPE;
  if (!BPE) return;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);
  const TABS = new Set(['tok', 'dist', 'lookup']);

  const state = {
    tab: 'tok',
    models: [],
    vocabs: new Map(),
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

  async function fetchGzipBytes(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    if ('DecompressionStream' in window && resp.body) {
      const ds = new DecompressionStream('gzip');
      const buf = await new Response(resp.body.pipeThrough(ds)).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error('当前浏览器不支持原生 gzip 解压');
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
      const ready = state.vocabs.has(m.key);
      return `<button type="button" class="tok-mbtn ${on ? 'on' : ''} ${ready ? '' : 'loading'}" data-m="${esc(m.key)}" aria-pressed="${on}">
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
        return `<div class="tok-row" data-model="${esc(m.key)}">
          ${nameHtml}
          <div class="tok-row-body"><span class="tok-tag loading">加载中…</span></div>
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

  fetch('data/meta.json')
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(meta => {
      state.models = meta.models;
      meta.models.forEach(m => {
        state.enabled.add(m.key);
        selLeft.add(new Option(`${m.name} (${m.zh_cnt.toLocaleString()} 中文)`, m.key));
        selRight.add(new Option(`${m.name} (${m.zh_cnt.toLocaleString()} 中文)`, m.key));
      });
      selLeft.value = 'gpt4o';
      selRight.value = 'kimi_k2';

      renderModelPicker();
      if (state.tab === 'tok') renderResults();
      else if (state.tab === 'dist') renderDist();
      else if (state.tab === 'lookup') renderLookup();

      meta.models.forEach(m => {
        fetchGzipBytes(m.file)
          .then(u8 => {
            state.vocabs.set(m.key, BPE.parseBinaryVocab(u8, m.mode));
            renderModelPicker();
            if (state.tab === 'tok') renderResults();
            else if (state.tab === 'lookup') renderLookup();
          })
          .catch(() => {});
      });
    })
    .catch(() => {
      resultsList.innerHTML = '<div class="tok-row"><div class="tok-row-body"><p class="tok-empty-tip">词典加载失败，请刷新重试。</p></div></div>';
    });
})();
