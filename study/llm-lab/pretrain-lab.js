// ===== 大模型基础 · 第 3 课（SwiGLU + Pre-Norm 残差 + 错位 Loss + Warmup/Cosine 预训练） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tex = (expr, display = false) => window.LLM_KIT && window.LLM_KIT.tex ? window.LLM_KIT.tex(expr, display) : `<code>${esc(expr)}</code>`;
  const silu = z => z / (1 + Math.exp(-z));

  // ==========================================================
  // 视图 3a：SwiGLU 门控 + Pre-Norm 24 层残差高速路
  // ==========================================================
  const GATE_PRESETS = {
    select: {
      gates: [2.1, -2.4, 1.8, -1.9, 2.5, -2.8],
      ups:   [1.4,  1.9, 1.2,  1.6, 1.1,  1.8],
      names: ['语法主干', '无关噪音', '事实记忆', '冲突词义', '上下文匹配', '过时特征']
    },
    open: {
      gates: [2.4, 2.1, 2.0, 1.9, 2.3, 1.8],
      ups:   [1.4, 1.9, 1.2, 1.6, 1.1, 1.8],
      names: ['语法主干', '无关噪音', '事实记忆', '冲突词义', '上下文匹配', '过时特征']
    },
    shut: {
      gates: [-1.8, -2.6, -2.1, -2.4, -1.5, -2.9],
      ups:   [1.4,  1.9, 1.2,  1.6, 1.1,  1.8],
      names: ['语法主干', '无关噪音', '事实记忆', '冲突词义', '上下文匹配', '过时特征']
    }
  };
  let curGMode = 'select';
  let curResMode = 'prenorm';

  function renderSwiglu() {
    const bias = parseFloat($('gateBias').value);
    $('gateBiasVal').textContent = (bias >= 0 ? '+' : '') + bias.toFixed(1);
    const preset = GATE_PRESETS[curGMode];

    let passCount = 0;
    const rows = preset.gates.map((gRaw, i) => {
      const g = gRaw + bias;
      const sg = silu(g);
      const u = preset.ups[i];
      const out = sg * u;
      const isOpen = sg > 0.45;
      if (isOpen) passCount++;
      const outPct = Math.min(100, Math.max(4, Math.round((Math.abs(out) / 6.5) * 100)));
      const gatePct = Math.min(100, Math.max(4, Math.round((Math.max(0, sg) / 4.2) * 100)));
      return `<div class="swi-row${isOpen ? ' is-open' : ' is-shut'}">
        <span class="swi-name">${esc(preset.names[i])}</span>
        <span class="swi-cell"><em>up</em> ${u.toFixed(1)}</span>
        <span class="swi-cell"><em>SiLU</em> <b class="${isOpen ? 'c-ok' : 'c-mute'}">${sg.toFixed(2)}</b><i class="swi-mini"><i style="width:${gatePct}%"></i></i></span>
        <div class="vbar-track"><div class="vbar-fill ${isOpen ? 'ok' : 'neg'}" style="width:${outPct}%"></div></div>
        <span class="vbar-val">${out >= 0 ? '+' : ''}${out.toFixed(2)}</span>
      </div>`;
    }).join('');
    $('swiChannels').innerHTML = rows;
    $('gatePassBadge').textContent = `放行 ${passCount} / 6`;

    // 24 层梯度曲线 SVG
    const W = 440, H = 168, padL = 42, padR = 14, padT = 16, padB = 26;
    const pts = [];
    for (let l = 24; l >= 1; l--) {
      const depth = 24 - l; // 从顶层往底层反传步数
      let val = 1.0;
      if (curResMode === 'prenorm') val = 1.0 + 0.08 * Math.sin(depth * 0.45) - depth * 0.004;
      else if (curResMode === 'postnorm') val = Math.pow(0.92, depth);
      else val = Math.pow(0.76, depth);
      pts.push({ l, val });
    }
    const xOf = l => padL + ((l - 1) / 23) * (W - padL - padR);
    const yOf = v => padT + (1 - Math.min(1.25, Math.max(0, v)) / 1.25) * (H - padT - padB);
    const poly = pts.map(p => `${xOf(p.l).toFixed(1)},${yOf(p.val).toFixed(1)}`).join(' ');
    const col = curResMode === 'prenorm' ? '#30d158' : (curResMode === 'postnorm' ? '#ffd60a' : '#ff375f');
    const l1Val = pts[pts.length - 1].val;
    const lblY = curResMode === 'prenorm' ? (yOf(l1Val) + 22) : Math.max(padT + 14, yOf(l1Val) - 10);

    $('resSvgWrap').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="24 层反向梯度幅值曲线">
      <line x1="${padL}" y1="${yOf(1).toFixed(1)}" x2="${W - padR}" y2="${yOf(1).toFixed(1)}" stroke="rgba(255,255,255,0.16)" stroke-dasharray="4 4"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(255,255,255,0.2)"/>
      <text x="${padL - 6}" y="${yOf(1) + 4}" text-anchor="end" font-size="11" fill="#8e8e93">1.0</text>
      <text x="${padL - 6}" y="${H - padB + 4}" text-anchor="end" font-size="11" fill="#8e8e93">0.0</text>
      <text x="${padL}" y="${H - 6}" font-size="11" fill="#8e8e93">L1 底层</text>
      <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="11" fill="#8e8e93">L24 顶层</text>
      <polyline fill="none" stroke="${col}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" points="${poly}"/>
      <circle cx="${xOf(1).toFixed(1)}" cy="${yOf(l1Val).toFixed(1)}" r="4.5" fill="${col}"/>
      <text x="${(xOf(1) + 10).toFixed(1)}" y="${lblY.toFixed(1)}" font-size="11.5" font-weight="700" fill="${col}">L1 梯度 ${l1Val.toFixed(2)}×</text>
    </svg>`;

    const meta = {
      prenorm: { b: `底层保留 ${l1Val.toFixed(2)}×`, n: '恒等分支 $+1$ 构成直通高速路，24 层反传梯度稳在 ~1.0，训练几乎免调参。' },
      postnorm: { b: `底层衰减至 ${l1Val.toFixed(2)}×`, n: '归一化卡在主干上，梯度每过一层都被缩放，层数深时极依赖精密 Warmup。' },
      nores: { b: `底层近乎消失 (${l1Val.toFixed(3)}×)`, n: '没有残差直通，24 层连乘 $0.76^{23} \\approx 0.002$，底层权重完全训不动。' }
    }[curResMode];
    $('resGradBadge').textContent = meta.b;
    $('resNote').innerHTML = window.LLM_KIT && window.LLM_KIT.rich ? window.LLM_KIT.rich(meta.n) : meta.n;

    // 底部公式板（第 0 通道实时代入）
    const g0 = preset.gates[0] + bias;
    const sg0 = silu(g0);
    const u0 = preset.ups[0];
    $('swiFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① SwiGLU 门控前馈</span>
        <div class="f-eq">${tex('\\operatorname{SwiGLU}(\\mathbf{x}) = W_{\\text{down}}\\Big(\\operatorname{SiLU}(W_{\\text{gate}}\\mathbf{x}) \\odot (W_{\\text{up}}\\mathbf{x})\\Big)', true)}</div>
        <div class="f-live">${tex(`\\text{ch}_0 = \\operatorname{SiLU}(${g0.toFixed(1)}) \\times ${u0.toFixed(1)} = ${sg0.toFixed(2)} \\times ${u0.toFixed(1)} = \\textcolor{#30d158}{${(sg0 * u0).toFixed(2)}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② Pre-Norm 残差与反传高速路</span>
        <div class="f-eq">${tex('\\mathbf{h}_{\\ell+1} = \\mathbf{h}_\\ell + F(\\operatorname{RMSNorm}(\\mathbf{h}_\\ell))', true)}</div>
        <div class="f-live">${tex('\\frac{\\partial \\mathbf{h}_{\\ell+1}}{\\partial \\mathbf{h}_\\ell} = \\textcolor{#30d158}{\\mathbf{I}} + \\frac{\\partial F}{\\partial \\mathbf{h}_\\ell} \\;\\;(\\mathbf{I}\\text{ 为梯度直通项})', true)}</div>
      </div>` +
      `<div class="f-legend">
        <span class="f-leg-item">${tex('\\operatorname{SiLU}(z)=z\\cdot\\sigma(z)')} Sigmoid Linear Unit 平滑软阀门</span>
        <span class="f-leg-item">${tex('W_{\\text{gate}}, W_{\\text{up}}, W_{\\text{down}}')} 3 组线性权重（896→4864→896）</span>
        <span class="f-leg-item">${tex('\\mathbf{I}')} 单位矩阵（反向传播恒等直通通道）</span>
      </div>`;
  }

  document.querySelectorAll('[data-gmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-gmode]').forEach(x => x.classList.toggle('on', x === btn));
      curGMode = btn.dataset.gmode;
      $('gateBias').value = '0';
      renderSwiglu();
    });
  });
  document.querySelectorAll('[data-resmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-resmode]').forEach(x => x.classList.toggle('on', x === btn));
      curResMode = btn.dataset.resmode;
      renderSwiglu();
    });
  });
  $('gateBias').addEventListener('input', renderSwiglu);

  // ==========================================================
  // 视图 3b：Shift-by-1 错位预测下一词与交叉熵 Loss
  // ==========================================================
  const LOSS_SENTS = {
    llm: {
      chars: ['大', '语', '言', '模', '型', '核', '心'],
      alts: [['数', '家', '小'], ['文', '音', '句'], ['论', '式', '块'], ['板', '拟', '糊'], ['号', '态', '体'], ['算', '片', '能'], ['理', '脏', '意']]
    },
    weather: {
      chars: ['今', '天', '天', '气', '真', '好', '啊'],
      alts: [['日', '晚', '年'], ['气', '空', '下'], ['空', '上', '亮'], ['温', '候', '压'], ['的', '热', '冷'], ['热', '冷', '棒'], ['！', '吗', '呀']]
    }
  };
  let curLSent = 'llm';
  let curPos = 3; // 0 .. chars.length-2

  function renderLoss() {
    const s = LOSS_SENTS[curLSent];
    const N = s.chars.length - 1;
    if (curPos >= N) curPos = N - 1;
    const pPct = parseFloat($('probSlider').value);
    const p = Math.max(0.005, Math.min(0.99, pPct / 100));
    const loss = -Math.log(p);
    $('probSliderVal').textContent = pPct.toFixed(1) + '%';

    const prefix = s.chars.slice(0, curPos + 1).join('');
    const target = s.chars[curPos + 1];
    $('shiftSelInfo').textContent = `输入「${prefix}」→ 猜「${target}」`;
    $('lossCurBadge').textContent = `Loss = ${loss.toFixed(2)}`;
    $('lossCurBadge').className = 'card-sub' + (loss > 2.5 ? ' badge-warn-txt' : ' norm-ok-badge');

    // 错位 1 格并行考题排
    let html = '';
    for (let i = 0; i < N; i++) {
      const on = i === curPos ? ' is-on' : '';
      const seen = i <= curPos ? ' is-seen' : '';
      html += `<button type="button" class="shift-col${on}${seen}" data-spos="${i}">
        <span class="sc-idx">t=${i}</span>
        <span class="sc-in">${esc(s.chars[i])}</span>
        <span class="sc-arr">↓</span>
        <span class="sc-tg">${esc(s.chars[i + 1])}</span>
      </button>`;
    }
    $('shiftGrid').innerHTML = html;

    // 词表概率 Top-4 条
    const rest = Math.max(0, 1 - p);
    const alts = s.alts[curPos + 1];
    const items = [
      { tok: target, prob: p, ok: true },
      { tok: alts[0], prob: rest * 0.42, ok: false },
      { tok: alts[1], prob: rest * 0.28, ok: false },
      { tok: '其余 195', prob: rest * 0.30, ok: false }
    ];
    $('lossProbs').innerHTML = items.map(it => {
      const pct = Math.max(2, Math.round(it.prob * 100));
      return `<div class="vbar-row vbar-row-wide">
        <span class="vbar-idx">${esc(it.tok)}</span>
        <div class="vbar-track"><div class="vbar-fill ${it.ok ? 'ok' : ''}" style="width:${pct}%"></div></div>
        <span class="vbar-val">${(it.prob * 100).toFixed(1)}%</span>
      </div>`;
    }).join('');

    // -ln(p) 交叉熵曲线 SVG
    const W = 440, H = 162, padL = 42, padR = 16, padT = 14, padB = 24;
    const maxL = 5.6;
    const xOf = prob => padL + prob * (W - padL - padR);
    const yOf = l => padT + (1 - Math.min(maxL, l) / maxL) * (H - padT - padB);
    const curvePts = [];
    for (let k = 1; k <= 100; k++) {
      const pk = Math.max(0.005, k / 100);
      curvePts.push(`${xOf(pk).toFixed(1)},${yOf(-Math.log(pk)).toFixed(1)}`);
    }
    const cx = xOf(p), cy = yOf(loss);
    const dotCol = loss > 2.5 ? '#ff375f' : (loss > 1.0 ? '#ffd60a' : '#30d158');
    $('ceSvgWrap').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="交叉熵损失曲线">
      <line x1="${padL}" y1="${yOf(5.29).toFixed(1)}" x2="${W - padR}" y2="${yOf(5.29).toFixed(1)}" stroke="rgba(255,55,95,0.35)" stroke-dasharray="4 4"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(255,255,255,0.2)"/>
      <text x="${padL - 6}" y="${yOf(5.29) + 4}" text-anchor="end" font-size="10.5" fill="#ff6b86">5.3</text>
      <text x="${padL - 6}" y="${yOf(2.5) + 4}" text-anchor="end" font-size="10.5" fill="#8e8e93">2.5</text>
      <text x="${padL - 6}" y="${H - padB + 4}" text-anchor="end" font-size="10.5" fill="#8e8e93">0</text>
      <text x="${padL}" y="${H - 6}" font-size="10.5" fill="#8e8e93">p=0%</text>
      <text x="${xOf(0.5)}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="#8e8e93">p=50%</text>
      <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10.5" fill="#8e8e93">p=100%</text>
      <polyline fill="none" stroke="#2997ff" stroke-width="2.4" points="${curvePts.join(' ')}"/>
      <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${H - padB}" stroke="${dotCol}" stroke-dasharray="3 3"/>
      <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="${dotCol}"/>
      <text x="${Math.min(W - 96, cx + 10).toFixed(1)}" y="${Math.max(padT + 14, cy - 6).toFixed(1)}" font-size="11.5" font-weight="700" fill="${dotCol}">Loss=${loss.toFixed(2)}</text>
    </svg>`;

    $('lossFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 交叉熵损失（Cross-Entropy）</span>
        <div class="f-eq">${tex('\\mathcal{L}_t = -\\ln P(y_t \\mid x_{\\le t})', true)}</div>
        <div class="f-live">${tex(`= -\\ln(${p.toFixed(3)}) = \\textcolor{${dotCol}}{${loss.toFixed(2)}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 随机初始化体检基准</span>
        <div class="f-eq">${tex('\\mathcal{L}_{\\text{init}} = -\\ln\\!\\left(\\frac{1}{V}\\right) = \\ln(V)', true)}</div>
        <div class="f-live">${tex('V = 198 \\;\\Longrightarrow\\; \\ln(198) = \\textcolor{#ffd60a}{5.29}', true)}</div>
      </div>` +
      `<div class="f-legend">
        <span class="f-leg-item">${tex('x_{\\le t}')} 前 ${tex('t')} 个输入词</span>
        <span class="f-leg-item">${tex('y_t = x_{t+1}')} 右移 1 格标准答案</span>
        <span class="f-leg-item">${tex('V')} Vocabulary Size（词表大小）</span>
        <span class="f-leg-item">开局 Loss 若远大于 ${tex('\\ln(V)')}（如 150+），说明权重初始化方差炸了</span>
      </div>`;
  }

  $('shiftGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-spos]');
    if (!b) return;
    curPos = Number(b.dataset.spos);
    renderLoss();
  });
  document.querySelectorAll('[data-lsent]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-lsent]').forEach(x => x.classList.toggle('on', x === btn));
      curLSent = btn.dataset.lsent;
      renderLoss();
    });
  });
  document.querySelectorAll('[data-pstage]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-pstage]').forEach(x => x.classList.toggle('on', x === btn));
      const v = btn.dataset.pstage === 'init' ? 0.5 : (btn.dataset.pstage === 'mid' ? 50 : 94);
      $('probSlider').value = String(v);
      renderLoss();
    });
  });
  $('probSlider').addEventListener('input', () => {
    document.querySelectorAll('[data-pstage]').forEach(x => x.classList.remove('on'));
    renderLoss();
  });

  // ==========================================================
  // 视图 3c：Warmup + Cosine 学习率与真实 RTX 5080 预训练收敛
  // ==========================================================
  // 真实在 RTX 5080 上跑出的 3 层 Mini-Qwen 轨迹（V=198, ln(V)=5.29）
  const REAL_COSINE = [
    [0, 5.32, 0.12], [12, 4.07, 1.62], [24, 1.42, 3.00], [36, 0.20, 2.98],
    [48, 0.06, 2.92], [60, 0.05, 2.82], [72, 0.04, 2.68], [84, 0.02, 2.52],
    [96, 0.03, 2.32], [108, 0.03, 2.11], [120, 0.02, 1.88], [132, 0.02, 1.65],
    [144, 0.02, 1.42], [156, 0.02, 1.19], [168, 0.02, 0.98], [180, 0.02, 0.78],
    [192, 0.02, 0.62], [204, 0.01, 0.48], [216, 0.02, 0.38], [228, 0.01, 0.32], [240, 0.02, 0.30]
  ];
  const HIGH_LR = REAL_COSINE.map(([s], i) => [s, i === 0 ? 5.32 : Number((4.8 + 1.3 * Math.sin(i * 1.9) + (i > 10 ? 0.6 : 0)).toFixed(2)), 12.0]);
  const LOW_LR = REAL_COSINE.map(([s], i) => [s, Number((5.32 - i * 0.11).toFixed(2)), 0.15]);

  const GEN_SNAPS = {
    cosine: [
      { maxS: 11, phase: 'Step 0 · 随机乱码', out: '心心心心心询询询询询询询询询询询', note: '权重全是随机数，Loss ≈ ln(198) = 5.32，吐字毫无意义。' },
      { maxS: 23, phase: 'Step 12 · Warmup 热身中', out: '核心是，，，的，，的，模，型，', note: '先学会了高频标点与常见字，避免大步长把初始权重踹爆。' },
      { maxS: 47, phase: 'Step 24 · 句式萌芽', out: '架构是 Trmermer，每一层都由 R', note: 'Loss 跌到 1.42，已经学会「架构是」和半个 Transformer 拼写！' },
      { maxS: 240, phase: 'Step 60+ · 完整收敛', out: '架构是 Transformer，每一层都由 RMSNorm', note: 'Loss 稳定在 0.02，余弦退火精细收敛，准确吐出完整专业句子。' }
    ],
    high: [
      { maxS: 240, phase: '固定高 LR (12e-3) · 震荡发散', out: '核核核T，，NaN/乱码反复跳变', note: '步子太大跨过谷底反复横跳，Loss 卡在 4~6 居高不下。' }
    ],
    low: [
      { maxS: 120, phase: '极小 LR (0.15e-3) · 龟速爬行', out: '的是的，，是，模，的，型，', note: '步长太小，120 步后 Loss 仍高达 4.0，还没学会拼出词组。' },
      { maxS: 240, phase: '极小 LR · 240 步仍未收敛', out: '架构的的，，每一，，，', note: '跑完 240 步 Loss 还在 3.1，浪费大量算力却未收敛。' }
    ]
  };

  let curLrMode = 'cosine';
  let trainTimer = null;

  function stopTrainPlay() {
    if (trainTimer) { clearInterval(trainTimer); trainTimer = null; }
    $('trainPlayBtn').textContent = '▶ 播放 240 步训练';
  }

  function renderCurve() {
    const step = Number($('stepSlider').value);
    const idx = Math.round(step / 12);
    const series = curLrMode === 'cosine' ? REAL_COSINE : (curLrMode === 'high' ? HIGH_LR : LOW_LR);
    const cur = series[idx] || series[series.length - 1];
    $('stepSliderVal').textContent = `${cur[0]} / 240`;
    $('curveStatBadge').textContent = `Loss ${cur[1].toFixed(2)} · LR ${cur[2].toFixed(2)}e-3`;

    // 双曲线 SVG（Loss 蓝/绿 + LR 黄虚线）
    const W = 440, H = 186, padL = 42, padR = 42, padT = 16, padB = 24;
    const xOf = s => padL + (s / 240) * (W - padL - padR);
    const yLoss = l => padT + (1 - Math.min(6.6, Math.max(0, l)) / 6.6) * (H - padT - padB);
    const maxLr = curLrMode === 'high' ? 14 : 3.5;
    const yLr = lr => padT + (1 - Math.min(maxLr, lr) / maxLr) * (H - padT - padB);

    const lossPts = series.map(p => `${xOf(p[0]).toFixed(1)},${yLoss(p[1]).toFixed(1)}`).join(' ');
    const lrPts = series.map(p => `${xOf(p[0]).toFixed(1)},${yLr(p[2]).toFixed(1)}`).join(' ');
    const lossCol = curLrMode === 'cosine' ? '#30d158' : (curLrMode === 'high' ? '#ff375f' : '#64d2ff');
    const cx = xOf(cur[0]);
    const warmupTag = curLrMode === 'cosine'
      ? `<text x="${(xOf(24) + 12).toFixed(1)}" y="${Math.max(12, yLr(3.0) - 8).toFixed(1)}" font-size="10.5" font-weight="600" fill="#ffd60a">Warmup 峰值 (Step 24)</text>`
      : '';

    $('curveSvgWrap').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Loss 与学习率双曲线">
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(255,255,255,0.2)"/>
      <text x="${padL - 6}" y="${yLoss(5.3) + 4}" text-anchor="end" font-size="10.5" fill="#8e8e93">5.3</text>
      <text x="${padL - 6}" y="${H - padB + 4}" text-anchor="end" font-size="10.5" fill="#8e8e93">0</text>
      <text x="${W - padR + 6}" y="${padT + 8}" font-size="10.5" fill="#ffd60a">LR</text>
      <text x="${padL}" y="${H - 6}" font-size="10.5" fill="#8e8e93">Step 0</text>
      <text x="${xOf(120)}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="#8e8e93">Step 120</text>
      <text x="${W - padR}" y="${H - 6}" text-anchor="end" font-size="10.5" fill="#8e8e93">Step 240</text>
      ${warmupTag}
      <polyline fill="none" stroke="rgba(255,214,10,0.65)" stroke-width="1.8" stroke-dasharray="4 3" points="${lrPts}"/>
      <polyline fill="none" stroke="${lossCol}" stroke-width="2.6" stroke-linejoin="round" points="${lossPts}"/>
      <line x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${H - padB}" stroke="rgba(255,255,255,0.45)" stroke-dasharray="3 3"/>
      <circle cx="${cx.toFixed(1)}" cy="${yLoss(cur[1]).toFixed(1)}" r="4.5" fill="${lossCol}"/>
      <circle cx="${cx.toFixed(1)}" cy="${yLr(cur[2]).toFixed(1)}" r="3.5" fill="#ffd60a"/>
    </svg>`;

    const snapList = GEN_SNAPS[curLrMode];
    const snap = snapList.find(x => cur[0] <= x.maxS) || snapList[snapList.length - 1];
    $('genPhaseBadge').textContent = snap.phase;
    $('genTerminal').innerHTML = `
      <div class="pt-term-prompt"><span class="pt-tag-in">Prompt</span>大语言模型的核心</div>
      <div class="pt-term-out"><span class="pt-tag-out">Output</span><span>${esc(snap.out)}</span></div>
      <div class="pt-term-note">${esc(snap.note)}</div>`;

    const ppl = Math.exp(Math.min(10, cur[1]));
    $('curveKpis').innerHTML = `
      <div class="pt-kpi"><span>当前 Loss</span><b>${cur[1].toFixed(2)}</b></div>
      <div class="pt-kpi"><span>困惑度 PPL</span><b>${ppl >= 100 ? ppl.toFixed(0) : ppl.toFixed(2)}</b></div>
      <div class="pt-kpi"><span>学习率 η</span><b>${cur[2].toFixed(2)}e-3</b></div>`;

    $('curveFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 余弦退火学习率（Cosine Decay）</span>
        <div class="f-eq">${tex('\\eta_t = \\eta_{\\min} + \\frac{1}{2}(\\eta_{\\max} - \\eta_{\\min})\\!\\left(1 + \\cos\\!\\left(\\pi\\frac{t - T_w}{T - T_w}\\right)\\right)', true)}</div>
        <div class="f-live">${tex(`t = ${cur[0]} \\;\\Longrightarrow\\; \\eta_t = \\textcolor{#ffd60a}{${cur[2].toFixed(2)}\\times 10^{-3}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 梯度范数裁剪（Gradient Clipping）</span>
        <div class="f-eq">${tex('\\mathbf{g} \\leftarrow \\mathbf{g} \\cdot \\min\\!\\left(1,\\; \\frac{\\tau}{\\|\\mathbf{g}\\|_2}\\right)', true)}</div>
        <div class="f-live">${tex('\\tau = 1.0 \\;\\;\\text{（模长超 1.0 等比压回，防脏数据炸网）}', true)}</div>
      </div>` +
      `<div class="f-legend">
        <span class="f-leg-item">${tex('T_w')} Warmup 预热步数（24 步）</span>
        <span class="f-leg-item">${tex('\\text{PPL} = e^{\\mathcal{L}}')} Perplexity 困惑度（越接近 1 越确定）</span>
        <span class="f-leg-item">${tex('\\tau')} 梯度裁剪上限（Clip Threshold）</span>
      </div>`;
  }

  $('stepSlider').addEventListener('input', () => { stopTrainPlay(); renderCurve(); });
  document.querySelectorAll('[data-lrmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      stopTrainPlay();
      document.querySelectorAll('[data-lrmode]').forEach(x => x.classList.toggle('on', x === btn));
      curLrMode = btn.dataset.lrmode;
      renderCurve();
    });
  });
  $('trainPlayBtn').addEventListener('click', () => {
    if (trainTimer) { stopTrainPlay(); return; }
    $('stepSlider').value = '0';
    renderCurve();
    $('trainPlayBtn').textContent = '⏸ 暂停训练';
    trainTimer = setInterval(() => {
      const nxt = Number($('stepSlider').value) + 12;
      if (nxt > 240) { stopTrainPlay(); return; }
      $('stepSlider').value = String(nxt);
      renderCurve();
    }, 220);
  });
  $('trainResetBtn').addEventListener('click', () => { stopTrainPlay(); $('stepSlider').value = '0'; renderCurve(); });

  // 初始化 3 个 Demo 视图
  renderSwiglu();
  renderLoss();
  renderCurve();

  // ==========================================================
  // 接入统一引擎（Demo / Colab / Quiz + 全站术语全称表）
  // ==========================================================
  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'pretrain',
      subTabs: ['swiglu', 'loss', 'curve'],
      onStageChange: stage => { if (stage !== 'demo') stopTrainPlay(); },
      colabUrl: colabBase + '03_mini_qwen_train.ipynb',
      nextLesson: null,
      cells: [
        {
          title: '用例 1 · Shift-by-1 错位对齐（防泄题作弊）',
          hint: '切换正确错位 vs 忘记错位，看为什么忘了错位 1 格会让训练 Loss 虚假秒归零',
          modes: [
            {
              label: 'logits[:, :-1] 对齐 targets[:, 1:]（正确）',
              codeHtml:
                'x = [10, 20, 30, 40]  # 序列长度 4\n' +
                '<mark class="hl-ok">inputs, targets = x[:-1], x[1:]  # [10,20,30] -> [20,30,40]</mark>\n' +
                'assert len(inputs) == len(targets) and inputs[0] != targets[0]',
              run: () => ({
                pass: true,
                stdout: 'inputs  = [10, 20, 30]\ntargets = [20, 30, 40]\n每步用过去预测未来，3 道题严格零泄题！',
                explain: '错开 1 格后，位置 t 的输出负责猜位置 t+1 的词，与推理阶段自回归生成完全一致。'
              })
            },
            {
              label: '忘记错位（inputs == targets，故意改坏）',
              codeHtml:
                'x = [10, 20, 30, 40]\n' +
                '<mark class="hl-err">inputs, targets = x, x  # 错误：拿当前输入预测自己！</mark>\n' +
                'assert inputs[0] != targets[0]',
              run: () => ({
                pass: false,
                stdout: 'inputs  = [10, 20, 30, 40]\ntargets = [10, 20, 30, 40]\nAssertionError: 严重泄题！模型只需学恒等映射就能把 Loss 压到 0.0001，但完全不会续写！',
                explain: '忘记错位 1 格时，模型直接抄当前输入就能满分，上线推理时却一个新词都吐不出来。'
              })
            }
          ]
        },
        {
          title: '用例 2 · Weight Tying 权重初始化陷阱（std=0.02 vs std=1.0）',
          hint: '输入 Embedding 与输出 LM Head 共享权重时，若用 PyTorch 默认 N(0,1) 初始化，开局 Loss 会直接炸到 179！',
          modes: [
            {
              label: 'std = 0.02（Qwen2.5 规范）',
              codeHtml:
                'nn.init.normal_(embed.weight, mean=0.0, <mark class="hl-ok">std=0.02</mark>)\n' +
                'lm_head.weight = embed.weight  # Weight Tying\n' +
                'assert abs(init_loss - math.log(V)) &lt; 0.3  # V=198 -> ~5.29',
              run: () => ({
                pass: true,
                stdout: 'V = 198, 理论 ln(V) = 5.29\n实测开局 init_loss = 5.32（误差 0.03 < 0.30，健康！）',
                explain: 'std=0.02 让初始 logits 方差接近 0，各候选词概率接近均匀 1/V，开局 Loss 稳稳贴近 ln(V)。'
              })
            },
            {
              label: '默认 std = 1.0（踩坑对比）',
              codeHtml:
                '# 未重写 _init_weights，nn.Embedding 默认 <mark class="hl-err">N(0, 1.0)</mark>\n' +
                'lm_head.weight = embed.weight  # 128 维点积把 logits 放大到 ±200！\n' +
                'assert abs(init_loss - math.log(V)) &lt; 0.3',
              run: () => ({
                pass: false,
                stdout: 'V = 198, 理论 ln(V) = 5.29\n实测开局 init_loss = 179.49\nAssertionError: 初始 Loss 暴涨 34 倍！开局第一批梯度就会把权重踹飞！',
                explain: 'Embedding 默认 N(0,1) 在 Weight Tying 下与自己做点积，导致初始 logits 飙到上百，必须按 std=0.02 统一初始化。'
              })
            }
          ]
        },
        {
          title: '用例 3 · 梯度范数裁剪（clip_grad_norm_）',
          hint: '遇到脏数据导致某一步梯度模长突然飙到 85.0 时，对比加裁剪与不裁剪的更新步长',
          modes: [
            {
              label: 'max_norm = 1.0（安全保险丝）',
              codeHtml:
                'grad = [60.0, -60.0]  # 模长 ||g||_2 = 84.85\n' +
                '<mark class="hl-ok">scale = min(1.0, 1.0 / norm(grad))</mark>\n' +
                'clipped = [g * scale for g in grad]',
              run: () => {
                const n = Math.hypot(60, -60);
                const s = Math.min(1, 1 / n);
                return {
                  pass: true,
                  stdout: `原梯度模长 = ${n.toFixed(2)} -> 缩放系数 = ${s.toFixed(4)}\n裁剪后 = [${(60 * s).toFixed(3)}, ${(-60 * s).toFixed(3)}] (新模长 = 1.000，方向不变！)`,
                  explain: '全局范数裁剪只压缩步长不改变梯度方向，像电路保险丝一样防止偶发尖峰梯度毁掉整晚训练。'
                };
              }
            },
            {
              label: '不裁剪（裸奔对比）',
              codeHtml:
                'grad = [60.0, -60.0]  # 模长 ||g||_2 = 84.85\n' +
                '<mark class="hl-err"># 未调用 clip_grad_norm_，直接一步更新权重</mark>\n' +
                'assert norm(grad) &lt;= 1.0',
              run: () => ({
                pass: false,
                stdout: '未裁剪梯度模长 = 84.85\nAssertionError: 参数单步剧烈跳变，引发 Loss 突刺（Loss Spike）甚至 NaN 崩盘！',
                explain: '大模型预训练语料难免混入异常样本，不加梯度裁剪很容易在中途突然出现 Loss 飙升不可恢复。'
              })
            }
          ]
        }
      ],
      quizzes: [
        {
          q: '现代大模型（Qwen / Llama）的 SwiGLU 前馈层相比老式两层 MLP，为什么多出第 3 个矩阵 $W_{\\text{gate}}$？',
          options: [
            '为了把参数量翻倍以便强行塞进更多 GPU 显存',
            '提供一条经 $\\operatorname{SiLU}$ 激活的软门控开关，按当前上下文动态放行或关断升维后的知识通道',
            '因为现代 GPU 硬件指令集只支持 3 的倍数个线性层'
          ],
          answer: 1,
          explain: 'SwiGLU 用 $\\operatorname{SiLU}(W_{\\text{gate}}\\mathbf{x}) \\odot (W_{\\text{up}}\\mathbf{x})$ 实现上下文相关的动态特征筛选，在同等参数预算下效果显著优于传统 ReLU MLP。'
        },
        {
          q: '为什么 24 层以上深层 Transformer 几乎全采用 Pre-Norm（$\\mathbf{x} + F(\\operatorname{Norm}(\\mathbf{x}))$）而非老式 Post-Norm？',
          options: [
            'Pre-Norm 反向传播自带恒等分支 $\\mathbf{I}$，梯度可无衰减直通底层，训练极稳',
            '因为 Post-Norm 无法在推理时启用 KV Cache 加速',
            '因为 Pre-Norm 可以省掉全部残差加法运算'
          ],
          answer: 0,
          explain: 'Pre-Norm 把归一化移出残差主干，使 $\\frac{\\partial \\mathbf{h}_{\\ell+1}}{\\partial \\mathbf{h}_\\ell} = \\mathbf{I} + \\frac{\\partial F}{\\partial \\mathbf{h}_\\ell}$，彻底缓解深层梯度消失。'
        },
        {
          q: '预训练构造 Shift-by-1 样本时，如果写错代码忘了错开 1 格（拿位置 $t$ 的 logits 直接预测 $x_t$ 本身），会发生什么？',
          options: [
            'PyTorch 会立即报错维度不匹配，根本无法运行',
            '模型学会「把输入原样照抄」，训练 Loss 迅速虚降到近 0，但推理时完全不会预测下一词',
            '模型训练速度会恰好提升 2 倍且生成质量更好'
          ],
          answer: 1,
          explain: '维度完全一样所以代码不会报错，但输入直接泄露了答案，模型学会恒等拷贝导致彻底作废。'
        },
        {
          q: '词表大小 $V = 200$ 的模型刚随机初始化完成（尚未训练），第 0 步交叉熵 Loss 理论健康值约是多少？',
          options: [
            '接近 $0.0$（越小说明初始化越好）',
            '接近 $\\ln(200) \\approx 5.30$（各词初始概率均匀接近 $1/V$）',
            '接近 $200.0$（等于词表大小本身）'
          ],
          answer: 1,
          explain: '随机初始化时模型对每个词一无所知，$P \\approx 1/V$，故 $\\mathcal{L} = -\\ln(1/V) = \\ln(V)$；若开局飙到 100+，说明初始化方差过大（常见于 Weight Tying 坑）。'
        },
        {
          q: 'Qwen2.5-0.5B 开启 Weight Tying（输入 Embedding 与输出 LM Head 共享同一张矩阵）最核心的收益是什么？',
          options: [
            '词表矩阵 $[151936, 896]$ 原本占约 260 MB，共享一份直接省掉近一半参数量与显存',
            '可以让输入序列长度直接突破 100 万 Token 限制',
            '让模型在预训练时不再需要计算 Softmax'
          ],
          answer: 0,
          explain: '小参数模型词表占比极高，输入查表与输出打分本就是同一词向量空间的双向映射，共享权重既省显存又加快收敛。'
        },
        {
          q: '预训练开局为什么要加一段 Linear Warmup（线性预热）而不是第 0 步直接上最大学习率？',
          options: [
            '为了给显卡留出 5 分钟升温时间防止过冷',
            '刚初始化时权重混乱、Adam 二阶矩估计不稳，先用小步长稳住梯度方向再放大步长，防止开局炸飞权重',
            '因为 Cosine 余弦函数在 $t = 0$ 处数学无定义'
          ],
          answer: 1,
          explain: 'Warmup 避开初始化初期剧烈且嘈杂的大梯度冲击，随后再按 Cosine 曲线平滑降学习率，兼顾前期快跑与后期精细收敛。'
        }
      ]
    });

    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'SwiGLU', 'SiLU', 'FFN', 'MLP', 'Residual', 'Pre-Norm', 'Post-Norm',
        'RMSNorm', 'Cross-Entropy', 'Weight Tying', 'Embedding', 'LM Head',
        'Softmax', 'Warmup', 'Cosine Decay', 'Gradient Clipping', 'NaN', 'GPU'
      ], 'glossaryHost');
    }
  }
})();
