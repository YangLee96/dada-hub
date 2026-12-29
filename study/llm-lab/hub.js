// ===== 大模型基础 · 整体流程（真实 24 层 Qwen2.5-0.5B 动态算式）+ 分板块目录 =====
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
  const tex = expr => (window.LLM_KIT && window.LLM_KIT.tex) ? window.LLM_KIT.tex(expr, false) : `<code>${esc(expr)}</code>`;
  const fmtSigned = (v, d = 2) => (v >= 0 ? '+' : '') + Number(v).toFixed(d);
  const fmtVec = arr => '[' + arr.map(v => fmtSigned(v, 2)).join(', ') + ', …]';

  // ==========================================================
  // 1. 置顶交互前向流程 + 真实 Qwen2.5-0.5B 24 层动态计算演示
  // ==========================================================
  const TRACES = window.QWEN_TRACE || {};
  let traceKey = TRACES.weather ? 'weather' : Object.keys(TRACES)[0];
  let curLayer = 24;   // 1..24
  let pipeIdx = 5;     // 0..7（默认聚焦 ④ FFN (SwiGLU)）
  let pipeOverview = false;
  let pipePlaying = false;
  let pipeTimer = null;
  let layerAnimTimer = null;

  // 单步微动画状态（step: 1..4 对应 ①..④，null 表示收起；beat: 0..2 当前亮灯拍）
  let openStep = null;
  let animBeat = 0;
  let stepAnimTimer = null;

  const curTrace = () => TRACES[traceKey] || null;

  function buildSteps(tr) {
    const T = tr.ids.length;
    const lastTok = tr.toks[T - 1];
    const lCur = tr.layers[curLayer - 1];
    const l24 = tr.layers[23];
    const topStr = l24.top3.map(([w, p]) => `"${w}" ${p}%`).join(' · ');
    return [
      {
        node: 0, sub: -1, layerPill: '重复 × 24 层', gen: tr.text,
        title: '第 1 站 · BPE 分词',
        io: `"${tr.text}" → ${JSON.stringify(tr.toks)} → [${tr.ids.join(', ')}]`,
        desc: '按 Qwen2.5 官方 151,936 词表把文字压成整数 Token ID。',
        cta: { text: '01 BPE Demo ›', href: '01-bpe.html' }
      },
      {
        node: 1, sub: -1, layerPill: '重复 × 24 层', gen: tr.text,
        title: '第 2 站 · Embedding 词嵌入查表',
        io: `[${tr.ids.join(', ')}] → [${T}, 896]，末词 "${lastTok}" = ${fmtVec(tr.emb4)}`,
        desc: `查表领取 896 维浮点向量，后续 24 层张量形状始终保持 [${T}, 896]。`,
        cta: null
      },
      {
        node: 2, sub: 0, layerPill: `第 ${curLayer} / 24 层`, gen: tr.text,
        title: `第 3 站 · Layer ${curLayer} ① Attn 前 RMSNorm`,
        io: `RMS = ${lCur.inR.toFixed(2)} → 归一化并乘 γ₁ → RMS = ${lCur.n1R.toFixed(2)}`,
        desc: '稳住向量能量，防止 24 层连乘爆炸或衰减。点下方 ① 右侧 ▶ 看逐拍算式。',
        cta: { text: 'RMSNorm Demo ›', href: '02-attention.html#norm' }
      },
      {
        node: 2, sub: 1, layerPill: `第 ${curLayer} / 24 层`, gen: tr.text,
        title: `第 3 站 · Layer ${curLayer} ② RoPE + GQA + Residual`,
        io: `${fmtSigned(lCur.in4[0])} + (${fmtSigned(lCur.da4[0])}) = ${fmtSigned(lCur.mid4[0])}`,
        desc: `末词 "${lastTok}" 按相位差回查前文，把增量加回输入。点下方 ② 右侧 ▶ 看动态过程。`,
        cta: { text: 'RoPE / GQA Demo ›', href: '02-attention.html#gqa' }
      },
      {
        node: 2, sub: 2, layerPill: `第 ${curLayer} / 24 层`, gen: tr.text,
        title: `第 3 站 · Layer ${curLayer} ③ FFN 前 RMSNorm`,
        io: `RMS = ${lCur.midR.toFixed(2)} → 归一化并乘 γ₂ → RMS = ${lCur.n2R.toFixed(2)}`,
        desc: '送进 FFN（前馈加工车间）前再稳一次幅度。点下方 ③ 右侧 ▶ 看逐拍算式。',
        cta: { text: '单层 19 算子解剖 ›', href: '#layer0' }
      },
      {
        node: 2, sub: 3, layerPill: `第 ${curLayer} / 24 层`, gen: tr.text,
        title: `第 3 站 · Layer ${curLayer} ④ FFN (SwiGLU) + Residual`,
        io: `${fmtSigned(lCur.mid4[0])} + (${fmtSigned(lCur.dm4[0])}) = ${fmtSigned(lCur.out4[0])}`,
        desc: '即前馈层 FFN/MLP：将 896 维扩到 4864 维做门控知识提取再压回 896，走残差高速路加回主干。',
        cta: { text: 'FFN (SwiGLU) Demo ›', href: '03-pretrain.html#swiglu' }
      },
      {
        node: 3, sub: -1, layerPill: '24 层完成', gen: tr.text,
        title: '第 4 站 · Final Norm + LM Head 词表打分',
        io: `[896] × [896, 151936] → Softmax Top-3：${topStr}`,
        desc: '末词与全词表做点积打分，经 Softmax 指数放大后选出概率最高词。',
        cta: null
      },
      {
        node: 4, sub: -1, layerPill: '↺ 下一轮', gen: `${tr.text} → ${tr.target}`,
        title: '第 5 站 · 吐出 1 词 + 回环（KV Cache 复用）',
        io: `输出 "${tr.target}" (${l24.tp.toFixed(1)}%) → 拼成 "${tr.text}${tr.target}" 进入下一轮`,
        desc: '整套 24 层每跑一圈只吐 1 个词；历史 K/V 进 KV Cache 免重算，直到 EOS。',
        cta: null
      }
    ];
  }

  /**
   * 为步骤 ①②③④ 生成 3 拍真实计算过程（以第 0 维真实 Qwen2.5-0.5B 浮点值演示，严丝合缝可心算）
   */
  function buildStepStages(step, tr, L) {
    const lastTok = tr.toks[tr.toks.length - 1];
    if (step === 1) {
      const unit0 = L.in4[0] / L.inR;
      return {
        title: `① Attn 前 RMSNorm · Layer ${L.l} 第 0 维实算`,
        stages: [
          { lbl: '1. 求均方根', eq: `\\operatorname{RMS}(H_{\\text{in}}) = \\sqrt{\\frac{1}{896}\\sum x_i^2 + \\epsilon} = \\textcolor{#ffd60a}{${L.inR.toFixed(3)}}` },
          { lbl: '2. 能量归一', eq: `\\frac{H_{\\text{in}}[0]}{\\operatorname{RMS}} = \\frac{${fmtSigned(L.in4[0], 3)}}{${L.inR.toFixed(3)}} = \\textcolor{#64d2ff}{${fmtSigned(unit0, 3)}}` },
          { lbl: '3. 乘权重 γ₁', eq: `${fmtSigned(unit0, 3)} \\times \\gamma_1[0]\\,(${L.g1[0].toFixed(3)}) = \\textcolor{#30d158}{${fmtSigned(L.n14[0], 3)}} = \\tilde{H}_1[0]` }
        ]
      };
    }
    if (step === 2) {
      const awExpr = tr.toks.map((tk, i) => `\\text{${tk.replace(/[\\{}_^$%#&~]/g, '')}}\\;${L.aw[i].toFixed(0)}\\%`).join(',\\;');
      return {
        title: `② RoPE + GQA + Residual · Layer ${L.l} 第 0 维实算`,
        stages: [
          { lbl: '1. 旋转匹配权重', eq: `\\alpha_{\\text{${lastTok.replace(/[\\{}_^$%#&~]/g, '')}}} = [${awExpr}]` },
          { lbl: '2. 融合 V 得增量', eq: `\\Delta_{\\text{attn}}[0] = \\left(\\sum \\alpha_j V_j\\right)W_O = \\textcolor{#ffd60a}{${fmtSigned(L.da4[0], 3)}}` },
          { lbl: '3. 残差相加', eq: `H_{\\text{mid}}[0] = ${fmtSigned(L.in4[0], 3)} + (${fmtSigned(L.da4[0], 3)}) = \\textcolor{#30d158}{${fmtSigned(L.mid4[0], 3)}}` }
        ]
      };
    }
    if (step === 3) {
      const unit0 = L.mid4[0] / L.midR;
      return {
        title: `③ FFN 前 RMSNorm · Layer ${L.l} 第 0 维实算`,
        stages: [
          { lbl: '1. 求均方根', eq: `\\operatorname{RMS}(H_{\\text{mid}}) = \\sqrt{\\frac{1}{896}\\sum x_i^2 + \\epsilon} = \\textcolor{#ffd60a}{${L.midR.toFixed(3)}}` },
          { lbl: '2. 能量归一', eq: `\\frac{H_{\\text{mid}}[0]}{\\operatorname{RMS}} = \\frac{${fmtSigned(L.mid4[0], 3)}}{${L.midR.toFixed(3)}} = \\textcolor{#64d2ff}{${fmtSigned(unit0, 3)}}` },
          { lbl: '3. 乘权重 γ₂', eq: `${fmtSigned(unit0, 3)} \\times \\gamma_2[0]\\,(${L.g2[0].toFixed(3)}) = \\textcolor{#30d158}{${fmtSigned(L.n24[0], 3)}} = \\tilde{H}_2[0]` }
        ]
      };
    }
    // step === 4: FFN (SwiGLU) + Residual
    const prod0 = L.gt[0] * L.up[0];
    return {
      title: `④ FFN (SwiGLU · 896→4864→896) + Residual · Layer ${L.l}`,
      stages: [
        { lbl: '1. 升维门控 × 内容', eq: `\\operatorname{SiLU}(W_g\\tilde{H}_2)[0] = \\textcolor{#ffd60a}{${fmtSigned(L.gt[0], 3)}},\\; (W_u\\tilde{H}_2)[0] = \\textcolor{#64d2ff}{${fmtSigned(L.up[0], 3)}}` },
        { lbl: '2. 门控放行 + 降维', eq: `\\text{gate}\\odot\\text{up} = ${fmtSigned(prod0, 3)} \\xrightarrow{W_{\\text{down}}} \\Delta_{\\text{mlp}}[0] = \\textcolor{#ffd60a}{${fmtSigned(L.dm4[0], 3)}}` },
        { lbl: '3. 残差输出', eq: `H_{\\text{out}}[0] = ${fmtSigned(L.mid4[0], 3)} + (${fmtSigned(L.dm4[0], 3)}) = \\textcolor{#30d158}{${fmtSigned(L.out4[0], 3)}}` }
      ]
    };
  }

  function renderStepAnimHtml(step, tr, L) {
    if (openStep !== step) return '';
    const cfg = buildStepStages(step, tr, L);
    return `
      <div class="lc-anim" data-anim-step="${step}">
        <div class="lc-anim-head">
          <span class="lc-anim-dots">
            ${[0, 1, 2].map(i => `<i class="lc-dot${i === animBeat ? ' on' : (i < animBeat ? ' done' : '')}"></i>`).join('')}
            <span>${esc(cfg.title)}</span>
          </span>
          <span class="lc-anim-acts">
            <button type="button" class="lc-mini-btn" data-replay="${step}">重播 ↻</button>
            <button type="button" class="lc-mini-btn" data-close-anim="1">收起</button>
          </span>
        </div>
        ${cfg.stages.map((st, i) => `
          <div class="lc-stage${i === animBeat ? ' is-cur' : (i < animBeat ? ' is-done' : '')}">
            <span class="lc-stage-lbl">${esc(st.lbl)}</span>
            <span class="lc-stage-eq">${tex(st.eq)}</span>
          </div>
        `).join('')}
      </div>`;
  }

  function stopStepAnim() {
    if (stepAnimTimer) { clearInterval(stepAnimTimer); stepAnimTimer = null; }
  }

  function playStepAnim(step) {
    stopPipe();
    stopLayerAnim();
    stopStepAnim();
    openStep = step;
    animBeat = 0;
    pipeIdx = step + 1; // 同步亮起 03 节点里的对应子步骤
    renderPipe();
    stepAnimTimer = setInterval(() => {
      if (animBeat >= 2) { stopStepAnim(); return; }
      animBeat += 1;
      renderLayerCalc();
    }, 850);
  }

  function layerInsight(tr, L) {
    const prev = L.l > 1 ? tr.layers[L.l - 2] : null;
    if (L.dz > 0) {
      const ratio = Math.exp(L.dz);
      const ratioTxt = ratio >= 100 ? `${ratio.toFixed(0)}×` : `${ratio.toFixed(1)}×`;
      const prevTxt = prev ? `较上层分差 ${fmtSigned(L.dz - prev.dz, 2)}，` : '';
      return `残差持续往 "${esc(tr.target)}" 方向叠加推力：${prevTxt}领先次优 <b>+${L.dz.toFixed(2)} 分</b>，经 Softmax 指数放大 <b>${ratioTxt}</b> → 概率跃升至 <b>${L.tp.toFixed(1)}%</b>。`;
    }
    if (L.l <= 6) {
      return `浅层刚建立字面与局部语法，"${esc(tr.target)}" 原始分还落后次优 ${L.dz.toFixed(2)} 分，向量仍在积累特征。`;
    }
    return `中层做跨词语义融合，残差能量升至 RMS=${L.outR.toFixed(2)}，尚未把 "${esc(tr.target)}" 推到第 1。`;
  }

  function renderLayerCalc() {
    const tr = curTrace();
    if (!tr) return;
    const L = tr.layers[curLayer - 1];
    const lastTok = tr.toks[tr.toks.length - 1];
    const activeSub = (pipeIdx >= 2 && pipeIdx <= 5) ? (pipeIdx - 2) : -1;

    // 同步 SVG 几何管线上的真实数字标签
    const io0 = document.getElementById('pIo0');
    const io1 = document.getElementById('pIo1');
    const io3 = document.getElementById('pIo3');
    const io4 = document.getElementById('pIo4');
    if (io0) io0.textContent = tr.ids.length <= 2 ? '[' + tr.ids.join(', ') + ']' : `[${tr.ids[0]}, … ×${tr.ids.length}]`;
    if (io1) io1.textContent = `[${tr.ids.length}, 896]`;
    if (io3) io3.textContent = `"${tr.target}" ${tr.layers[23].tp.toFixed(1)}%`;
    if (io4) io4.textContent = `+ "${tr.target}" ↺`;

    const badge = document.getElementById('lcLayerBadge');
    if (badge) badge.textContent = `Layer ${curLayer} / 24`;
    const sub = document.getElementById('lcTokSub');
    if (sub) sub.textContent = `末词 "${lastTok}" 前 4 维真实数值（Qwen2.5-0.5B）`;
    const slider = document.getElementById('lcSlider');
    if (slider && Number(slider.value) !== curLayer) slider.value = String(curLayer);
    const tpEl = document.getElementById('lcTargetProb');
    if (tpEl) tpEl.textContent = `L${curLayer} 猜 "${tr.target}"：${L.tp.toFixed(1)}%`;

    // 24 根迷你柱状图
    const spark = document.getElementById('lcSpark');
    if (spark) {
      const maxP = Math.max(10, ...tr.layers.map(x => x.tp));
      spark.innerHTML = tr.layers.map(item => {
        const hPct = Math.max(10, Math.round((item.tp / maxP) * 100));
        const on = item.l === curLayer ? ' on' : '';
        return `<button type="button" class="lc-bar-btn${on}" data-lbtn="${item.l}" title="L${item.l} · ${esc(tr.target)} ${item.tp}%">
          <span class="lc-bar-col" style="height:${hPct}%"></span>
          <span class="lc-bar-lbl">${item.l === 1 || item.l === 12 || item.l === 24 || item.l === curLayer ? item.l : ''}</span>
        </button>`;
      }).join('');
    }

    // 左栏：本层真实 4 步公式符号 + 右侧 ▶ 播放键
    const flow = document.getElementById('lcFlow');
    if (flow) {
      const fromLbl = curLayer === 1 ? '← Embedding 查表' : `← 接 L${curLayer - 1} 的 ${tex('H_{\\text{out}}')}`;
      const toLbl = curLayer === 24 ? '→ 送入 LM Head' : `→ 喂 L${curLayer + 1} 的 ${tex('H_{\\text{in}}')}`;
      const awChips = tr.toks.map((tk, i) => `<span class="lc-aw-chip">"${esc(tk)}" <b>${L.aw[i].toFixed(1)}%</b></span>`).join('');
      const playBtn = s => `<button type="button" class="lc-play${openStep === s ? ' is-on' : ''}" data-play-step="${s}" title="播放步骤 ${s} 动态计算过程" aria-label="播放步骤 ${s}">${openStep === s ? '⏹' : '▶'}</button>`;

      flow.innerHTML = `
        <div class="lc-row">
          <div class="lc-k"><span>输入 ${tex('H_{\\text{in}}')}</span><small>${fromLbl}</small></div>
          <div class="lc-v"><span class="lc-line">${fmtVec(L.in4)}</span></div>
          <div class="lc-rms">RMS ${L.inR.toFixed(2)}</div>
          <span class="lc-play-gap"></span>
        </div>
        <div class="lc-row${activeSub === 0 ? ' is-lit' : ''}">
          <div class="lc-k"><span>① Attn 前 Norm ${tex('\\tilde{H}_1')}</span><small>均方根归一化</small></div>
          <div class="lc-v"><span class="lc-line">${fmtVec(L.n14)}</span></div>
          <div class="lc-rms">RMS ${L.n1R.toFixed(2)}</div>
          ${playBtn(1)}
          ${renderStepAnimHtml(1, tr, L)}
        </div>
        <div class="lc-row${activeSub === 1 ? ' is-lit' : ''}">
          <div class="lc-k"><span>② RoPE+GQA ${tex('H_{\\text{mid}}')}</span><small>${tex('H_{\\text{in}} + \\Delta_{\\text{attn}}')}</small></div>
          <div class="lc-v">
            <span class="lc-line"><i class="lc-tag">Δ</i> <span class="lc-delta">${fmtVec(L.da4)}</span></span>
            <span class="lc-line"><i class="lc-tag">=</i> <span class="lc-res">${fmtVec(L.mid4)}</span></span>
          </div>
          <div class="lc-rms">RMS ${L.midR.toFixed(2)}</div>
          ${playBtn(2)}
          <div class="lc-aw-bar"><span>本层注意力：</span>${awChips}</div>
          ${renderStepAnimHtml(2, tr, L)}
        </div>
        <div class="lc-row${activeSub === 2 ? ' is-lit' : ''}">
          <div class="lc-k"><span>③ FFN 前 Norm ${tex('\\tilde{H}_2')}</span><small>二次均方根归一化</small></div>
          <div class="lc-v"><span class="lc-line">${fmtVec(L.n24)}</span></div>
          <div class="lc-rms">RMS ${L.n2R.toFixed(2)}</div>
          ${playBtn(3)}
          ${renderStepAnimHtml(3, tr, L)}
        </div>
        <div class="lc-row is-out${activeSub === 3 ? ' is-lit' : ''}">
          <div class="lc-k"><span>④ FFN (SwiGLU) ${tex('H_{\\text{out}}')}</span><small>${toLbl}</small></div>
          <div class="lc-v">
            <span class="lc-line"><i class="lc-tag">Δ</i> <span class="lc-delta">${fmtVec(L.dm4)}</span></span>
            <span class="lc-line"><i class="lc-tag">=</i> <span class="lc-res">${fmtVec(L.out4)}</span></span>
          </div>
          <div class="lc-rms">RMS ${L.outR.toFixed(2)}</div>
          ${playBtn(4)}
          ${renderStepAnimHtml(4, tr, L)}
        </div>`;
    }

    // 右栏：Logit Lens 猜词 + 指数放大公式
    const lens = document.getElementById('lcLens');
    if (lens) {
      const expVal = Math.exp(L.dz);
      const expStr = expVal >= 100 ? expVal.toFixed(0) : expVal.toFixed(1);
      const dzColor = L.dz >= 0 ? '#30d158' : '#ff9f0a';
      const logitTex = `z = ${L.tz.toFixed(2)},\\; \\Delta z = \\textcolor{${dzColor}}{${fmtSigned(L.dz, 2)}} \\;\\Longrightarrow\\; e^{\\Delta z} \\approx \\textcolor{${dzColor}}{${expStr}\\times}`;
      lens.innerHTML = `
        <div class="lc-lens-head">
          <h3>第 ${curLayer} 层透视猜词（Logit Lens）</h3>
          <span>提前送 LM Head</span>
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
        <div class="lc-logit-box">${tex(logitTex)}</div>
        <div class="lc-note">${layerInsight(tr, L)}</div>`;
      if (window.LLM_KIT && window.LLM_KIT.decorateTerms) window.LLM_KIT.decorateTerms(lens);
    }
  }

  function renderPipe() {
    const tr = curTrace();
    if (!tr) return;
    const steps = buildSteps(tr);
    const s = steps[pipeIdx];
    const svg = document.getElementById('pipeSvg');
    if (svg) {
      svg.classList.toggle('is-focused', !pipeOverview);
      svg.querySelectorAll('[data-pstep]').forEach(el => {
        el.classList.toggle('is-active', Number(el.dataset.pstep) === pipeIdx);
      });
      // 窄屏横滑时自动将当前聚焦节点居中到视野中央
      const scroller = document.getElementById('pipeScroll');
      if (scroller && !pipeOverview && scroller.scrollWidth > scroller.clientWidth) {
        const centers = [65, 182, 283, 381, 507, 612, 830, 970];
        const ratio = (centers[pipeIdx] || 520) / 1040;
        const targetLeft = Math.max(0, ratio * scroller.scrollWidth - scroller.clientWidth / 2);
        scroller.scrollLeft = targetLeft;
      }
    }
    const ovBtn = document.getElementById('pipeOverviewBtn');
    if (ovBtn) {
      ovBtn.classList.toggle('on', pipeOverview);
      ovBtn.setAttribute('aria-pressed', pipeOverview ? 'true' : 'false');
      ovBtn.textContent = pipeOverview ? '聚焦当前' : '全览';
    }
    const lp = document.getElementById('pipeLayerPill');
    if (lp) lp.textContent = `第 ${curLayer} / 24 层`;
    const gt = document.getElementById('pipeGenText');
    if (gt) gt.textContent = `${tr.text} → ${tr.target}（拼回末尾再循环 · KV 缓存免重算）`;

    const detail = document.getElementById('pipeDetail');
    if (detail) {
      const ctaHtml = s.cta ? `<a class="pipe-cta" href="${esc(s.cta.href)}">${esc(s.cta.text)}</a>` : '';
      detail.innerHTML = `
        <div class="pipe-detail-top">
          <strong>${esc(s.title)}</strong>
          <span class="pipe-step-num">${pipeIdx + 1} / ${steps.length}</span>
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
    stopStepAnim();
    openStep = null;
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
    stopStepAnim();
    curLayer = Math.max(1, Math.min(24, Number(l)));
    if (pipeIdx < 2 || pipeIdx > 5) pipeIdx = 5;
    if (openStep) animBeat = 2; // 切层时如果已展开算式，直接显示该层 3 拍完整结果
    renderPipe();
  }

  // 事件委托：步骤 ①②③④ 右侧 ▶ 播放 / 重播 / 收起
  const flowEl = document.getElementById('lcFlow');
  if (flowEl) {
    flowEl.addEventListener('click', e => {
      const pbtn = e.target.closest('[data-play-step]');
      if (pbtn) {
        const st = Number(pbtn.dataset.playStep);
        if (openStep === st) { stopStepAnim(); openStep = null; renderLayerCalc(); }
        else playStepAnim(st);
        return;
      }
      const rbtn = e.target.closest('[data-replay]');
      if (rbtn) { playStepAnim(Number(rbtn.dataset.replay)); return; }
      if (e.target.closest('[data-close-anim]')) { stopStepAnim(); openStep = null; renderLayerCalc(); }
    });
  }

  const runAllBtn = document.getElementById('lcRunAll');
  if (runAllBtn) {
    runAllBtn.addEventListener('click', () => {
      if (layerAnimTimer) { stopLayerAnim(); return; }
      stopPipe();
      stopStepAnim();
      openStep = null;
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
      stopStepAnim();
      openStep = null;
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
    stopStepAnim();
    pipeOverview = false;
    openStep = null;
    pipeIdx = (pipeIdx + 1) % 8;
    if (pipeIdx === 2) curLayer = 1;
    else if (pipeIdx === 5) curLayer = 24;
    renderPipe();
  });

  const ovBtn = document.getElementById('pipeOverviewBtn');
  if (ovBtn) ovBtn.addEventListener('click', () => {
    pipeOverview = !pipeOverview;
    renderPipe();
  });

  document.querySelectorAll('.pg-node[data-pstep]').forEach(el => {
    const activate = () => {
      stopLayerAnim();
      stopPipe();
      stopStepAnim();
      pipeOverview = false;
      pipeIdx = Number(el.dataset.pstep);
      renderPipe();
    };
    el.addEventListener('click', activate);
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
    });
  });

  renderPipe();
  stopPipe();

  // ==========================================================
  // 2. 左侧知识目录联动主舞台（整体流程 / 单层解剖 / 课程路线图 / 盲区自测）
  // ==========================================================
  const data = window.LLM_LAB;
  const host = document.getElementById('courseParts');
  const pipeSec = document.getElementById('pipeSection');
  if (!data || !host) return;

  function readProgress() {
    try {
      const raw = localStorage.getItem('dada_llm_lab_progress_v1');
      return raw ? JSON.parse(raw) : {};
    } catch (_e) {
      return {};
    }
  }

  function renderPart(part) {
    const progress = readProgress();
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

    return `<section class="part-sec" data-part="${esc(part.id)}">
      <div class="part-head">
        <span class="part-code">${esc(part.code)}</span>
        <h2>${esc(part.title)}</h2>
        <span class="part-sub">${esc(part.sub)}</span>
      </div>
      <div class="lesson-grid">${cards}</div>
    </section>`;
  }

  const hubSectionTitle = document.getElementById('hubSectionTitle');
  const hubSubNav = document.getElementById('hubSubNav');
  const partFilterLinks = hubSubNav ? hubSubNav.querySelectorAll('[data-part]') : [];
  const blindPanel = document.getElementById('blindspotPanel');
  const layerFlowPanel = document.getElementById('layerFlowPanel');
  const hubLayerFlowHost = document.getElementById('hubLayerFlowHost');
  let hubLayerFlowCtrl = null;
  let sidebarCtrl = null;
  let syllabusPart = 'all'; // 'all' | 'part1' | 'part2' | 'part3'

  // ==========================================================
  // 3. 个人认知盲区自测 Quiz（本地持久化已攻克状态，支持筛选未掌握重刷）
  // ==========================================================
  const BS_STORE_KEY = 'dada_llm_blindspots_v1';
  const BLINDSPOTS = [
    {
      id: 'w-vs-act',
      tag: '盲区 01 · 权重 vs 特征 & 维度账',
      srcLabel: '02 注意力 ›',
      srcHref: '02-attention.html#rope',
      q: 'Qwen2.5-0.5B 中，词「小猫」对应的 896 个数分给 14 个头（每头 64 个数），它们到底是什么？',
      options: [
        '模型的 896 个固定权重参数，每个头拿 64 根指针',
        '单个词的动态特征向量（不是权重），每头 64 个特征两两配对成 32 根箭头',
        'BPE 分词器学到的 896 条合并规则'
      ],
      answer: 1,
      anchor: '896 是单个字的动态特征卡（Activation），不是固定权重；896 ÷ 14 = 64 个特征/头，每两个数 (x, y) 组成 1 根平面箭头，共 32 根而非 64 根。'
    },
    {
      id: 'rope-timing',
      tag: '盲区 02 · RoPE 插入时机 & V 不转',
      srcLabel: '02 RoPE ›',
      srcHref: '02-attention.html#rope',
      q: '流水线中，RoPE 旋转到底应该插在哪一步？要旋转哪些张量？',
      options: [
        '算 Q、K、V 之前，直接把原始特征卡整体旋转',
        '算完 Q·K 匹配分数之后，再旋转 V',
        '先算出 Q、K、V，然后只旋转 Q 和 K，绝对不旋转 V'
      ],
      answer: 2,
      anchor: '位置只用来决定「该不该关注谁（Q 碰 K）」，不能篡改词本身的语义内容（V）。因此必须先算 QKV，再只转 Q/K，抄走原味 V。'
    },
    {
      id: 'rope-origin',
      tag: '盲区 03 · 箭头初始朝向是谁定的',
      srcLabel: '02 RoPE ›',
      srcHref: '02-attention.html#rope',
      q: '做 RoPE 位置旋转之前，一对特征 (特征1, 特征2) 画出来的箭头初始朝向是谁决定的？',
      options: [
        '由这个字自身的语义特征决定（不同词天生朝向不同）',
        '所有字一开始都统一指向 12 点钟方向',
        '由它在句子里排第几个位置决定'
      ],
      answer: 0,
      anchor: '不是额外挂手表！(x, y) 两个特征数画在坐标纸上本身就是箭头，初始方向即词意；RoPE 是在词意方向上额外叠加位置转角。'
    },
    {
      id: 'rope-speed',
      tag: '盲区 04 · 快慢转分布与长效影响',
      srcLabel: '02 RoPE ›',
      srcHref: '02-attention.html#rope',
      q: '关于 RoPE 的 32 档「快转 → 慢转」，下面哪一句是准确的？',
      options: [
        '896 维从头到尾单调变慢，慢转纯粹是为了减少计算量',
        '14 个头各自内部从快到慢；快转盯眼前 1~3 字语法并滤掉远处噪音，慢转保住几千字前设定（如「左撇子」）持续影响结尾',
        '快转只给中文用，慢转只给英文用'
      ],
      answer: 1,
      anchor: '14 个头各自内部都是 32 档从快到慢。快转对只对邻居敏锐；慢转对隔着 2000 字也只偏十几度，让开头关键设定一路传到结尾。'
    },
    {
      id: 'bpe-order',
      tag: '盲区 05 · BPE 编码依赖顺序',
      srcLabel: '01 BPE ›',
      srcHref: '01-bpe.html#order',
      q: '规则表有 #256:(a,b)→ab、#257:(#256,c)→abc、#300:(b,c)→bc。编码 "abc" 时为何必须先合 #256？',
      options: [
        '因为 (a,b) 在 "abc" 里出现次数比 (b,c) 多',
        '大积木 #257 依赖小积木 #256，先合 #300 会拆散 #256 导致 #257 永远触发不了',
        '顺序无所谓，先合 #300 也能合并成 1 个 Token'
      ],
      answer: 1,
      anchor: 'BPE 规则是有先后依赖的层级积木树，编码必须按 merges 编号从小到大（最小 new_id 优先）合并，才能与训练切法完全一致。'
    },
    {
      id: 'bpe-gqa-scale',
      tag: '盲区 06 · 词表超参与 GQA 省显存',
      srcLabel: '02 GQA ›',
      srcHref: '02-attention.html#gqa',
      q: '关于 BPE 合并次数与 Qwen2.5-0.5B 的 GQA（14Q : 2KV），哪句准确？',
      options: [
        'BPE 固定合并 80 次；GQA 让 14 个头各自维护独立 KV 缓存',
        '词表越大越好，合并到无限大就不需要注意力层了',
        '合并次数是序列算力与词表显存的权衡超参（Qwen2.5 约 15 万次）；GQA 让每 7 个 Q 共用 1 套 KV，显存直省 85.7%'
      ],
      answer: 2,
      anchor: '词表大小 = 256 基础字节 + 合并次数；GQA 让 14 个查询头共用 2 套历史 KV 档案，把推理显存与内存搬运直接砍成 1/7。'
    }
  ];

  let bsFilter = 'all'; // 'all' | 'todo'
  let bsState = {};
  try {
    const rawBs = localStorage.getItem(BS_STORE_KEY);
    if (rawBs) bsState = JSON.parse(rawBs);
  } catch (_e) {}

  function saveBsState() {
    try {
      localStorage.setItem(BS_STORE_KEY, JSON.stringify(bsState));
      const mastered = BLINDSPOTS.filter(q => bsState[q.id] === q.answer).length;
      localStorage.setItem('dada_llm_blindspots_summary_v1', JSON.stringify({ mastered, total: BLINDSPOTS.length }));
    } catch (_e) {}
    if (sidebarCtrl) sidebarCtrl.refreshProgress();
  }

  function renderBlindspots() {
    if (!blindPanel) return;
    const mastered = BLINDSPOTS.filter(q => bsState[q.id] === q.answer).length;
    const shown = bsFilter === 'todo' ? BLINDSPOTS.filter(q => bsState[q.id] !== q.answer) : BLINDSPOTS;
    const letters = ['A', 'B', 'C'];

    const cardsHtml = shown.length
      ? `<div class="qz-grid">${shown.map((q, idx) => {
          const picked = bsState[q.id];
          const hasPicked = typeof picked === 'number';
          const isOk = hasPicked && picked === q.answer;
          const fbHtml = hasPicked
            ? `<div class="qz-fb ${isOk ? 'ok' : 'err'}">${isOk ? '✅ 避坑成功 · ' : '❌ 踩中旧盲区 · '}${esc(q.anchor)}</div>`
            : '<div class="qz-fb" aria-live="polite"></div>';
          return `<article class="lab-card qz-card" data-bs-id="${esc(q.id)}">
            <div class="bs-card-top">
              <span class="bs-tag${isOk ? ' is-ok' : ''}">${isOk ? '✓ ' : ''}${esc(q.tag)}</span>
              <a class="bs-src" href="${esc(q.srcHref)}">${esc(q.srcLabel)}</a>
            </div>
            <div class="card-head"><h2>Q${idx + 1} · ${esc(q.q)}</h2></div>
            <div class="qz-opts">
              ${q.options.map((opt, oi) => {
                let cls = 'qz-opt';
                if (hasPicked && oi === picked) cls += (oi === q.answer ? ' is-ok' : ' is-err');
                return `<button type="button" class="${cls}" data-bs-oi="${oi}"><span class="qz-key">${letters[oi]}</span><span class="qz-txt">${esc(opt)}</span></button>`;
              }).join('')}
            </div>
            ${fbHtml}
          </article>`;
        }).join('')}</div>`
      : `<div class="bs-empty"><strong>全部 ${BLINDSPOTS.length} 项盲区均已攻克</strong>点击「全部」或「重置作答」可随时复刷。</div>`;

    blindPanel.innerHTML = `
      <div class="bs-head">
        <div class="bs-head-left">
          <h2>认知盲区自测</h2>
          <span class="lab-lesson-tag${mastered === BLINDSPOTS.length ? ' qz-score-ok' : ''}">已攻克 ${mastered} / ${BLINDSPOTS.length}</span>
        </div>
        <div class="bs-head-ctrl">
          <button type="button" class="lab-chip${bsFilter === 'all' ? ' on' : ''}" data-bs-filter="all">全部 (${BLINDSPOTS.length})</button>
          <button type="button" class="lab-chip${bsFilter === 'todo' ? ' on' : ''}" data-bs-filter="todo">只看未掌握 (${BLINDSPOTS.length - mastered})</button>
          <button type="button" class="lab-btn ghost" id="bsResetBtn">重置作答</button>
        </div>
      </div>
      ${cardsHtml}`;
  }

  if (blindPanel) {
    blindPanel.addEventListener('click', e => {
      const fb = e.target.closest('[data-bs-filter]');
      if (fb) { bsFilter = fb.dataset.bsFilter; renderBlindspots(); return; }
      if (e.target.closest('#bsResetBtn')) { bsState = {}; saveBsState(); bsFilter = 'all'; renderBlindspots(); return; }
      const ob = e.target.closest('[data-bs-oi]');
      if (!ob) return;
      const card = ob.closest('[data-bs-id]');
      if (!card) return;
      bsState[card.dataset.bsId] = Number(ob.dataset.bsOi);
      saveBsState();
      renderBlindspots();
    });
  }

  const VIEW_TITLES = {
    flow: '整体流程',
    layer0: '单层解剖',
    syllabus: '课程路线图',
    blindspots: '盲区自测'
  };

  function renderSyllabus(partId) {
    syllabusPart = ['all', 'part1', 'part2', 'part3'].includes(partId) ? partId : 'all';
    const list = syllabusPart === 'all' ? data.PARTS : data.PARTS.filter(p => p.id === syllabusPart);
    host.innerHTML = list.map(renderPart).join('');
    if (window.LLM_KIT && window.LLM_KIT.decorateTerms) window.LLM_KIT.decorateTerms(host);
    partFilterLinks.forEach(a => {
      const on = a.dataset.part === syllabusPart;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function switchView(rawTab, pushHash) {
    let view = 'flow';
    let partId = 'all';
    if (rawTab === 'part1' || rawTab === 'part2' || rawTab === 'part3') {
      view = 'syllabus';
      partId = rawTab;
    } else if (['flow', 'layer0', 'syllabus', 'blindspots'].includes(rawTab)) {
      view = rawTab;
      if (view === 'syllabus') partId = 'all';
    }

    if (hubSectionTitle) hubSectionTitle.textContent = VIEW_TITLES[view] || '整体流程';
    if (hubSubNav) hubSubNav.hidden = (view !== 'syllabus');
    if (sidebarCtrl) sidebarCtrl.setActive(view);

    if (view !== 'layer0' && hubLayerFlowCtrl) hubLayerFlowCtrl.pause();
    if (view === 'flow') {
      if (pipeSec) pipeSec.hidden = false;
      if (layerFlowPanel) layerFlowPanel.hidden = true;
      host.hidden = true;
      if (blindPanel) blindPanel.hidden = true;
    } else if (view === 'layer0') {
      stopPipe();
      stopLayerAnim();
      stopStepAnim();
      if (pipeSec) pipeSec.hidden = true;
      host.hidden = true;
      if (blindPanel) blindPanel.hidden = true;
      if (layerFlowPanel) layerFlowPanel.hidden = false;
      if (!hubLayerFlowCtrl && hubLayerFlowHost && window.LLM_LAYER_FLOW) {
        hubLayerFlowCtrl = window.LLM_LAYER_FLOW.mount(hubLayerFlowHost, { autoPlay: true });
      } else if (hubLayerFlowCtrl) {
        hubLayerFlowCtrl.resume();
      }
    } else if (view === 'blindspots') {
      stopPipe();
      stopLayerAnim();
      stopStepAnim();
      if (pipeSec) pipeSec.hidden = true;
      if (layerFlowPanel) layerFlowPanel.hidden = true;
      host.hidden = true;
      if (blindPanel) {
        blindPanel.hidden = false;
        renderBlindspots();
      }
    } else {
      stopPipe();
      stopLayerAnim();
      stopStepAnim();
      if (pipeSec) pipeSec.hidden = true;
      if (layerFlowPanel) layerFlowPanel.hidden = true;
      if (blindPanel) blindPanel.hidden = true;
      host.hidden = false;
      renderSyllabus(partId);
    }
    if (pushHash && history.replaceState) {
      const nextHash = (view === 'syllabus' && partId !== 'all') ? partId : view;
      history.replaceState(null, '', '#' + nextHash);
    }
  }

  partFilterLinks.forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      const pid = a.dataset.part || 'all';
      renderSyllabus(pid);
      if (history.replaceState) history.replaceState(null, '', '#' + (pid === 'all' ? 'syllabus' : pid));
    });
  });

  // 同步当前盲区进度到 summary，便于左侧目录实时展示
  saveBsState();

  const initHash = location.hash.replace('#', '');
  const initView = ['part1', 'part2', 'part3'].includes(initHash)
    ? 'syllabus'
    : (['flow', 'layer0', 'syllabus', 'blindspots'].includes(initHash) ? initHash : 'flow');

  if (window.LLM_KIT && window.LLM_KIT.mountSidebar) {
    sidebarCtrl = window.LLM_KIT.mountSidebar({
      page: 'hub',
      activeId: initView,
      onHubSelect(view) {
        switchView(view, true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  switchView(initHash || 'flow', false);
  window.addEventListener('hashchange', () => {
    const h = location.hash.replace('#', '');
    if (['flow', 'layer0', 'syllabus', 'part1', 'part2', 'part3', 'blindspots'].includes(h)) {
      switchView(h, false);
    }
  });

  if (window.LLM_KIT && window.LLM_KIT.initGlossary) {
    window.LLM_KIT.initGlossary([
      'Byte-Level BPE', 'UTF-8', 'Token', 'Embedding', 'Transformer',
      'RMSNorm', 'RoPE', 'GQA', 'Attn', 'MLP', 'SwiGLU', 'Residual',
      'LM Head', 'Softmax', 'Logit Lens', 'Prefill', 'Decode', 'KV Cache',
      'EOS', 'LoRA', 'INT8', 'INT4', 'mmap', 'GEMV', 'SIMD', 'SFT', 'DPO', 'GRPO', 'KL', 'Critic'
    ], 'glossaryHost');
  }
})();
