// ===== Qwen2.5-0.5B Layer 0 单层 19 算子动态数据流组件（零依赖、可复用） =====
(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  let uidSeed = 0;

  // 节点坐标与结构（完全对应 Netron 清爽版 19 个核心算子 + 输入/中继/输出）
  const NODES = {
    h_in:   { x: 48,  y: 108, w: 62, h: 34, t: 'H_in',        s: '1×3×896',     io: true,  step: 0 },
    norm1:  { x: 138, y: 108, w: 78, h: 34, t: 'RMSNorm ①',   s: '× γ₁[896]',              step: 1 },
    mm_q:   { x: 244, y: 56,  w: 82, h: 34, t: 'MatMul Q',    s: 'W_Q 896×896',            step: 2 },
    mm_k:   { x: 244, y: 108, w: 82, h: 34, t: 'MatMul K',    s: 'W_K 896×128',            step: 2 },
    mm_v:   { x: 244, y: 160, w: 82, h: 34, t: 'MatMul V',    s: 'W_V 896×128',            step: 2 },
    rope_q: { x: 348, y: 56,  w: 72, h: 34, t: 'RoPE Q',      s: '14头 旋转',              step: 3 },
    rope_k: { x: 348, y: 108, w: 72, h: 34, t: 'RoPE K',      s: '2头 旋转',               step: 3 },
    gqa_k:  { x: 446, y: 108, w: 78, h: 34, t: 'GQA 7:1 K',   s: '2头 → 14头',             step: 4 },
    gqa_v:  { x: 446, y: 160, w: 78, h: 34, t: 'GQA 7:1 V',   s: '2头 → 14头',             step: 4 },
    sdm:    { x: 548, y: 80,  w: 84, h: 36, t: 'ScaledDot',   s: 'QKᵀ/8 + Mask',           step: 5 },
    soft:   { x: 638, y: 80,  w: 66, h: 34, t: 'Softmax',     s: '14×3×3',      soft: true, step: 6 },
    mm_av:  { x: 716, y: 120, w: 68, h: 34, t: 'MatMul',      s: 'A × V',                  step: 6 },
    mm_o:   { x: 798, y: 120, w: 68, h: 34, t: 'MatMul O',    s: 'W_O 896²',               step: 7 },
    add1:   { x: 874, y: 120, w: 58, h: 34, t: 'Add ①',       s: '残差 +H_in',             step: 7 },

    h_mid:  { x: 64,  y: 256, w: 72, h: 34, t: 'H_mid',       s: '接 Add ①',    io: true,  step: 7 },
    norm2:  { x: 184, y: 256, w: 82, h: 34, t: 'RMSNorm ②',   s: '× γ₂[896]',              step: 8 },
    silu:   { x: 330, y: 234, w: 94, h: 30, t: 'SiLU_Linear', s: 'W_gate →4864',           step: 9 },
    mm_up:  { x: 330, y: 278, w: 94, h: 30, t: 'MatMul Up',   s: 'W_up →4864',             step: 9 },
    mul:    { x: 472, y: 256, w: 68, h: 34, t: 'Mul ⊙',       s: '逐格门控',               step: 9 },
    mm_dn:  { x: 598, y: 256, w: 90, h: 34, t: 'MatMul Down', s: 'W_down →896',            step: 9 },
    add2:   { x: 734, y: 256, w: 64, h: 34, t: 'Add ②',       s: '残差 +H_mid',            step: 10 },
    h_out:  { x: 854, y: 256, w: 72, h: 34, t: 'H_out',       s: '→ 下层输入',  io: true,  step: 10 }
  };

  // 有向连线定义（step 表示该条连线在哪一步激活并跑动光点）
  const EDGES = [
    { id: 'e1',   step: 1,  d: 'M 79 108 L 99 108' },
    { id: 'e2q',  step: 2,  d: 'M 177 100 C 192 84, 190 56, 203 56' },
    { id: 'e2k',  step: 2,  d: 'M 177 108 L 203 108' },
    { id: 'e2v',  step: 2,  d: 'M 177 116 C 192 132, 190 160, 203 160' },
    { id: 'e3q',  step: 3,  d: 'M 285 56 L 312 56' },
    { id: 'e3k',  step: 3,  d: 'M 285 108 L 312 108' },
    { id: 'e4k',  step: 4,  d: 'M 384 108 L 407 108' },
    { id: 'e4v',  step: 4,  d: 'M 285 160 L 407 160', lbl: 'V 不旋转直接跳过', lx: 346, ly: 174 },
    { id: 'e5q',  step: 5,  d: 'M 384 56 C 455 56, 480 72, 506 72' },
    { id: 'e5k',  step: 5,  d: 'M 485 108 C 496 108, 496 88, 506 88' },
    { id: 'e6a',  step: 6,  d: 'M 590 80 L 605 80' },
    { id: 'e6b',  step: 6,  d: 'M 671 80 C 684 80, 678 112, 682 112' },
    { id: 'e6v',  step: 6,  d: 'M 485 160 C 600 160, 650 128, 682 128' },
    { id: 'e7a',  step: 7,  d: 'M 750 120 L 764 120' },
    { id: 'e7b',  step: 7,  d: 'M 832 120 L 845 120' },
    { id: 'e7r',  step: 7,  d: 'M 48 91 C 48 30, 65 30, 100 30 L 845 30 C 874 30, 874 46, 874 103', lbl: '残差高速路 ①：原 H_in 直接绕过注意力汇入 Add ①', lx: 560, ly: 22 },
    { id: 'e7m',  step: 7,  d: 'M 874 137 L 874 188 Q 874 196 866 196 L 72 196 Q 64 196 64 204 L 64 239' },
    { id: 'e8',   step: 8,  d: 'M 100 256 L 143 256' },
    { id: 'e9a',  step: 9,  d: 'M 225 250 C 254 250, 254 234, 283 234' },
    { id: 'e9b',  step: 9,  d: 'M 225 262 C 254 262, 254 278, 283 278' },
    { id: 'e9c',  step: 9,  d: 'M 377 234 C 408 234, 408 250, 438 250' },
    { id: 'e9d',  step: 9,  d: 'M 377 278 C 408 278, 408 262, 438 262' },
    { id: 'e9e',  step: 9,  d: 'M 506 256 L 553 256' },
    { id: 'e10a', step: 10, d: 'M 643 256 L 702 256' },
    { id: 'e10r', step: 10, d: 'M 64 273 C 64 313, 86 313, 120 313 L 706 313 C 734 313, 734 298, 734 273', lbl: '残差高速路 ②：H_mid 绕过 SwiGLU 直接汇入 Add ②', lx: 486, ly: 306 },
    { id: 'e10b', step: 10, d: 'M 766 256 L 818 256' }
  ];

  // 10 个计算时序步骤（附本机 Qwen2.5-0.5B 输入「今天天气真」真实数据）
  const STEPS = [
    {
      n: 1, focusX: 110, name: 'RMSNorm ①（进门先稳压）',
      route: 'H_in ──► RMSNorm ①（只算 1 路，同时原 H_in 留在左上角备用当残差）',
      real: 'RMS = 0.0168 · t2:真 d0: -0.0135 → +0.0376'
    },
    {
      n: 2, focusX: 244, name: '三路并行投影：算 Q / K / V',
      route: 'RMSNorm ① 输出同时兵分 3 路 ──► 分别乘 W_Q(14头)、W_K(2头)、W_V(2头)',
      real: 'Q[14,3,64] · K[2,3,64] · V[2,3,64]（同时算完）'
    },
    {
      n: 3, focusX: 348, name: 'RoPE 旋转（注意：只转 Q 和 K！）',
      route: 'Q 和 K 分别进入 RoPE 按位置 m=0,1,2 旋转；V 路待命不动',
      real: '今天 0° · 天气 57.3° · 真 114.6°（V 不转）'
    },
    {
      n: 4, focusX: 446, name: 'GQA 7:1 共享映射（2 头 → 14 头）',
      route: '旋转后的 K 和未旋转的 V 同时过 GQA 7:1，对齐成 14 头（Q 保持不动）',
      real: 'KV0→Q0..6 · KV1→Q7..13（显存省 85.7%）'
    },
    {
      n: 5, focusX: 548, name: '缩放点积打分 + 因果掩码',
      route: '上路 Q 与中路 K 首次汇合 ──► ScaledDot 算 QKᵀ/8 并遮盖未来词',
      real: '输出 14 张 3×3 分数表，右上角全填 -∞'
    },
    {
      n: 6, focusX: 676, name: 'Softmax 转概率 → 乘以 V 融合语义',
      route: '分数表过红块 Softmax 变 100% 权重 ──► 与下路一直等待的 V 汇合相乘',
      real: 'Head0「真」权重 [36.2%, 36.9%, 26.9%] × V'
    },
    {
      n: 7, focusX: 836, name: 'W_O 融合 + 第 1 条残差高速路汇合',
      route: '14 头拼回乘 W_O 得增量 Δ_attn ──► 与顶部绕过来的原 H_in 在 Add ① 相加得 H_mid',
      real: 't2:真 d0: -0.0135 + (+0.0097) = -0.0038'
    },
    {
      n: 8, focusX: 160, name: 'RMSNorm ②（进知识层前再稳压）',
      route: 'H_mid 折返进入下半区 ──► RMSNorm ② 乘 γ₂ 重新整理能量',
      real: '1×3×896 稳幅完成，准备送进 SwiGLU'
    },
    {
      n: 9, focusX: 472, name: 'SwiGLU 门控前馈（升维 4864 再降回 896）',
      route: '兵分 2 路并行升维：SiLU 门控 × Up 内容 ──► Mul 逐格相乘 ──► W_down 降回 896',
      real: '896 → 4864 (5.4× 知识通道) → 896 得 Δ_mlp'
    },
    {
      n: 10, focusX: 790, name: '第 2 条残差汇合 → 输出 H_out',
      route: 'Δ_mlp 与底部绕过来的 H_mid 在 Add ② 相加 ──► 吐出 H_out 喂给下一层（共 24 层）',
      real: 'H_out [1, 3, 896] 原样送入 Layer 1 的 H_in'
    }
  ];

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    }
    return el;
  }

  /**
   * 将单层 19 算子动态数据流组件挂载到指定容器
   * @param {HTMLElement} container 挂载目标元素
   * @param {{ autoPlay?: boolean }} [opts]
   */
  function mount(container, opts) {
    if (!container) return null;
    const uid = ++uidSeed;
    const idBase = `lfArrBase_${uid}`;
    const idDone = `lfArrDone_${uid}`;
    const idAct = `lfArrAct_${uid}`;
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    container.innerHTML = `
      <div class="lf-card">
        <div class="lf-bar">
          <div class="lf-pills" role="group" aria-label="单层 10 步切换">
            ${STEPS.map(s => `<button type="button" class="lf-pill" data-lf-step="${s.n}">${s.n}</button>`).join('')}
          </div>
          <div class="lf-ctrl">
            <button type="button" class="lab-btn lf-prev">◀ 上步</button>
            <button type="button" class="lab-btn primary lf-play">▶ 自动播放</button>
            <button type="button" class="lab-btn lf-next">下步 ▶</button>
          </div>
        </div>
        <div class="lf-stage">
          <div class="pipe-svg-scroll lf-scroll">
            <svg class="lf-svg" viewBox="0 0 920 330" role="img" aria-label="Qwen2.5-0.5B Layer 0 单层 19 算子动态数据流图">
              <defs>
                <marker id="${idBase}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
                  <path d="M0,1.5 L8,5 L0,8.5 z" fill="rgba(255,255,255,0.34)" />
                </marker>
                <marker id="${idDone}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
                  <path d="M0,1.5 L8,5 L0,8.5 z" fill="#30d158" />
                </marker>
                <marker id="${idAct}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0,1.5 L8,5 L0,8.5 z" fill="#2997ff" />
                </marker>
              </defs>
              <rect x="6" y="4" width="908" height="186" rx="10" class="lf-sec-bg" />
              <text x="16" y="18" class="lf-sec-lbl">前半截：自注意力 Attention（步骤 1 → 7，词与词交流）</text>
              <rect x="6" y="202" width="908" height="122" rx="10" class="lf-sec-bg" />
              <text x="116" y="217" class="lf-sec-lbl">后半截：SwiGLU 门控前馈（步骤 8 → 10，每词独立调取知识）</text>
              <g class="lf-edges"></g>
              <g class="lf-nodes"></g>
              <g class="lf-packets"></g>
            </svg>
          </div>
        </div>
        <div class="lf-info" aria-live="polite">
          <div class="lf-info-main">
            <div class="lf-info-top">
              <span class="lf-badge">Step 1 / 10</span>
              <strong class="lf-title"></strong>
            </div>
            <div class="lf-route"></div>
          </div>
          <div class="lf-real"></div>
        </div>
      </div>`;

    const pillsHost = container.querySelector('.lf-pills');
    const btnPrev = container.querySelector('.lf-prev');
    const btnPlay = container.querySelector('.lf-play');
    const btnNext = container.querySelector('.lf-next');
    const scroller = container.querySelector('.lf-scroll');
    const edgesLayer = container.querySelector('.lf-edges');
    const nodesLayer = container.querySelector('.lf-nodes');
    const packetsLayer = container.querySelector('.lf-packets');
    const badgeEl = container.querySelector('.lf-badge');
    const titleEl = container.querySelector('.lf-title');
    const routeEl = container.querySelector('.lf-route');
    const realEl = container.querySelector('.lf-real');

    const edgeEls = {};
    EDGES.forEach(e => {
      const path = svgEl('path', { d: e.d, class: 'lf-edge', 'marker-end': `url(#${idBase})` });
      edgesLayer.appendChild(path);
      edgeEls[e.id] = { path, cfg: e };
      if (e.lbl) {
        const txt = svgEl('text', { x: e.lx, y: e.ly, 'text-anchor': 'middle', class: 'lf-edge-lbl' });
        txt.textContent = e.lbl;
        edgesLayer.appendChild(txt);
      }
    });

    const nodeEls = {};
    Object.entries(NODES).forEach(([id, n]) => {
      const cls = 'lf-node' + (n.io ? ' is-io' : '') + (n.soft ? ' is-soft' : '');
      const g = svgEl('g', { class: cls, tabindex: '0', role: 'button', 'aria-label': `${n.t} ${n.s}` });
      const rect = svgEl('rect', { x: n.x - n.w / 2, y: n.y - n.h / 2, width: n.w, height: n.h, rx: 7, class: 'lf-rect' });
      const t1 = svgEl('text', { x: n.x, y: n.y - 2, 'text-anchor': 'middle', class: 'lf-ntitle' });
      t1.textContent = n.t;
      const t2 = svgEl('text', { x: n.x, y: n.y + 10, 'text-anchor': 'middle', class: 'lf-nsub' });
      t2.textContent = n.s;
      g.append(rect, t1, t2);
      const jump = () => {
        stopAuto();
        setStep(n.step === 0 ? 1 : n.step);
      };
      g.addEventListener('click', jump);
      g.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); jump(); }
      });
      nodesLayer.appendChild(g);
      nodeEls[id] = { g, cfg: n };
    });

    let curStep = 1;
    let autoTimer = null;
    let activePaths = [];
    let packetCircles = [];
    let rafId = null;
    let animStart = 0;

    function stopRaf() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    }

    function animatePackets(ts) {
      if (!animStart) animStart = ts;
      const prog = ((ts - animStart) % 1400) / 1400;
      activePaths.forEach((p, idx) => {
        const len = p.getTotalLength();
        const pt = p.getPointAtLength(prog * len);
        const c = packetCircles[idx];
        if (c) {
          c.setAttribute('cx', pt.x.toFixed(1));
          c.setAttribute('cy', pt.y.toFixed(1));
        }
      });
      rafId = requestAnimationFrame(animatePackets);
    }

    function startRaf() {
      stopRaf();
      if (reduceMotion || !activePaths.length) return;
      animStart = 0;
      rafId = requestAnimationFrame(animatePackets);
    }

    function setStep(step) {
      curStep = ((step - 1 + STEPS.length) % STEPS.length) + 1;
      const st = STEPS[curStep - 1];

      pillsHost.querySelectorAll('[data-lf-step]').forEach(btn => {
        const n = Number(btn.dataset.lfStep);
        btn.classList.toggle('is-cur', n === curStep);
        btn.classList.toggle('is-done', n < curStep);
        btn.setAttribute('aria-pressed', n === curStep ? 'true' : 'false');
      });

      Object.values(nodeEls).forEach(({ g, cfg }) => {
        g.classList.remove('is-dim', 'is-done', 'is-active');
        if (cfg.step === curStep || (curStep === 1 && cfg.step === 0)) g.classList.add('is-active');
        else if (cfg.step < curStep) g.classList.add('is-done');
        else g.classList.add('is-dim');
      });

      activePaths = [];
      packetsLayer.innerHTML = '';
      packetCircles = [];
      Object.values(edgeEls).forEach(({ path, cfg }) => {
        path.classList.remove('is-done', 'is-active');
        if (cfg.step === curStep) {
          path.classList.add('is-active');
          path.setAttribute('marker-end', `url(#${idAct})`);
          activePaths.push(path);
          if (!reduceMotion) {
            const c = svgEl('circle', { r: 4, class: 'lf-packet' });
            packetsLayer.appendChild(c);
            packetCircles.push(c);
          }
        } else if (cfg.step < curStep) {
          path.classList.add('is-done');
          path.setAttribute('marker-end', `url(#${idDone})`);
        } else {
          path.setAttribute('marker-end', `url(#${idBase})`);
        }
      });

      // 窄屏横滑时自动将当前步骤核心区域平滑滚入视野
      if (scroller && scroller.scrollWidth > scroller.clientWidth) {
        const ratio = st.focusX / 920;
        scroller.scrollLeft = Math.max(0, ratio * scroller.scrollWidth - scroller.clientWidth / 2);
      }

      badgeEl.textContent = `Step ${st.n} / ${STEPS.length}`;
      titleEl.textContent = st.name;
      routeEl.textContent = st.route;
      realEl.textContent = st.real;

      startRaf();
    }

    function stopAuto() {
      if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
      btnPlay.textContent = '▶ 自动播放';
    }

    function startAuto() {
      stopAuto();
      if (reduceMotion) return;
      btnPlay.textContent = '⏸ 暂停';
      autoTimer = setInterval(() => setStep(curStep + 1), 2400);
    }

    pillsHost.addEventListener('click', e => {
      const b = e.target.closest('[data-lf-step]');
      if (!b) return;
      stopAuto();
      setStep(Number(b.dataset.lfStep));
    });
    btnPrev.addEventListener('click', () => { stopAuto(); setStep(curStep - 1); });
    btnNext.addEventListener('click', () => { stopAuto(); setStep(curStep + 1); });
    btnPlay.addEventListener('click', () => (autoTimer ? stopAuto() : startAuto()));

    setStep(1);
    if (!opts || opts.autoPlay !== false) startAuto();

    return {
      setStep,
      pause() { stopAuto(); stopRaf(); },
      resume() { startRaf(); }
    };
  }

  window.LLM_LAYER_FLOW = { mount };
})();
