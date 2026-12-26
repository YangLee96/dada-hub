// ===== 大模型基础 · 置顶真实 24 层前向推理监视器 + 课程总览目录 =====
(function () {
  // 兼容旧链接：直接访问旧锚点时无缝跳至第 1 课
  function checkLegacyHash() {
    const legacy = location.hash.replace('#', '');
    if (legacy === 'step' || legacy === 'order' || legacy === 'tradeoff') {
      location.replace('01-bpe.html#' + legacy);
      return true;
    }
    return false;
  }
  if (checkLegacyHash()) return;
  window.addEventListener('hashchange', checkLegacyHash);

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtSigned = (v, d = 2) => (v >= 0 ? '+' : '') + Number(v).toFixed(d);
  const fmtVec = arr => '[' + arr.map(v => fmtSigned(v, 2)).join(', ') + ', …]';

  // ==========================================================
  // 1. 置顶交互前向流程 + 真实 Qwen2.5-0.5B 24 层数值循环计算
  // ==========================================================
  const TRACES = window.QWEN_TRACE || {};
  let traceKey = TRACES.weather ? 'weather' : Object.keys(TRACES)[0];
  let curLayer = 24; // 1..24
  let pipeIdx = 0;   // 0..7
  let pipePlaying = false;
  let pipeTimer = null;
  let layerAnimTimer = null;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function curTrace() {
    return TRACES[traceKey] || null;
  }

  function buildSteps(tr) {
    const T = tr.ids.length;
    const lastTok = tr.toks[T - 1];
    const l1 = tr.layers[0];
    const lCur = tr.layers[curLayer - 1];
    const l24 = tr.layers[23];
    const topStr = l24.top3.map(([w, p]) => `"${w}" ${p}%`).join(' · ');
    return [
      {
        node: 0, sub: -1, layerPill: '重复 × 24 层', gen: tr.text,
        title: '第 1 站 · BPE（字节对编码）分词：把文字压成整数 ID',
        io: `"${tr.text}"  →  ${JSON.stringify(tr.toks)}  →  [${tr.ids.join(', ')}]`,
        desc: '模型不认识汉字，先按 Qwen2.5 官方 151,936 词表把文字切分为整数 Token ID，此时只是编号，尚无语义。',
        cta: { text: '打开 01 BPE Demo ›', href: '01-bpe.html' }
      },
      {
        node: 1, sub: -1, layerPill: '重复 × 24 层', gen: tr.text,
        title: '第 2 站 · 词嵌入（Embedding）查表：每个 ID 领一条 896 维向量',
        io: `[${tr.ids.join(', ')}]  →  形状 [${T}, 896]，末词 "${lastTok}" 前 4 维 = ${fmtVec(tr.emb4)}（RMS = ${tr.embR.toFixed(3)}）`,
        desc: `用每个编号查 Embedding 矩阵得到 896 维浮点向量。接下来跑完 24 层，张量形状始终保持 [${T}, 896]。`,
        cta: null
      },
      {
        node: 2, sub: 0, layerPill: `第 ${curLayer} / 24 层`, gen: tr.text,
        title: `第 3 站 · 第 ${curLayer} 层 ① Attn 前 RMSNorm（均方根层归一化）`,
        io: `h_in RMS=${lCur.inR.toFixed(3)} → 归一化后 n1 前 4 维 = ${fmtVec(lCur.n14)}（RMS = ${lCur.n1R.toFixed(3)}）`,
        desc: '连乘 24 层极易数值爆炸或消失，进入注意力计算前先按均方根统一向量量纲，保证数值稳定。',
        cta: { text: '打开 RMSNorm Demo ›', href: '02-attention.html#norm' }
      },
      {
        node: 2, sub: 1, layerPill: `第 ${curLayer} / 24 层`, gen: tr.text,
        title: `第 3 站 · 第 ${curLayer} 层 ② RoPE + GQA 注意力 + Residual 残差相加`,
        io: `h_mid[0] = ${fmtSigned(lCur.in4[0])} + (${fmtSigned(lCur.da4[0])}) = ${fmtSigned(lCur.mid4[0])}（Δ_attn RMS=${lCur.daR.toFixed(3)}）`,
        desc: `全模型唯一让词与词交流的步骤：末词 "${lastTok}" 回头按权重吸收前文信息，增量 Δ_attn 直接加回原输入 h_in。`,
        cta: { text: '打开 RoPE / GQA Demo ›', href: '02-attention.html#gqa' }
      },
      {
        node: 2, sub: 2, layerPill: `第 ${curLayer} / 24 层`, gen: tr.text,
        title: `第 3 站 · 第 ${curLayer} 层 ③ MLP 前 RMSNorm（前馈前二次归一化）`,
        io: `h_mid RMS=${lCur.midR.toFixed(3)} → 归一化后 n2 前 4 维 = ${fmtVec(lCur.n24)}（RMS = ${lCur.n2R.toFixed(3)}）`,
        desc: '注意力加完残差后，再次整理幅度，准备送进每个词独立计算的 SwiGLU 多层感知机。',
        cta: null
      },
      {
        node: 2, sub: 3, layerPill: `第 ${curLayer} / 24 层`, gen: tr.text,
        title: `第 3 站 · 第 ${curLayer} 层 ④ SwiGLU 前馈 + Residual → 喂入下一层`,
        io: `h_out[0] = ${fmtSigned(lCur.mid4[0])} + (${fmtSigned(lCur.dm4[0])}) = ${fmtSigned(lCur.out4[0])}（从 L1 RMS=${l1.inR.toFixed(3)} 累积至 L${curLayer} RMS=${lCur.outR.toFixed(3)}）`,
        desc: 'SwiGLU 把 896 维升维到 4864 维提取参数记忆再降回 896 维；本层输出 h_out 原封不动作为下一层输入，首尾串联重复 24 遍。',
        cta: null
      },
      {
        node: 3, sub: -1, layerPill: '24 层完成', gen: tr.text,
        title: '第 4 站 · Final Norm + LM Head 词表打分（151,936 选 1）',
        io: `第 24 层输出 [896] × 词表矩阵 [896, 151936] → Softmax Top-3：${topStr}`,
        desc: `末词 "${lastTok}" 已融合整句全部语义，与词表矩阵相乘并经 Softmax 算出全部 15 万候选词概率。`,
        cta: null
      },
      {
        node: 4, sub: -1, layerPill: '↺ 下一轮', gen: `${tr.text} → ${tr.target}`,
        title: '第 5 站 · 采样吐出 1 个词 + 回环续写（KV Cache 加速）',
        io: `输出 "${tr.target}" (${l24.tp.toFixed(1)}%) → 拼成 "${tr.text}${tr.target}" 喂回第 1 站循环吐下一字，直到 EOS 结束符`,
        desc: '大模型写一整段话，就是把第 1~5 站循环几十上百次；推理时把历史 K/V 放进 KV Cache 即可免重算旧词。',
        cta: null
      }
    ];
  }

  function layerInsight(tr, l) {
    const L = tr.layers[l - 1];
    if (l <= 6) {
      return `<b>浅层（L1–L6）</b>：刚接过词嵌入（RMS 从 ${tr.embR.toFixed(3)} 抬升到 ${L.outR.toFixed(3)}），正在建立字面搭配与局部语法，此时提前猜词（Logit Lens）还很散乱，目标词 "${esc(tr.target)}" 概率仅 ${L.tp.toFixed(1)}%。`;
    }
    if (l <= 18) {
      return `<b>中层（L7–L18）</b>：连续 Attention 与 SwiGLU 在做跨词语义与概念路由（甚至会先浮现英文或符号概念），残差流能量稳步累积到 RMS=${L.outR.toFixed(3)}。`;
    }
    if (l < 24) {
      return `<b>深层收敛（L19–L23）</b>：语义开始映射回中文词表空间，SwiGLU 增量（Δ_mlp RMS=${L.dmR.toFixed(3)}）显著放大，目标词 "${esc(tr.target)}" 概率已跃升至 <b>${L.tp.toFixed(1)}%</b>。`;
    }
    return `<b>最终第 24 层（L24）</b>：末层 SwiGLU 猛拉 Δ_mlp（RMS=${L.dmR.toFixed(3)}）一锤定音，将 "${esc(tr.target)}" 的概率推上 <b>${L.tp.toFixed(1)}%</b>，直接送入第 4 站输出。`;
  }

  function renderLayerCalc() {
    const tr = curTrace();
    if (!tr) return;
    const L = tr.layers[curLayer - 1];
    const lastTok = tr.toks[tr.toks.length - 1];
    const activeSub = (pipeIdx >= 2 && pipeIdx <= 5) ? (pipeIdx - 2) : -1;

    // 同步 5 站节点上的真实数字标签
    const io0 = document.getElementById('pIo0');
    const io1 = document.getElementById('pIo1');
    const io3 = document.getElementById('pIo3');
    const io4 = document.getElementById('pIo4');
    if (io0) io0.textContent = '[' + tr.ids.join(', ') + ']';
    if (io1) io1.textContent = `[${tr.ids.length}, 896]`;
    if (io3) io3.textContent = `"${tr.target}" ${tr.layers[23].tp.toFixed(1)}%`;
    if (io4) io4.textContent = `+ "${tr.target}" ↺`;

    const badge = document.getElementById('lcLayerBadge');
    if (badge) badge.textContent = `Layer ${curLayer} / 24`;
    const sub = document.getElementById('lcTokSub');
    if (sub) sub.textContent = `追踪末词 "${lastTok}"（896 维前 4 维真实 Qwen2.5-0.5B 浮点数值）`;
    const slider = document.getElementById('lcSlider');
    if (slider && Number(slider.value) !== curLayer) slider.value = String(curLayer);
    const tpEl = document.getElementById('lcTargetProb');
    if (tpEl) tpEl.textContent = `第 ${curLayer} 层猜 "${tr.target}" 概率：${L.tp.toFixed(1)}%`;

    // 24 根迷你柱状图（高度映射目标词真实概率）
    const spark = document.getElementById('lcSpark');
    if (spark) {
      const maxP = Math.max(10, ...tr.layers.map(x => x.tp));
      spark.innerHTML = tr.layers.map(item => {
        const hPct = Math.max(10, Math.round((item.tp / maxP) * 100));
        const on = item.l === curLayer ? ' on' : '';
        return `<button type="button" class="lc-bar-btn${on}" data-lbtn="${item.l}" title="第 ${item.l} 层 · 目标词 ${esc(tr.target)} 概率 ${item.tp}%">
          <span class="lc-bar-col" style="height:${hPct}%"></span>
          <span class="lc-bar-lbl">${item.l === 1 || item.l === 12 || item.l === 24 || item.l === curLayer ? item.l : ''}</span>
        </button>`;
      }).join('');
    }

    // 左栏：本层真实 4 步向量与残差加法流
    const flow = document.getElementById('lcFlow');
    if (flow) {
      const fromLbl = curLayer === 1 ? '← 来自词嵌入查表' : `← 原样接自 Layer ${curLayer - 1} 的 h_out`;
      const toLbl = curLayer === 24 ? '→ 送入 Final Norm + LM Head' : `→ 原样喂给 Layer ${curLayer + 1} 的 h_in`;
      const awChips = tr.toks.map((tk, i) => `<span class="lc-aw-chip">"${esc(tk)}" <b>${L.aw[i].toFixed(1)}%</b></span>`).join('');

      flow.innerHTML = `
        <div class="lc-row">
          <div class="lc-k"><span>输入 h_in</span><small>${fromLbl}</small></div>
          <div class="lc-v"><span class="lc-line">${fmtVec(L.in4)}</span></div>
          <div class="lc-rms">RMS ${L.inR.toFixed(2)}</div>
        </div>
        <div class="lc-row${activeSub === 0 ? ' is-lit' : ''}">
          <div class="lc-k"><span>① Attn 前 RMSNorm</span><small>均方根归一化</small></div>
          <div class="lc-v"><span class="lc-line">${fmtVec(L.n14)}</span></div>
          <div class="lc-rms">RMS ${L.n1R.toFixed(2)}</div>
        </div>
        <div class="lc-row${activeSub === 1 ? ' is-lit' : ''}">
          <div class="lc-k"><span>② RoPE + GQA (+残差)</span><small>h_mid = h_in + Δ_attn</small></div>
          <div class="lc-v">
            <span class="lc-line"><i class="lc-tag">Δ</i> <span class="lc-delta">${fmtVec(L.da4)}</span></span>
            <span class="lc-line"><i class="lc-tag">=</i> <span class="lc-res">${fmtVec(L.mid4)}</span></span>
          </div>
          <div class="lc-rms">RMS ${L.midR.toFixed(2)}</div>
          <div class="lc-aw-bar"><span>本层 14 头平均注意力（末词 "${esc(lastTok)}" 看向）：</span>${awChips}</div>
        </div>
        <div class="lc-row${activeSub === 2 ? ' is-lit' : ''}">
          <div class="lc-k"><span>③ MLP 前 RMSNorm</span><small>二次均方根归一化</small></div>
          <div class="lc-v"><span class="lc-line">${fmtVec(L.n24)}</span></div>
          <div class="lc-rms">RMS ${L.n2R.toFixed(2)}</div>
        </div>
        <div class="lc-row is-out${activeSub === 3 ? ' is-lit' : ''}">
          <div class="lc-k"><span>④ SwiGLU (+残差) → h_out</span><small>${toLbl}</small></div>
          <div class="lc-v">
            <span class="lc-line"><i class="lc-tag">Δ</i> <span class="lc-delta">${fmtVec(L.dm4)}</span></span>
            <span class="lc-line"><i class="lc-tag">=</i> <span class="lc-res">${fmtVec(L.out4)}</span></span>
          </div>
          <div class="lc-rms">RMS ${L.outR.toFixed(2)}</div>
        </div>`;
    }

    // 右栏：第 L 层 Logit Lens 提前交卷 Top-3 概率
    const lens = document.getElementById('lcLens');
    if (lens) {
      lens.innerHTML = `
        <div class="lc-lens-head">
          <h3>第 ${curLayer} 层透视猜词（Logit Lens）</h3>
          <span>若只算到第 ${curLayer} 层提前交卷</span>
        </div>
        <div class="lc-top3">
          ${L.top3.map(([w, p], idx) => {
            const hit = w === tr.target ? ' is-hit' : '';
            const width = Math.max(3, Math.min(100, p));
            return `<div class="lc-cand${hit}">
              <span class="lc-cand-tok">#${idx + 1} "${esc(w)}"</span>
              <div class="lc-cand-track"><div class="lc-cand-fill" style="width:${width}%"></div></div>
              <span class="lc-cand-pct">${p.toFixed(1)}%</span>
            </div>`;
          }).join('')}
        </div>
        <div class="lc-note">${layerInsight(tr, curLayer)}</div>`;
      if (window.LLM_KIT && window.LLM_KIT.decorateTerms) window.LLM_KIT.decorateTerms(lens);
    }
  }

  function renderPipe() {
    const tr = curTrace();
    if (!tr) return;
    const steps = buildSteps(tr);
    const s = steps[pipeIdx];
    document.querySelectorAll('[data-pnode]').forEach(el => {
      el.classList.toggle('active', Number(el.dataset.pnode) === s.node);
    });
    for (let k = 0; k < 4; k++) {
      const el = document.getElementById('psub' + k);
      if (el) el.classList.toggle('lit', k === s.sub);
    }
    const lp = document.getElementById('pipeLayerPill');
    if (lp) lp.textContent = s.layerPill;
    const gt = document.getElementById('pipeGenText');
    if (gt) gt.textContent = s.gen;

    const detail = document.getElementById('pipeDetail');
    if (detail) {
      const ctaHtml = s.cta ? `<a class="pipe-cta" href="${esc(s.cta.href)}">${esc(s.cta.text)}</a>` : '';
      detail.innerHTML = `
        <div class="pipe-detail-top">
          <strong>${esc(s.title)}</strong>
          <span class="pipe-step-num">步骤 ${pipeIdx + 1} / ${steps.length}</span>
        </div>
        <div class="pipe-detail-io">${esc(s.io)}</div>
        <div class="pipe-detail-bot">
          <span>${esc(s.desc)}</span>
          ${ctaHtml}
        </div>`;
      if (window.LLM_KIT && window.LLM_KIT.decorateTerms) window.LLM_KIT.decorateTerms(detail);
    }
    renderLayerCalc();
  }

  function stopLayerAnim() {
    if (layerAnimTimer) { clearInterval(layerAnimTimer); layerAnimTimer = null; }
    const btn = document.getElementById('lcRunAll');
    if (btn) btn.textContent = '▶ 跑完 24 层';
  }

  function stopPipe() {
    if (pipeTimer) { clearInterval(pipeTimer); pipeTimer = null; }
    pipePlaying = false;
    const btn = document.getElementById('pipeToggle');
    if (btn) btn.textContent = '播放';
  }

  function startPipe() {
    stopLayerAnim();
    if (pipeTimer) clearInterval(pipeTimer);
    pipePlaying = true;
    const btn = document.getElementById('pipeToggle');
    if (btn) btn.textContent = '暂停';
    pipeTimer = setInterval(() => {
      pipeIdx = (pipeIdx + 1) % 8;
      if (pipeIdx === 2) curLayer = 1;
      else if (pipeIdx === 5) curLayer = 24;
      renderPipe();
    }, 2600);
  }

  function jumpToLayer(l) {
    stopPipe();
    curLayer = Math.max(1, Math.min(24, Number(l)));
    if (pipeIdx < 2 || pipeIdx > 5) pipeIdx = 5;
    renderPipe();
  }

  // 24 层快速连播（从第 1 层一路真实跳到第 24 层）
  const runAllBtn = document.getElementById('lcRunAll');
  if (runAllBtn) {
    runAllBtn.addEventListener('click', () => {
      if (layerAnimTimer) { stopLayerAnim(); return; }
      stopPipe();
      curLayer = 1;
      pipeIdx = 5;
      runAllBtn.textContent = '⏸ 停止连播';
      renderPipe();
      layerAnimTimer = setInterval(() => {
        if (curLayer >= 24) { stopLayerAnim(); return; }
        curLayer += 1;
        renderPipe();
      }, 220);
    });
  }

  const lcSlider = document.getElementById('lcSlider');
  if (lcSlider) lcSlider.addEventListener('input', () => { stopLayerAnim(); jumpToLayer(lcSlider.value); });
  const lcPrev = document.getElementById('lcPrev');
  if (lcPrev) lcPrev.addEventListener('click', () => { stopLayerAnim(); jumpToLayer(curLayer > 1 ? curLayer - 1 : 24); });
  const lcNext = document.getElementById('lcNext');
  if (lcNext) lcNext.addEventListener('click', () => { stopLayerAnim(); jumpToLayer(curLayer < 24 ? curLayer + 1 : 1); });

  const sparkEl = document.getElementById('lcSpark');
  if (sparkEl) {
    sparkEl.addEventListener('click', e => {
      const b = e.target.closest('[data-lbtn]');
      if (!b) return;
      stopLayerAnim();
      jumpToLayer(Number(b.dataset.lbtn));
    });
  }

  document.querySelectorAll('[data-trace]').forEach(btn => {
    btn.addEventListener('click', () => {
      stopLayerAnim();
      stopPipe();
      traceKey = btn.dataset.trace;
      document.querySelectorAll('[data-trace]').forEach(x => x.classList.toggle('on', x === btn));
      curLayer = 24;
      pipeIdx = 5;
      renderPipe();
    });
  });

  const toggleBtn = document.getElementById('pipeToggle');
  if (toggleBtn) toggleBtn.addEventListener('click', () => (pipePlaying ? stopPipe() : startPipe()));
  const nextBtn = document.getElementById('pipeNext');
  if (nextBtn) nextBtn.addEventListener('click', () => {
    stopLayerAnim();
    stopPipe();
    pipeIdx = (pipeIdx + 1) % 8;
    if (pipeIdx === 2) curLayer = 1;
    else if (pipeIdx === 5) curLayer = 24;
    renderPipe();
  });

  document.querySelectorAll('[data-pnode]').forEach(el => {
    el.addEventListener('click', () => {
      stopLayerAnim();
      stopPipe();
      const targetNode = Number(el.dataset.pnode);
      if (targetNode === 2 && pipeIdx >= 2 && pipeIdx <= 5) {
        pipeIdx = pipeIdx < 5 ? pipeIdx + 1 : 2;
      } else {
        pipeIdx = targetNode === 0 ? 0 : (targetNode === 1 ? 1 : (targetNode === 2 ? 2 : (targetNode === 3 ? 6 : 7)));
      }
      renderPipe();
    });
  });

  pipeIdx = 5;
  curLayer = 24;
  renderPipe();
  if (!reducedMotion) stopPipe(); // 默认静止在第 24 层方便直接拖动与点击，想看全自动点「播放」或「跑完 24 层」

  // ==========================================================
  // 2. 课程总览目录渲染
  // ==========================================================
  const data = window.LLM_LAB;
  const host = document.getElementById('courseParts');
  if (!data || !host) return;

  let progress = {};
  try {
    const raw = localStorage.getItem('dada_llm_lab_progress_v1');
    if (raw) progress = JSON.parse(raw);
  } catch (_e) {}

  const allLessons = data.PARTS.flatMap(p => p.lessons);
  const liveCount = allLessons.filter(l => l.status === 'live').length;
  const doneCount = allLessons.filter(l => l.status === 'live' && progress[l.id] && progress[l.id].done).length;
  const statEl = document.getElementById('courseStats');
  if (statEl) {
    statEl.innerHTML = `<span>已上线 <b>${liveCount}</b> / ${allLessons.length}</span><span>已完成 <b>${doneCount}</b> / ${liveCount}</span>`;
  }

  function renderPart(part) {
    const cards = part.lessons.map(l => {
      const isLive = l.status === 'live';
      const isDone = isLive && progress[l.id] && progress[l.id].done;
      const tag = isDone ? 'tag-done' : (isLive ? 'tag-live' : 'tag-plan');
      const label = isDone ? '已完成' : (isLive ? '已上线' : '规划中');
      const body = `
        <div class="lesson-top">
          <span class="lesson-no">${esc(l.no)}</span>
          <span class="lesson-st ${tag}">${label}</span>
        </div>
        <h3>${esc(l.title)}</h3>
        <p>${esc(l.desc)}</p>
        <div class="lesson-views">${l.views.map(v => `<span>${esc(v)}</span>`).join('')}</div>
        ${isLive ? '<span class="lesson-go">Demo · Colab · Quiz ›</span>' : ''}`;
      return isLive
        ? `<a class="lesson-card is-live${isDone ? ' is-done' : ''}" href="${esc(l.href)}">${body}</a>`
        : `<div class="lesson-card is-plan" aria-disabled="true">${body}</div>`;
    }).join('');

    return `<section class="part-sec" id="${esc(part.id)}">
      <div class="part-head">
        <span class="part-code">${esc(part.code)}</span>
        <h2>${esc(part.title)}</h2>
        <span class="part-sub">${esc(part.sub)}</span>
      </div>
      <div class="lesson-grid">${cards}</div>
    </section>`;
  }

  function renderCourses(filterPart) {
    const list = filterPart === 'all' ? data.PARTS : data.PARTS.filter(p => p.id === filterPart);
    host.innerHTML = list.map(renderPart).join('');
  }

  const navLinks = document.querySelectorAll('.snav-l [data-part]');
  navLinks.forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      const target = a.dataset.part;
      navLinks.forEach(x => {
        const on = x === a;
        x.classList.toggle('on', on);
        if (on) x.setAttribute('aria-current', 'page');
        else x.removeAttribute('aria-current');
      });
      renderCourses(target);
    });
  });

  renderCourses('all');
  if (window.LLM_KIT && window.LLM_KIT.initGlossary) {
    window.LLM_KIT.initGlossary([
      'Byte-Level BPE', 'UTF-8', 'Token', 'Embedding', 'Transformer',
      'RMSNorm', 'RoPE', 'GQA', 'Attn', 'MLP', 'SwiGLU', 'Residual',
      'LM Head', 'Softmax', 'Logit Lens', 'Prefill', 'Decode', 'KV Cache',
      'EOS', 'LoRA', 'INT8', 'INT4', 'mmap', 'GEMV', 'SIMD', 'SFT', 'DPO', 'GRPO', 'KL', 'Critic'
    ], 'glossaryHost');
  }
})();
