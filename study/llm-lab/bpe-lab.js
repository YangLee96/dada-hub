// ===== 大模型基础课 · 第 1 课 Byte-Level BPE 交互引擎（3 步闭环版） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TE = new TextEncoder();
  const TD = new TextDecoder('utf-8', { fatal: false });

  // ==========================================================
  // 视图 ①：BPE 步进合体演示
  // ==========================================================
  let snapshots = [];
  let curStep = 0;
  let playTimer = null;

  function stopAuto() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
      const btn = $('btnPlay');
      if (btn) btn.textContent = '自动演示';
    }
  }

  function decodeBytes(bytes) {
    const s = TD.decode(new Uint8Array(bytes));
    if (s.includes('\uFFFD')) {
      return { text: bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' '), frag: true };
    }
    if (s === ' ') return { text: '␣', frag: false };
    return { text: s, frag: false };
  }

  function pairStats(ids) {
    const map = new Map();
    for (let i = 0; i < ids.length - 1; i++) {
      const k = ids[i] + ',' + ids[i + 1];
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }

  function mergeOnce(ids, a, b, newId) {
    const out = [];
    let i = 0;
    while (i < ids.length) {
      if (i < ids.length - 1 && ids[i] === a && ids[i + 1] === b) {
        out.push(newId);
        i += 2;
      } else {
        out.push(ids[i]);
        i += 1;
      }
    }
    return out;
  }

  function buildSnapshots(text) {
    stopAuto();
    const raw = Array.from(TE.encode(text || 'ababc'));
    const vocab = new Map();
    for (let i = 0; i < 256; i++) vocab.set(i, [i]);

    const snaps = [];
    let ids = raw.slice();
    const rules = [];
    let nextId = 256;

    while (true) {
      const stats = pairStats(ids);
      const ranked = [...stats.entries()]
        .map(([k, cnt]) => {
          const [a, b] = k.split(',').map(Number);
          return { a, b, cnt };
        })
        .sort((x, y) => y.cnt - x.cnt || x.a - y.a || x.b - y.b);

      const best = ranked.length && ranked[0].cnt >= 2 ? ranked[0] : null;
      snaps.push({
        ids: ids.slice(),
        ranked: ranked.slice(0, 6),
        best,
        nextId: best ? nextId : null,
        rules: rules.slice(),
        vocab: new Map(vocab),
        rawLen: raw.length
      });

      if (!best || rules.length >= 28) break;
      const mergedBytes = vocab.get(best.a).concat(vocab.get(best.b));
      vocab.set(nextId, mergedBytes);
      const dec = decodeBytes(mergedBytes);
      rules.push({
        step: rules.length + 1,
        a: best.a,
        b: best.b,
        id: nextId,
        label: dec.text,
        frag: dec.frag,
        cnt: best.cnt
      });
      ids = mergeOnce(ids, best.a, best.b, nextId);
      nextId++;
    }

    snapshots = snaps;
    curStep = 0;
    renderStep();
  }

  function renderStep() {
    const s = snapshots[curStep];
    if (!s) return;

    const ratio = (s.rawLen / Math.max(s.ids.length, 1)).toFixed(2);
    const pct = Math.max(6, Math.round((s.ids.length / Math.max(s.rawLen, 1)) * 100));
    $('compressFill').style.width = pct + '%';

    $('stageMetrics').innerHTML =
      `<span>第 <b>${curStep}</b> / ${snapshots.length - 1} 轮</span>` +
      `<span>${s.rawLen}B → <b>${s.ids.length}</b> Tok</span>` +
      `<span class="metric-ratio">${ratio}×</span>`;

    $('btnPrev').disabled = curStep === 0;
    $('btnNext').disabled = curStep >= snapshots.length - 1;

    if (s.best) {
      const mergedBytes = s.vocab.get(s.best.a).concat(s.vocab.get(s.best.b));
      const preview = decodeBytes(mergedBytes).text;
      $('stepHint').innerHTML =
        `本轮最高频相邻对 <b class="hl-pair">(#${s.best.a}, #${s.best.b})</b> 出现 <b>${s.best.cnt} 次</b>` +
        ` → 点「下一步」合并为 <b class="hl-new">#${s.nextId} [${esc(preview)}]</b>`;
    } else {
      $('stepHint').innerHTML = `✅ 没有出现 ≥ 2 次的相邻对，合并完成（共压缩 ${ratio}×）`;
    }

    // 标出本轮不重叠命中的左右两块
    const hitLeft = new Set();
    const hitRight = new Set();
    if (s.best) {
      let i = 0;
      while (i < s.ids.length - 1) {
        if (s.ids[i] === s.best.a && s.ids[i + 1] === s.best.b) {
          hitLeft.add(i);
          hitRight.add(i + 1);
          i += 2;
        } else {
          i += 1;
        }
      }
    }

    const latestId = s.rules.length ? s.rules[s.rules.length - 1].id : -1;
    $('tokenStrip').innerHTML = s.ids.map((id, idx) => {
      const d = decodeBytes(s.vocab.get(id));
      const cls = ['tok-box'];
      if (d.frag) cls.push('is-frag');
      else if (id >= 256) cls.push('is-merged');
      if (id === latestId) cls.push('is-new');
      if (hitLeft.has(idx) || hitRight.has(idx)) cls.push('is-hit');
      const linkBadge = hitLeft.has(idx) ? '<span class="tok-pair-link" aria-hidden="true">+</span>' : '';
      return `<div class="${cls.join(' ')}">${linkBadge}<span class="tok-txt">${esc(d.text)}</span><span class="tok-id">#${id}</span></div>`;
    }).join('');

    // 相邻对频次柱状图
    const maxCnt = s.ranked.length ? s.ranked[0].cnt : 1;
    if (!s.ranked.length) {
      $('pairBars').innerHTML = '<div class="empty-hint">序列仅剩 1 个 Token，没有相邻对。</div>';
    } else {
      $('pairBars').innerHTML = s.ranked.map((r, idx) => {
        const la = decodeBytes(s.vocab.get(r.a)).text;
        const lb = decodeBytes(s.vocab.get(r.b)).text;
        const w = Math.max(8, Math.round((r.cnt / maxCnt) * 100));
        const top = idx === 0 && r.cnt >= 2 ? ' is-top' : '';
        return `<div class="pair-row${top}">
          <span class="pair-lbl" title="(#${r.a}, #${r.b})">[${esc(la)} + ${esc(lb)}]</span>
          <div class="pair-track"><div class="pair-fill" style="width:${w}%"></div></div>
          <span class="pair-cnt">${r.cnt} 次</span>
        </div>`;
      }).join('');
    }

    // 合并规则列表（支持点击任意规则跳到对应轮次）
    $('rulesCount').textContent = `${s.rules.length} 条规则 · 点击可跳回该轮`;
    if (!s.rules.length) {
      $('rulesList').innerHTML = '<div class="empty-hint">尚未合并，全部为 0~255 基础 UTF-8 字节。</div>';
    } else {
      $('rulesList').innerHTML = s.rules.map((r, i) => {
        const cls = i === s.rules.length - 1 ? 'rule-pill latest' : 'rule-pill';
        return `<button type="button" class="${cls}" data-jump="${r.step}">(${r.a},${r.b})→<b>#${r.id}</b> [${esc(r.label)}]</button>`;
      }).join('');
    }
  }

  $('rulesList').addEventListener('click', e => {
    const b = e.target.closest('[data-jump]');
    if (!b) return;
    stopAuto();
    curStep = Number(b.dataset.jump);
    renderStep();
  });

  $('btnNext').addEventListener('click', () => {
    stopAuto();
    if (curStep < snapshots.length - 1) { curStep++; renderStep(); }
  });
  $('btnPrev').addEventListener('click', () => {
    stopAuto();
    if (curStep > 0) { curStep--; renderStep(); }
  });
  $('btnReset').addEventListener('click', () => {
    stopAuto();
    curStep = 0;
    renderStep();
  });
  $('btnPlay').addEventListener('click', () => {
    if (playTimer) { stopAuto(); return; }
    if (curStep >= snapshots.length - 1) curStep = 0;
    renderStep();
    $('btnPlay').textContent = '暂停';
    playTimer = setInterval(() => {
      if (curStep < snapshots.length - 1) {
        curStep++;
        renderStep();
      } else {
        stopAuto();
      }
    }, 850);
  });

  const bpeInput = $('bpeInput');
  const presetBtns = document.querySelectorAll('[data-sub-panel="step"] .lab-chip');
  presetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      presetBtns.forEach(x => x.classList.toggle('on', x === btn));
      bpeInput.value = btn.dataset.preset;
      buildSnapshots(btn.dataset.preset);
    });
  });
  bpeInput.addEventListener('input', () => {
    presetBtns.forEach(x => x.classList.remove('on'));
    if (bpeInput.value.trim().length >= 1) buildSnapshots(bpeInput.value);
  });

  $('toggleNoteBtn').addEventListener('click', () => {
    const drawer = $('noteDrawer');
    const open = drawer.hidden;
    drawer.hidden = !open;
    $('toggleNoteBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    $('toggleNoteBtn').textContent = open ? '收起 4 步核心对照 ▴' : '查看 4 步核心对照 ▾';
  });

  // ==========================================================
  // 视图 ②：编码顺序实验（按编号从小到大 vs 乱序卡死）
  // ==========================================================
  const ORDER_CASES = {
    abc: {
      rules: [
        { id: 256, expr: '(a, b) → ab', note: '最早学到' },
        { id: 257, expr: '(#256, c) → abc', note: '依赖 #256' },
        { id: 300, expr: '(b, c) → bc', note: '更晚学到' }
      ],
      good: [
        { title: '初始输入 "abc"', note: '同时命中 #256 与 #300，优先挑最小编号 #256', chips: [{ t: 'a (#97)', c: 'hi-warn' }, { t: 'b (#98)', c: 'hi-warn' }, { t: 'c (#99)', c: '' }] },
        { title: '第 1 步：应用 #256', note: '凑出 (#256, c)，刚好触发大积木 #257', chips: [{ t: 'ab (#256)', c: 'hi-ok' }, { t: 'c (#99)', c: 'hi-warn' }] },
        { title: '第 2 步：应用 #257', note: '✅ 压成 1 个整词，与训练时切法 100% 一致', chips: [{ t: 'abc (#257)', c: 'hi-ok' }] }
      ],
      bad: [
        { title: '初始输入 "abc"', note: '无视编号顺序，先合并大编号 #300', chips: [{ t: 'a (#97)', c: '' }, { t: 'b (#98)', c: 'hi-err' }, { t: 'c (#99)', c: 'hi-err' }] },
        { title: '第 1 步：强行应用 #300', note: '把 b 抢走了，#256 被彻底拆散', chips: [{ t: 'a (#97)', c: '' }, { t: 'bc (#300)', c: 'hi-err' }] },
        { title: '第 2 步：规则表无匹配', note: '❌ 字典里没有 (#97, #300)，永远合不出 #257！', chips: [{ t: 'a (#97)', c: 'hi-err' }, { t: 'bc (#300)', c: 'hi-err' }] }
      ]
    },
    zh: {
      rules: [
        { id: 256, expr: '(大, 模) → 大模', note: '第 1 步积木' },
        { id: 257, expr: '(#256, 型) → 大模型', note: '依赖 #256' },
        { id: 412, expr: '(模, 型) → 模型', note: '更晚学到' }
      ],
      good: [
        { title: '初始输入 "大模型"', note: '同时存在 #256 与 #412，优先选编号更小的 #256', chips: [{ t: '大', c: 'hi-warn' }, { t: '模', c: 'hi-warn' }, { t: '型', c: '' }] },
        { title: '第 1 步：应用 #256', note: '得到「大模」，紧接着命中 #257', chips: [{ t: '大模 (#256)', c: 'hi-ok' }, { t: '型', c: 'hi-warn' }] },
        { title: '第 2 步：应用 #257', note: '✅ 合并为 1 个整词「大模型」', chips: [{ t: '大模型 (#257)', c: 'hi-ok' }] }
      ],
      bad: [
        { title: '初始输入 "大模型"', note: '如果跳过 #411 先合后面的「模型」(#412)', chips: [{ t: '大', c: '' }, { t: '模', c: 'hi-err' }, { t: '型', c: 'hi-err' }] },
        { title: '第 1 步：应用 #412', note: '变成了「大」+「模型」两段', chips: [{ t: '大', c: '' }, { t: '模型 (#412)', c: 'hi-err' }] },
        { title: '第 2 步：无法继续合并', note: '❌ 没定义 (大, #412)，整词 #257 彻底失效！', chips: [{ t: '大', c: 'hi-err' }, { t: '模型 (#412)', c: 'hi-err' }] }
      ]
    }
  };

  let orderCaseKey = 'abc';
  let orderStep = 0;

  function renderOrder() {
    const data = ORDER_CASES[orderCaseKey];
    $('orderRulesBar').innerHTML = '<span>训练阶段按顺序学到的规则表：</span>' +
      data.rules.map(r => `<span class="rule-tag"><em>#${r.id}</em> ${esc(r.expr)} · ${esc(r.note)}</span>`).join('');

    $('orderStepText').innerHTML = `当前进度：<b>第 ${orderStep + 1} / 3 步</b>（点「同步推进一步」对比左右两列结果）`;
    $('orderPrev').disabled = orderStep === 0;
    $('orderNext').disabled = orderStep >= 2;

    const renderCol = list => list.map((st, idx) => {
      const cls = idx > orderStep ? 'order-step-row dim' : (idx === orderStep ? 'order-step-row cur' : 'order-step-row');
      return `<div class="${cls}">
        <div class="order-step-meta"><strong>${esc(st.title)}</strong><span>${esc(st.note)}</span></div>
        <div class="order-chips">${st.chips.map(ch => `<span class="o-chip ${ch.c}">${esc(ch.t)}</span>`).join('')}</div>
      </div>`;
    }).join('');

    $('orderGoodCol').innerHTML = renderCol(data.good);
    $('orderBadCol').innerHTML = renderCol(data.bad);
  }

  document.querySelectorAll('[data-case]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-case]').forEach(x => x.classList.toggle('on', x === btn));
      orderCaseKey = btn.dataset.case;
      orderStep = 0;
      renderOrder();
    });
  });
  $('orderNext').addEventListener('click', () => { if (orderStep < 2) { orderStep++; renderOrder(); } });
  $('orderPrev').addEventListener('click', () => { if (orderStep > 0) { orderStep--; renderOrder(); } });
  $('orderReset').addEventListener('click', () => { orderStep = 0; renderOrder(); });

  // ==========================================================
  // 视图 ③：词表大小权衡（滑块联动算力与显存）
  // ==========================================================
  const VOCAB_PROFILES = [
    { name: '纯 UTF-8 字节', short: '纯字节', vocab: 256, merges: '0 次', tokPer1kZh: 3000, verdict: '序列过长 · 算力爆炸', vCls: 'bad' },
    { name: '课堂迷你词表', short: '小练习 (336)', vocab: 336, merges: '80 次', tokPer1kZh: 2150, verdict: '仅作教学演示', vCls: 'warn' },
    { name: 'GPT-2 (r50k)', short: 'GPT-2', vocab: 50257, merges: '约 5 万次', tokPer1kZh: 1950, verdict: '中文词少 · 易碎字节', vCls: 'warn' },
    { name: 'Qwen2.5 / Qwen3', short: 'Qwen2.5', vocab: 151936, merges: '约 15.1 万次', tokPer1kZh: 640, verdict: '中英文平衡', vCls: '' },
    { name: 'Gemma 2 (256K)', short: 'Gemma 2', vocab: 256000, merges: '约 25.5 万次', tokPer1kZh: 590, verdict: '小模型词表显存偏重', vCls: 'warn' }
  ];

  function renderTradeoff(idx) {
    const p = VOCAB_PROFILES[idx];
    document.querySelectorAll('[data-vocab]').forEach(b => b.classList.toggle('on', Number(b.dataset.vocab) === idx));
    $('vocabSlider').value = String(idx);
    $('vocabLabel').textContent = `${p.vocab.toLocaleString('en-US')}（${p.name} · 合并 ${p.merges}）`;
    const vh = $('vocabVerdict');
    vh.textContent = p.verdict;
    vh.className = 'slider-hint' + (p.vCls ? ' ' + p.vCls : '');

    // 注意力相对算力 O(N^2)，以 Qwen2.5 (640 tokens) 为 1.0x 基准
    const attnRel = Math.pow(p.tokPer1kZh / 640, 2);
    // Qwen2.5-0.5B d_model=896, BF16 (2 bytes/param), weight tying
    const embMB = (p.vocab * 896 * 2) / (1024 * 1024);
    const totalParamsM = 358 + (p.vocab * 896) / 1e6;
    const embShare = ((p.vocab * 896) / 1e6 / totalParamsM) * 100;

    $('tradeKpis').innerHTML = `
      <div class="kpi-card">
        <span>1,000 个汉字切出 Token 数</span>
        <b>${p.tokPer1kZh.toLocaleString('en-US')}</b>
        <small>平均每汉字 ${(p.tokPer1kZh / 1000).toFixed(2)} Token</small>
      </div>
      <div class="kpi-card">
        <span>注意力相对算力 O(N²)</span>
        <b>${attnRel.toFixed(1)}×</b>
        <small>以 Qwen2.5 为 1.0× 基准</small>
      </div>
      <div class="kpi-card">
        <span>0.5B 模型词表层显存 (BF16)</span>
        <b>${embMB.toFixed(1)} MB</b>
        <small>占全模型参数约 ${embShare.toFixed(1)}%</small>
      </div>`;

    // 原生 SVG 柱状对比图（5 档序列长度）
    const W = 520, H = 195, padL = 94, padR = 54, rowH = 32;
    const maxTok = 3000;
    const bars = VOCAB_PROFILES.map((item, i) => {
      const y = 14 + i * rowH;
      const bw = Math.max(8, Math.round((item.tokPer1kZh / maxTok) * (W - padL - padR)));
      const active = i === idx;
      const fill = active ? '#ffd60a' : '#2997ff';
      const op = active ? '1' : '0.45';
      const txtCol = active ? '#f5f5f7' : '#a1a1a6';
      return `<g>
        <text x="${padL - 10}" y="${y + 15}" text-anchor="end" font-size="12" font-weight="${active ? 700 : 500}" fill="${txtCol}">${esc(item.short)}</text>
        <rect x="${padL}" y="${y + 3}" width="${W - padL - padR}" height="16" rx="5" fill="rgba(255,255,255,0.06)"/>
        <rect x="${padL}" y="${y + 3}" width="${bw}" height="16" rx="5" fill="${fill}" fill-opacity="${op}"/>
        <text x="${padL + bw + 7}" y="${y + 15}" font-size="12" font-family="ui-monospace,monospace" font-weight="${active ? 700 : 500}" fill="${txtCol}">${item.tokPer1kZh}</text>
      </g>`;
    }).join('');
    $('tradeChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="不同词表规模下 1000 个汉字对应的 Token 数量对比">${bars}</svg>`;

    // 右栏词表显存对比
    const maxMB = (256000 * 896 * 2) / (1024 * 1024);
    $('embedChart').innerHTML = VOCAB_PROFILES.map((item, i) => {
      const mb = (item.vocab * 896 * 2) / (1024 * 1024);
      const pct = Math.max(2, (mb / maxMB) * 100);
      return `<div class="embed-row${i === idx ? ' cur' : ''}">
        <div class="embed-row-top"><span>${esc(item.name)}</span><b>${mb.toFixed(1)} MB</b></div>
        <div class="embed-track"><div class="embed-fill" style="width:${pct.toFixed(1)}%"></div></div>
      </div>`;
    }).join('');
  }

  $('vocabSlider').addEventListener('input', e => renderTradeoff(Number(e.target.value)));
  document.querySelectorAll('[data-vocab]').forEach(btn => {
    btn.addEventListener('click', () => renderTradeoff(Number(btn.dataset.vocab)));
  });

  // 初始化第 1 步直觉视图
  buildSnapshots('大模型大模型');
  renderOrder();
  renderTradeoff(3);

  // 接入统一 3 步闭环引擎（① 直觉演示 → ② 类 Notebook 实验台 → ③ 自测打卡）
  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'bpe',
      subTabs: ['step', 'order', 'tradeoff'],
      onStageChange: stage => { if (stage !== 'demo') stopAuto(); },
      colabUrl: colabBase + '01_bpe_tokenizer.ipynb',
      nextLesson: { href: '02-attention.html', label: '下一课：02 注意力与 RoPE →' },
      cells: [
        {
          title: '用例 1 · merge_ids 连续重复元素步进测试',
          hint: '切换下方步进值（i += 2 vs i += 1），测试输入 [5, 5, 5] 合并 (5, 5) 会发生什么',
          modes: [
            {
              label: 'i += 2（正确）',
              codeHtml:
                'def merge_ids(ids, pair, new_id):\n' +
                '    out, i = [], 0\n' +
                '    while i &lt; len(ids):\n' +
                '        if i &lt; len(ids) - 1 and (ids[i], ids[i+1]) == pair:\n' +
                '            out.append(new_id)\n' +
                '            <mark class="hl-ok">i += 2  # 跳过已合并的两个元素</mark>\n' +
                '        else:\n' +
                '            out.append(ids[i]); i += 1\n' +
                '    return out\n' +
                'assert merge_ids([5, 5, 5], (5, 5), 256) == [256, 5]',
              run: () => {
                const res = mergeOnce([5, 5, 5], 5, 5, 256);
                const pass = JSON.stringify(res) === JSON.stringify([256, 5]);
                return {
                  pass,
                  stdout: `输入: ids = [5, 5, 5], pair = (5, 5), new_id = 256\n输出: ${JSON.stringify(res)}\n期望: [256, 5]`,
                  explain: '前两个 5 合成 256 后指针跳 2 格指向第 3 个 5，绝不会重复消费中间那个 5。'
                };
              }
            },
            {
              label: 'i += 1（故意改坏）',
              codeHtml:
                'def merge_ids(ids, pair, new_id):\n' +
                '    out, i = [], 0\n' +
                '    while i &lt; len(ids):\n' +
                '        if i &lt; len(ids) - 1 and (ids[i], ids[i+1]) == pair:\n' +
                '            out.append(new_id)\n' +
                '            <mark class="hl-err">i += 1  # 错误：只跳 1 格，导致中间元素被算两次！</mark>\n' +
                '        else:\n' +
                '            out.append(ids[i]); i += 1\n' +
                '    return out\n' +
                'assert merge_ids([5, 5, 5], (5, 5), 256) == [256, 5]',
              run: () => {
                const ids = [5, 5, 5];
                const out = [];
                let i = 0;
                while (i < ids.length) {
                  if (i < ids.length - 1 && ids[i] === 5 && ids[i + 1] === 5) { out.push(256); i += 1; }
                  else { out.push(ids[i]); i += 1; }
                }
                return {
                  pass: false,
                  stdout: `输入: ids = [5, 5, 5], pair = (5, 5), new_id = 256\n输出: ${JSON.stringify(out)}\nAssertionError: 期望 [256, 5]，实际得到 ${JSON.stringify(out)}`,
                  explain: '下标只加 1 时，中间的 5 先和左边合了一次，下一轮又和右边合了一次，解包还原会平白多出一个 5，彻底破坏无损性！'
                };
              }
            }
          ]
        },
        {
          title: '用例 2 · encode 合并顺序（Rank 优先 vs 先合大编号）',
          hint: '规则表：{256:(a,b), 257:(256,c), 300:(b,c)}，对比编码 "abc" 的输出差异',
          modes: [
            {
              label: '最小 new_id 优先（正确）',
              codeHtml:
                'while len(ids) >= 2:\n' +
                '    stats = get_pair_stats(ids)\n' +
                '    <mark class="hl-ok">pair = min(stats, key=lambda p: merges.get(p, inf))</mark>\n' +
                '    if pair not in merges: break\n' +
                '    ids = merge_ids(ids, pair, merges[pair])\n' +
                'assert encode("abc") == [257]',
              run: () => {
                const merges = new Map([['97,98', 256], ['256,99', 257], ['98,99', 300]]);
                let ids = [97, 98, 99];
                const trace = [];
                while (ids.length >= 2) {
                  let bestK = null, bestRank = Infinity;
                  for (let i = 0; i < ids.length - 1; i++) {
                    const k = ids[i] + ',' + ids[i + 1];
                    const r = merges.has(k) ? merges.get(k) : Infinity;
                    if (r < bestRank) { bestRank = r; bestK = k; }
                  }
                  if (!bestK) break;
                  const [a, b] = bestK.split(',').map(Number);
                  ids = mergeOnce(ids, a, b, bestRank);
                  trace.push(`应用 #${bestRank} (${a},${b}) -> ${JSON.stringify(ids)}`);
                }
                return {
                  pass: JSON.stringify(ids) === '[257]',
                  stdout: trace.join('\n') + `\n最终输出: ${JSON.stringify(ids)} == [257]`,
                  explain: '先触发小编号 #256 合成 ab，才凑出了 #257 所需的 (256, 99)，顺利把整词压缩成 1 个 Token。'
                };
              }
            },
            {
              label: '最大 new_id 优先（故意改坏）',
              codeHtml:
                'while len(ids) >= 2:\n' +
                '    stats = get_pair_stats(ids)\n' +
                '    <mark class="hl-err">pair = max(stats, key=lambda p: merges.get(p, -1))</mark>\n' +
                '    if pair not in merges: break\n' +
                '    ids = merge_ids(ids, pair, merges[pair])\n' +
                'assert encode("abc") == [257]',
              run: () => {
                const merges = new Map([['97,98', 256], ['256,99', 257], ['98,99', 300]]);
                let ids = [97, 98, 99];
                const trace = [];
                while (ids.length >= 2) {
                  let bestK = null, bestRank = -1;
                  for (let i = 0; i < ids.length - 1; i++) {
                    const k = ids[i] + ',' + ids[i + 1];
                    const r = merges.has(k) ? merges.get(k) : -1;
                    if (r > bestRank) { bestRank = r; bestK = k; }
                  }
                  if (!bestK) break;
                  const [a, b] = bestK.split(',').map(Number);
                  ids = mergeOnce(ids, a, b, bestRank);
                  trace.push(`应用 #${bestRank} (${a},${b}) -> ${JSON.stringify(ids)}`);
                }
                return {
                  pass: false,
                  stdout: trace.join('\n') + `\nAssertionError: 期望 [257]，实际卡死在 ${JSON.stringify(ids)}`,
                  explain: '先合 #300 把中间的 b 抢走了，字典里没有 (97, 300)，编码提前终止，与训练切分彻底错位。'
                };
              }
            }
          ]
        },
        {
          title: '用例 3 · decode 遇到半个非法 UTF-8 字节的容错测试',
          hint: '模型采样偶尔会吐出单个残缺字节 [228]，切换 errors 策略看解码器会不会崩溃',
          modes: [
            {
              label: 'errors="replace"（安全）',
              codeHtml:
                'def decode(ids):\n' +
                '    raw = b"".join(vocab[i] for i in ids)\n' +
                '    <mark class="hl-ok">return raw.decode("utf-8", errors="replace")</mark>\n' +
                'out = decode([228])  # 仅半个汉字的孤立首字节',
              run: () => {
                const s = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array([228]));
                return {
                  pass: true,
                  stdout: `输入字节: [228] (0xE4，缺少后续 2 字节)\n安全返回: "${s}" (Unicode 替换符 U+FFFD，进程零崩溃)`,
                  explain: '流式输出逐 token 解码时常出现跨 token 拆开的多字节字符，replace 策略保证服务永不因半个汉字抛异常。'
                };
              }
            },
            {
              label: 'errors="strict"（故意改坏）',
              codeHtml:
                'def decode(ids):\n' +
                '    raw = b"".join(vocab[i] for i in ids)\n' +
                '    <mark class="hl-err">return raw.decode("utf-8", errors="strict")</mark>\n' +
                'out = decode([228])  # 仅半个汉字的孤立首字节',
              run: () => {
                let errMsg = '';
                try { new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array([228])); }
                catch (e) { errMsg = String(e); }
                return {
                  pass: false,
                  stdout: `输入字节: [228] (0xE4)\nUnicodeDecodeError: ${errMsg || 'invalid start byte 0xe4'}`,
                  explain: '严格模式下，只要模型生成一个不完整 UTF-8 字节就会直接抛出解码异常导致推理中断。'
                };
              }
            }
          ]
        }
      ],
      quizzes: [
        {
          q: '为什么现代大模型用 Byte-Level BPE，而不是直接按 UTF-8 字节或按整词切分？',
          options: [
            '兼顾 0~255 基础字节无损兜底（零 <UNK>），同时用高频合并压缩序列长度，降低 $O(N^2)$ 注意力开销',
            '因为 UTF-8 字节序列无法反向无损还原回中文汉字、标点和 Emoji',
            '因为 Byte-Level BPE 词表永远固定在 256 项以内，可以省掉 Embedding 层显存'
          ],
          answer: 0,
          explain: '0~255 基础字节保证全球任意字符 100% 无损覆盖，逐轮高频合并把常见词压成单 Token，避免按字节切分导致的 3× 序列膨胀。'
        },
        {
          q: '规则表含 256:(a,b)→ab、257:(256,c)→abc、300:(b,c)→bc，encode("abc") 为什么必须先合 #256？',
          options: [
            '因为 #256 对应的字符串字节长度总是大于 #300',
            '大编号规则依赖小编号产物；先合 #300 会拆散 (a,b)，导致 #257 永远无法触发且切分与训练错位',
            '因为词典数据结构只能按键从低到高顺序查表，无法随机访问 #300'
          ],
          answer: 1,
          explain: 'BPE 规则是一棵有先后依赖的合并树，encode 必须严格按训练时学到的 rank（最小 new_id）自底向上拼接。'
        },
        {
          q: '对序列 [5, 5, 5, 5, 5]（5 个连续 5）执行一次 (5, 5) → 256 合并，正确输出是什么？',
          options: [
            '[256, 256, 5]（从左到右不重叠匹配，每命中一次指针跳 2 格）',
            '[256, 256, 256, 256]（每次只前进 1 格，中间元素同时参与左右合并）',
            '[256, 5, 256]（优先合并两端元素，把多余的 5 留在序列正中间）'
          ],
          answer: 0,
          explain: '命中 (ids[i], ids[i+1]) 后必须 i += 2 跳过已消耗的两个位置；若只加 1 会重复消费中间元素，破坏无损还原。'
        },
        {
          q: 'Qwen2.5-0.5B 词表 $V = 151{,}936$、隐藏维 $d = 896$、BF16（2 B），仅输入 Embedding 矩阵占多少显存？',
          options: [
            '约 26 MB（在 0.5B 模型总参数里占比不到 5%）',
            '约 260 MB（$151{,}936 \\times 896 \\times 2\\,\\text{B}$，几乎占去 0.5B 模型一半参数）',
            '约 2.6 GB（因为 24 层 Transformer 每一层都需保存独立副本）'
          ],
          answer: 1,
          explain: '$151{,}936 \\times 896 \\times 2\\,\\text{B} \\approx 260\\,\\text{MB}$。因此 0.5B 小模型普遍启用 Weight Tying，让输入 Embedding 与输出 LM Head 共享同一份权重。'
        },
        {
          q: '流式生成时模型吐出孤立残缺字节 [228]（0xE4，某汉字首字节），生产级 decode 应如何处理？',
          options: [
            '立即丢弃该字节并强迫模型回退一步重新采样',
            '使用增量字节缓冲或 errors="replace"（输出 U+FFFD）安全兜底，绝不抛异常中断推理',
            '在末尾自动补两个 0x00 凑齐 3 字节后再按 UTF-8 解码'
          ],
          answer: 1,
          explain: '生僻汉字（3 字节）或 Emoji（4 字节）常跨多个 Token 输出，增量解码器需缓存残缺字节或容错替换，避免 UnicodeDecodeError 崩溃。'
        },
        {
          q: 'GPT-4 / Qwen2.5 跑 BPE 前为什么要先做正则预分词（按空格、标点、数字切块，禁止跨块合并）？',
          options: [
            '防止 "dog."、"dog,"、"dog!" 各占一个词表槽位，同时避免多位数字随机粘连破坏算术泛化',
            '因为 BPE 算法在底层无法统计 ASCII 空格（0x20）的相邻频次',
            '为了把每个英文单词强制补齐到 4 字节边界，方便 CPU 向量化读取'
          ],
          answer: 0,
          explain: '正则预分词阻止高频词与标点无序粘连浪费词表；Qwen2.5 还将数字按单个字符切开，显著提升模型处理多位数字运算的能力。'
        }
      ]
    });
    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'Byte-Level BPE', 'BPE', 'UTF-8', 'Token', 'UNK', 'ASCII',
        'Rank', 'Embedding', 'Weight Tying', 'LM Head', 'BF16'
      ], 'glossaryHost');
    }
  }
})();
