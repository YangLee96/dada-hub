// ===== AI 基础 · 词元大全：7 大官方词典离线实时分词与占比分布 =====
(function () {
  const BPE = window.DADA_BPE;
  if (!BPE) return;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);

  const state = {
    models: [],
    vocabs: new Map(),
    enabled: new Set(),
    viewMode: 'blocks', // 'blocks' | 'inline'
    showIds: true,
    showBytes: false,
    distSort: 'era'     // 'era' | 'zh' | 'total'
  };

  const tokInput = $('tokInput');
  const inputMeta = $('inputMeta');
  const loadStatus = $('loadStatus');
  const modelPicker = $('modelPicker');
  const resultsList = $('resultsList');
  const distList = $('distList');
  const lookupFold = $('lookupFold');
  const dictQuery = $('dictQuery');
  const dictMultiOnly = $('dictMultiOnly');
  const dictExactRow = $('dictExactRow');
  const selLeft = $('selLeft');
  const selRight = $('selRight');
  const leftCount = $('leftCount');
  const rightCount = $('rightCount');
  const leftGrid = $('leftGrid');
  const rightGrid = $('rightGrid');

  const TE = new TextEncoder();

  function formatVisible(str, isInline) {
    if (!str) return '';
    return esc(str)
      .replace(/ /g, isInline ? '<span class="tok-ws">·</span>' : '<span class="tok-ws">␣</span>')
      .replace(/\t/g, '<span class="tok-ws">⇥</span>')
      .replace(/\r\n|\n|\r/g, isInline ? '<span class="tok-ws">↵</span>\n' : '<span class="tok-ws">↵</span>');
  }

  /** 使用浏览器原生 DecompressionStream 解压 .bin.gz */
  async function fetchGzipBytes(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    if ('DecompressionStream' in window && resp.body) {
      const ds = new DecompressionStream('gzip');
      const buf = await new Response(resp.body.pipeThrough(ds)).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw new Error('当前浏览器不支持原生 gzip 解压，请升级浏览器。');
  }

  function renderModelPicker() {
    modelPicker.innerHTML = state.models.map(m => {
      const on = state.enabled.has(m.key);
      const ready = state.vocabs.has(m.key);
      return `<button type="button" class="tok-mbtn ${on ? 'on' : ''} ${ready ? '' : 'loading'}" data-m="${esc(m.key)}" aria-pressed="${on}">
        <i></i><span>${esc(m.short)}</span><small>${Math.round(m.total / 1000)}K</small>
      </button>`;
    }).join('');
  }

  function renderResults() {
    const text = tokInput.value;
    const chars = [...text].length;
    const bytes = TE.encode(text).length;
    inputMeta.textContent = `${chars} 个字符 · ${bytes} UTF-8 字节`;

    const activeModels = state.models.filter(m => state.enabled.has(m.key));
    if (!activeModels.length) {
      resultsList.innerHTML = '<div class="tok-card"><p class="tok-empty-tip">请至少在上方勾选 1 个官方模型词典。</p></div>';
      return;
    }

    // 计算所有已加载模型的结果，找出最少 Token 冠军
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
      if (!ready) {
        return `<article class="tok-card" data-model="${esc(m.key)}">
          <div class="tok-card-h">
            <div class="tok-card-title"><h3>${esc(m.name)}</h3><span class="tok-card-meta">${esc(m.encName)} · ${m.total.toLocaleString()} 词元</span></div>
            <div class="tok-card-stats"><span class="tok-tag loading">词表加载中 (${Math.round(m.gzBytes / 1024)} KB)…</span></div>
          </div>
        </article>`;
      }

      if (!text.length) {
        return `<article class="tok-card" data-model="${esc(m.key)}">
          <div class="tok-card-h">
            <div class="tok-card-title"><h3>${esc(m.name)}</h3><span class="tok-card-meta">${esc(m.encName)} · ${m.total.toLocaleString()} 词元</span></div>
            <div class="tok-card-stats"><span class="tok-count">0<small>tokens</small></span></div>
          </div>
          <p class="tok-empty-tip">在上方输入框敲入文字，实时查看分词结果。</p>
        </article>`;
      }

      const brokenN = tokens.filter(t => t.broken).length;
      const multiN = tokens.filter(t => t.isZhMulti).length;
      const isBest = tokens.length === minCount && computed.filter(c => c.ready).length > 1;

      let bodyHtml;
      if (state.viewMode === 'inline') {
        bodyHtml = `<div class="tok-inline">${tokens.map(t => {
          const ci = t.idx % 6;
          if (t.broken) {
            const label = t.charGroup ? `${t.charGroup}[${t.groupPos}/${t.groupTotal}]` : t.hex;
            return `<span class="tok-span is-broken" data-ti="${t.idx}" title="ID ${t.id} · 碎字节 ${t.hex}">${esc(label)}</span>`;
          }
          return `<span class="tok-span tc-${ci} ${t.isZhMulti ? 'is-multi' : ''}" data-ti="${t.idx}" title="ID ${t.id}${t.isZhMulti ? ' · 多字整词' : ''} · ${t.hex}">${formatVisible(t.dec, true)}</span>`;
        }).join('')}</div>`;
      } else {
        bodyHtml = `<div class="tok-blocks">${tokens.map(t => {
          const ci = t.idx % 6;
          if (t.broken) {
            const hint = t.charGroup ? `${esc(t.charGroup)} ${t.groupPos}/${t.groupTotal}` : '碎字节';
            return `<div class="tok-blk is-broken" data-ti="${t.idx}">
              <div class="tok-blk-top"><span class="tok-blk-txt">${hint}</span></div>
              <div class="tok-blk-sub">${state.showIds ? '#' + t.id + ' · ' : ''}${esc(t.hex)}</div>
            </div>`;
          }
          const subParts = [];
          if (state.showIds) subParts.push('#' + t.id);
          if (state.showBytes) subParts.push(t.hex);
          return `<div class="tok-blk tc-${ci} ${t.isZhMulti ? 'is-multi' : ''}" data-ti="${t.idx}">
            <div class="tok-blk-top">
              <span class="tok-blk-txt">${formatVisible(t.dec, false)}</span>
              ${t.isZhMulti ? '<span class="tok-multi-badge">整词</span>' : ''}
            </div>
            ${subParts.length ? `<div class="tok-blk-sub">${esc(subParts.join(' · '))}</div>` : ''}
          </div>`;
        }).join('')}</div>`;
      }

      const idsHtml = state.showIds ? `
        <div class="tok-ids-row">
          <div class="tok-ids">${tokens.map((t, i) =>
            `<span class="tok-id-chip ${t.broken ? 'is-broken' : ''}" data-ti="${t.idx}">${t.id}</span>${i < tokens.length - 1 ? ',' : ''}`
          ).join('')}</div>
          <button type="button" class="tok-copy-btn" data-copy-ids="${esc(tokens.map(t => t.id).join(', '))}">复制 ID</button>
        </div>` : '';

      return `<article class="tok-card" data-model="${esc(m.key)}">
        <div class="tok-card-h">
          <div class="tok-card-title">
            <h3>${esc(m.name)}</h3>
            <span class="tok-card-meta">${esc(m.encName)} · ${m.total.toLocaleString()} 词元 · ${m.year}</span>
          </div>
          <div class="tok-card-stats">
            ${isBest ? '<span class="tok-tag best">最省</span>' : ''}
            ${multiN ? `<span class="tok-tag multi">${multiN} 整词</span>` : ''}
            ${brokenN ? `<span class="tok-tag broken">${brokenN} 碎字节</span>` : ''}
            <span class="tok-count">${tokens.length}<small>tokens</small></span>
          </div>
        </div>
        ${bodyHtml}
        ${idsHtml}
      </article>`;
    }).join('');
  }

  function renderDist() {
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
          <small>总词表 ${m.total.toLocaleString()} · ${esc(m.encName)}</small>
        </div>
        <div class="tok-bar-stack" role="img" aria-label="${esc(m.name)}：英文 ${m.ascii_pct}%，中文 ${m.zh_pct}%，其他 ${m.other_pct}%">
          <div class="tok-seg-bar tok-seg-en" style="width:${enW.toFixed(2)}%">${m.ascii_pct >= 14 ? m.ascii_pct + '% 英' : ''}</div>
          <div class="tok-seg-bar tok-seg-zh" style="width:${zhW.toFixed(2)}%">${m.zh_pct >= 8 ? m.zh_pct + '% 中' : (m.zh_pct >= 3.2 ? m.zh_pct + '%' : '')}</div>
          <div class="tok-seg-bar tok-seg-ot" style="width:${otW.toFixed(2)}%">${m.other_pct >= 12 ? m.other_pct + '% 他' : ''}</div>
        </div>
        <div class="tok-dist-num">
          含中文 <span class="zh">${m.zh_cnt.toLocaleString()}</span> (${m.zh_pct}%)<br>
          多字整词 <span class="mu">${m.zh_multi_cnt.toLocaleString()}</span>
        </div>
      </div>`;
    }).join('');
  }

  function renderLookup() {
    if (!lookupFold.open) return;
    const q = dictQuery.value.trim();
    const multiOnly = dictMultiOnly.checked;

    // 1. 7 家词典精确整词命中状态
    if (q) {
      dictExactRow.innerHTML = state.models.map(m => {
        const vocab = state.vocabs.get(m.key);
        if (!vocab) return `<div class="tok-exact-item"><b>${esc(m.short)}</b><span>加载中…</span></div>`;
        const hit = BPE.lookupExact(vocab, q);
        return `<div class="tok-exact-item ${hit ? 'hit' : ''}">
          <b>${esc(m.short)}</b>
          <span>${hit ? '✓ 原生收录 #' + hit.id : '× 非单整词'}</span>
        </div>`;
      }).join('');
    } else {
      dictExactRow.innerHTML = '';
    }

    // 2. 左右两家词典词条检索
    const renderSide = (key, countEl, gridEl) => {
      const vocab = state.vocabs.get(key);
      if (!vocab) {
        countEl.textContent = '加载中…';
        gridEl.innerHTML = '<p class="tok-empty-tip">词典正在加载…</p>';
        return;
      }
      const hits = BPE.searchVocab(vocab, q, multiOnly, 60);
      countEl.textContent = hits.length >= 60 ? '显示前 60 条匹配' : `命中 ${hits.length} 条`;
      gridEl.innerHTML = hits.length
        ? hits.map(h => `<div class="tok-dict-cell"><b>${esc(h.dec)}</b><small>#${h.id}</small></div>`).join('')
        : `<p class="tok-empty-tip" style="grid-column:1/-1">未找到包含「${esc(q)}」的匹配词条。</p>`;
    };
    renderSide(selLeft.value, leftCount, leftGrid);
    renderSide(selRight.value, rightCount, rightGrid);
  }

  // ---------- 交互绑定 ----------
  tokInput.addEventListener('input', renderResults);

  $('sampleBar').addEventListener('click', e => {
    const btn = e.target.closest('[data-sample]');
    if (!btn) return;
    tokInput.value = btn.dataset.sample;
    tokInput.focus();
    renderResults();
  });

  $('clearInputBtn').addEventListener('click', () => {
    tokInput.value = '';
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

  // 双向悬停高亮 Token 块 <-> Token ID，以及点击复制 ID
  let hoveredCard = null;
  function clearHover() {
    if (!hoveredCard) return;
    hoveredCard.querySelectorAll('.is-hover').forEach(el => el.classList.remove('is-hover'));
    hoveredCard = null;
  }
  resultsList.addEventListener('pointerover', e => {
    const target = e.target.closest('[data-ti]');
    clearHover();
    if (!target) return;
    const card = target.closest('.tok-card');
    if (!card) return;
    hoveredCard = card;
    card.querySelectorAll(`[data-ti="${target.dataset.ti}"]`).forEach(el => el.classList.add('is-hover'));
  });
  resultsList.addEventListener('pointerleave', clearHover);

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

  lookupFold.addEventListener('toggle', renderLookup);
  dictQuery.addEventListener('input', renderLookup);
  dictMultiOnly.addEventListener('change', renderLookup);
  selLeft.addEventListener('change', renderLookup);
  selRight.addEventListener('change', renderLookup);

  // 点击子导航「词典反查」自动展开
  document.querySelectorAll('.snav-l a[href="#lookup"]').forEach(a => {
    a.addEventListener('click', () => { lookupFold.open = true; setTimeout(renderLookup, 30); });
  });

  // ---------- 启动加载 ----------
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
      selRight.value = 'deepseek';

      renderModelPicker();
      renderResults();
      renderDist();

      let loaded = 0;
      const total = meta.models.length;
      meta.models.forEach(m => {
        fetchGzipBytes(m.file)
          .then(u8 => {
            state.vocabs.set(m.key, BPE.parseBinaryVocab(u8, m.mode));
            loaded++;
            if (loaded === total) {
              loadStatus.textContent = `${total} 套官方词典已就绪 · 本地离线精确分词`;
              loadStatus.classList.add('ready');
            } else {
              loadStatus.textContent = `已就绪 ${loaded} / ${total} 套词典…`;
            }
            renderModelPicker();
            renderResults();
            if (lookupFold.open) renderLookup();
          })
          .catch(() => {
            loadStatus.textContent = `${m.short} 词表加载失败，请刷新重试`;
          });
      });
    })
    .catch(() => {
      resultsList.innerHTML = '<div class="tok-card"><p class="tok-empty-tip">词典配置加载失败，请刷新页面重试。</p></div>';
    });
})();
