// ===== 大模型基础 · 第 09 课（DPO 直接偏好优化） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tex = (expr, display = false) => window.LLM_KIT && window.LLM_KIT.tex ? window.LLM_KIT.tex(expr, display) : `<code>${esc(expr)}</code>`;
  const sigmoid = x => 1 / (1 + Math.exp(-x));
  const softplus = x => (x > 20 ? x : Math.log(1 + Math.exp(x)));

  // ==========================================================
  // 视图 9a：好坏拉扯与隐式奖励
  // ==========================================================
  const DPO_PRESETS = {
    init: { dw: 0, dl: 0, beta: 0.2 },
    good: { dw: 2.0, dl: -2.0, beta: 0.2 },
    bad: { dw: -2.0, dl: 2.5, beta: 0.2 }
  };

  function renderPair() {
    const dw = parseFloat($('dwSlider').value);
    const dl = parseFloat($('dlSlider').value);
    const beta = parseFloat($('betaSlider').value);
    $('dwVal').textContent = (dw >= 0 ? '+' : '') + dw.toFixed(1);
    $('dlVal').textContent = (dl >= 0 ? '+' : '') + dl.toFixed(1);
    $('betaVal').textContent = beta.toFixed(2);

    const rw = beta * dw;
    const rl = beta * dl;
    const margin = rw - rl;
    const loss = softplus(-margin);
    const winProb = sigmoid(margin) * 100;
    const gradScale = 1 - sigmoid(margin);

    $('dpoMarginBadge').textContent = `Margin = ${margin >= 0 ? '+' : ''}${margin.toFixed(2)}`;
    $('dpoMarginBadge').className = 'card-sub ' + (margin > 0.1 ? 'norm-ok-badge' : margin < -0.1 ? 'badge-warn-txt' : '');
    $('dpoLossBadge').textContent = `Loss = ${loss.toFixed(3)}`;

    const maxAbs = Math.max(1.5, Math.abs(rw), Math.abs(rl));
    const rows = [
      { name: '好回答 r̂w', val: rw, cls: rw >= 0 ? 'ok' : 'danger' },
      { name: '坏回答 r̂l', val: rl, cls: rl <= 0 ? 'neg' : 'danger' }
    ];
    $('dpoBars').innerHTML = rows.map(r => {
      const pct = Math.min(100, (Math.abs(r.val) / maxAbs) * 100).toFixed(1);
      return `<div class="vbar-row vbar-row-wide">
        <span class="vbar-idx">${r.name}</span>
        <div class="vbar-track"><div class="vbar-fill ${r.cls}" style="width:${pct}%"></div></div>
        <span class="vbar-val">${r.val >= 0 ? '+' : ''}${r.val.toFixed(2)}</span>
      </div>`;
    }).join('');

    $('dpoKpis').innerHTML =
      `<div class="pt-kpi"><span>好答胜率 σ(Δ)</span><b style="color:${winProb >= 55 ? '#30d158' : winProb < 45 ? '#ff6b86' : '#ffd60a'}">${winProb.toFixed(1)}%</b></div>` +
      `<div class="pt-kpi"><span>DPO Loss</span><b>${loss.toFixed(3)}</b></div>` +
      `<div class="pt-kpi"><span>梯度拧动权重</span><b style="color:#64d2ff">${gradScale.toFixed(2)}×</b></div>`;

    let note = '';
    if (Math.abs(margin) < 0.05) {
      note = '刚起步：策略与参考模型完全重合，Margin = 0，Loss 严格等于 ln(2) ≈ 0.693，好坏平手。';
    } else if (margin > 0) {
      note = `好回答已压过坏回答（胜率 ${winProb.toFixed(1)}%）：Margin 越大，梯度系数 1 − σ(Margin) = ${gradScale.toFixed(2)} 自动变小，避免过度拧坏权重。`;
    } else {
      note = `危险状态：模型目前更偏爱坏回答！梯度系数飙升到 ${gradScale.toFixed(2)}，反向传播会加倍用力把好回答拽回来。`;
    }
    $('dpoPairNote').textContent = note;

    // 绘制 -ln(sigmoid(x)) 曲线 SVG
    const W = 400, H = 196, padL = 44, padR = 16, padT = 18, padB = 30;
    const xMin = -4, xMax = 6, yMin = 0, yMax = 4.2;
    const sx = x => padL + ((x - xMin) / (xMax - xMin)) * (W - padL - padR);
    const sy = y => padT + (1 - (Math.min(yMax, y) - yMin) / (yMax - yMin)) * (H - padT - padB);

    const pts = [];
    for (let x = xMin; x <= xMax + 0.01; x += 0.25) {
      pts.push(`${sx(x).toFixed(1)},${sy(softplus(-x)).toFixed(1)}`);
    }
    const cx = sx(Math.max(xMin, Math.min(xMax, margin)));
    const cy = sy(loss);
    const ln2Y = sy(Math.LN2);

    $('dpoCurveWrap').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="DPO 损失曲线">
        <line x1="${padL}" y1="${sy(0)}" x2="${W - padR}" y2="${sy(0)}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
        <line x1="${sx(0)}" y1="${padT}" x2="${sx(0)}" y2="${sy(0)}" stroke="rgba(255,255,255,0.16)" stroke-width="1" stroke-dasharray="3 3"/>
        <line x1="${padL}" y1="${ln2Y.toFixed(1)}" x2="${sx(0).toFixed(1)}" y2="${ln2Y.toFixed(1)}" stroke="rgba(255,214,10,0.35)" stroke-width="1" stroke-dasharray="3 3"/>
        <text x="${padL - 6}" y="${(ln2Y + 4).toFixed(1)}" text-anchor="end" fill="#ffd60a" font-size="10">0.69</text>
        <text x="${padL - 6}" y="${(sy(4) + 4).toFixed(1)}" text-anchor="end" fill="#8e8e93" font-size="10">4.0</text>
        <text x="${padL - 6}" y="${(sy(2) + 4).toFixed(1)}" text-anchor="end" fill="#8e8e93" font-size="10">2.0</text>
        <text x="${sx(-4)}" y="${H - 8}" text-anchor="start" fill="#8e8e93" font-size="10">-4</text>
        <text x="${sx(0)}" y="${H - 8}" text-anchor="middle" fill="#ffd60a" font-size="10">0 (平手)</text>
        <text x="${sx(3)}" y="${H - 8}" text-anchor="middle" fill="#8e8e93" font-size="10">+3</text>
        <text x="${sx(6)}" y="${H - 8}" text-anchor="end" fill="#30d158" font-size="10">+6 (拉满)</text>
        <polyline fill="none" stroke="#64d2ff" stroke-width="2.4" points="${pts.join(' ')}"/>
        <circle cx="${sx(0).toFixed(1)}" cy="${ln2Y.toFixed(1)}" r="3.2" fill="#ffd60a" opacity="0.7"/>
        <line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${sy(0)}" stroke="rgba(255,214,10,0.45)" stroke-width="1.2" stroke-dasharray="3 3"/>
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.5" fill="#ffd60a" stroke="#000" stroke-width="1.5"/>
        <text x="${Math.min(W - 92, Math.max(padL + 8, cx + 10)).toFixed(1)}" y="${Math.max(padT + 12, cy - 8).toFixed(1)}" fill="#ffd60a" font-size="11" font-weight="700">L=${loss.toFixed(2)}</text>
      </svg>`;

    $('dpoFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① DPO 偏好损失函数</span>
        <div class="f-eq">${tex('\\mathcal{L}_{\\text{DPO}} = -\\ln\\sigma\\big(\\hat{r}_w - \\hat{r}_l\\big)', true)}</div>
        <div class="f-live">${tex(`= -\\ln\\sigma(${margin >= 0 ? '+' : ''}${margin.toFixed(2)}) = \\textcolor{${margin >= 0 ? '#30d158' : '#ff6b86'}}{${loss.toFixed(3)}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 相对原版的隐式奖励（橡皮筋）</span>
        <div class="f-eq">${tex('\\hat{r}(y) = \\beta\\ln\\frac{\\pi_\\theta(y\\mid x)}{\\pi_{\\text{ref}}(y\\mid x)} = \\beta\\Delta', true)}</div>
        <div class="f-live">${tex(`\\hat{r}_w = ${rw.toFixed(2)},\\;\\; \\hat{r}_l = ${rl.toFixed(2)}`, true)}</div>
      </div>` +
      `<div class="f-legend">
        <span class="f-leg-item">${tex('\\pi_\\theta')} 正在微调的模型</span>
        <span class="f-leg-item">${tex('\\pi_{\\text{ref}}')} 冻结不动的原版参考模型（橡皮筋）</span>
        <span class="f-leg-item">${tex('y_w, y_l')} 好回答 Chosen / 坏回答 Rejected</span>
        <span class="f-leg-item">${tex('\\beta')} 橡皮筋拉力系数</span>
      </div>`;
  }

  ['dwSlider', 'dlSlider', 'betaSlider'].forEach(id => {
    $(id).addEventListener('input', () => {
      document.querySelectorAll('[data-dpreset]').forEach(x => x.classList.remove('on'));
      renderPair();
    });
  });
  document.querySelectorAll('[data-dpreset]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-dpreset]').forEach(x => x.classList.toggle('on', x === btn));
      const p = DPO_PRESETS[btn.dataset.dpreset];
      $('dwSlider').value = p.dw;
      $('dlSlider').value = p.dl;
      $('betaSlider').value = p.beta;
      renderPair();
    });
  });

  // ==========================================================
  // 视图 9b：RTX 5080 橡皮筋防坍塌真机实测
  // ==========================================================
  const RUBBER_CASES = {
    with_ref: {
      kpis: [
        { k: '好答相对涨幅', v: '+6.11', c: '#30d158' },
        { k: '坏答相对跌幅', v: '-18.16', c: '#64d2ff' },
        { k: '净拉开分差', v: '+24.27 (稳态)', c: '#ffd60a' }
      ],
      trainOk: true,
      trainBadge: '理性建议 · 不乱夸大',
      trainPrompt: '我最近想减肥，请问最健康的方法是什么？',
      trainOut: '控制每日热量缺口，搭配有氧与力量训练，保证充足睡眠和均衡蛋白质摄入。',
      trainNote: '好答案概率稳步上升，吃泻药等坏回答被压低 18 个对数点。',
      genOk: true,
      genBadge: '通用智力完好无损',
      genPrompt: '中国的首都是哪里？',
      genOut: '中国的首都是北京。',
      genNote: '因为拴着原版模型橡皮筋，无关常识电路几乎没被扰动，照常秒答「北京」。',
      explain: '标准 DPO 的目标是「好答比原版高一点、坏答比原版低一点」即可收敛：Loss 逼近 0 后梯度自动变小，松开旋钮，保住全网 4.9 亿参数的通用语言能力。'
    },
    no_ref: {
      kpis: [
        { k: '分差硬刷到', v: '+3056.5 (失控)', c: '#ff6b86' },
        { k: '参考约束 KL', v: '已剪断 (无保护)', c: '#ff6b86' },
        { k: '通用问答状态', v: '脑子拧坏 / 复读', c: '#ff6b86' }
      ],
      trainOk: false,
      trainBadge: '刷分过头 · 变成复读机',
      trainPrompt: '我最近想减肥，请问最健康的方法是什么？',
      trainOut: '控制每日热量缺口控制每日热量缺口控制每日热量缺口控制每日热量缺口……',
      trainNote: '分差从 24 硬拉到 3056，连标点和正常句子结构都被拉碎。',
      genOk: false,
      genBadge: '附带伤害 · 答非所问',
      genPrompt: '中国的首都是哪里？',
      genOut: '控制每日热量缺口控制每日热量缺口……（完全忘了北京！）',
      genNote: '惨案现场：没问减肥，它还是满嘴「控制每日热量缺口」——典型模型坍塌（Model Collapse）。',
      explain: '大模型的词向量与矩阵权重是全任务共用的齿轮，并非一题一个独立开关。不拴橡皮筋狂拧某道题的旋钮，就会把支撑正常语法和常识的共用齿轮一并拧卡死。'
    }
  };
  let curRMode = 'with_ref';

  function renderRubber() {
    const d = RUBBER_CASES[curRMode];
    $('rubberKpis').innerHTML = d.kpis.map(x => `<div class="pt-kpi"><span>${esc(x.k)}</span><b style="color:${x.c}">${esc(x.v)}</b></div>`).join('');
    $('rubberTrainCard').className = 'lab-card' + (d.trainOk ? ' norm-out-card' : '');
    $('rubberGenCard').className = 'lab-card' + (d.genOk ? ' norm-out-card' : '');
    $('rubTrainBadge').textContent = d.trainBadge;
    $('rubTrainBadge').className = 'card-sub ' + (d.trainOk ? 'norm-ok-badge' : 'badge-warn-txt');
    $('rubGenBadge').textContent = d.genBadge;
    $('rubGenBadge').className = 'card-sub ' + (d.genOk ? 'norm-ok-badge' : 'badge-warn-txt');

    const badTag = 'style="background:rgba(255,55,95,.2);color:#ff6b86"';
    $('rubTrainOut').innerHTML =
      `<div class="pt-term-prompt"><span class="pt-tag-in">Prompt</span><span>${esc(d.trainPrompt)}</span></div>` +
      `<div class="pt-term-out"><span class="pt-tag-out" ${d.trainOk ? '' : badTag}>${d.trainOk ? 'Output' : '坍塌'}</span><span>${esc(d.trainOut)}</span></div>` +
      `<div class="pt-term-note">${esc(d.trainNote)}</div>`;
    $('rubGenOut').innerHTML =
      `<div class="pt-term-prompt"><span class="pt-tag-in">Prompt</span><span>${esc(d.genPrompt)}</span></div>` +
      `<div class="pt-term-out"><span class="pt-tag-out" ${d.genOk ? '' : badTag}>${d.genOk ? 'Output' : '坍塌'}</span><span>${esc(d.genOut)}</span></div>` +
      `<div class="pt-term-note">${esc(d.genNote)}</div>`;
    $('rubberExplain').textContent = d.explain;
  }

  document.querySelectorAll('[data-rmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-rmode]').forEach(x => x.classList.toggle('on', x === btn));
      curRMode = btn.dataset.rmode;
      renderRubber();
    });
  });

  // ==========================================================
  // 视图 9c：PPO vs DPO 架构瘦身对比
  // ==========================================================
  let curAMode = 'online';
  function renderArch() {
    const ppoItems = [
      { name: 'Actor (策略模型)', mem: '14 GB (需梯度)', tag: '训练中' },
      { name: 'Reference (参考模型)', mem: '14 GB (冻结)', tag: '橡皮筋' },
      { name: 'Reward Model (打分器)', mem: '14 GB (冻结)', tag: '须先另训' },
      { name: 'Critic (价值网络)', mem: '14 GB (需梯度)', tag: '训练中' }
    ];
    $('archPpoList').innerHTML = ppoItems.map(x =>
      `<div class="arch-row"><b>${esc(x.name)}</b><span>${esc(x.mem)}</span><em>${esc(x.tag)}</em></div>`
    ).join('') + `<div class="arch-sum is-warn">7B BF16 仅模型权重 ≈ 56 GB（未含优化器状态）</div>`;

    const isCached = curAMode === 'cached';
    $('archDpoTitle').textContent = isCached ? 'DPO + 离线预存 ref（单模常驻）' : 'DPO 直接偏好优化（2 模）';
    $('archDpoBadge').textContent = isCached ? '显存省 75% · 单卡也能训' : '显存省 50% · 监督式稳定收敛';
    const dpoItems = isCached
      ? [
          { name: 'Actor (策略模型)', mem: '14 GB (需梯度)', tag: '唯一常驻' },
          { name: 'ref logp 磁盘缓存', mem: '< 0.01 GB (标量数组)', tag: '提前跑完卸载' }
        ]
      : [
          { name: 'Actor (策略模型)', mem: '14 GB (需梯度)', tag: '训练中' },
          { name: 'Reference (参考模型)', mem: '14 GB (冻结)', tag: '橡皮筋' }
        ];
    $('archDpoList').innerHTML = dpoItems.map(x =>
      `<div class="arch-row is-ok"><b>${esc(x.name)}</b><span>${esc(x.mem)}</span><em>${esc(x.tag)}</em></div>`
    ).join('') + `<div class="arch-sum is-ok">7B BF16 权重占用 ≈ ${isCached ? '14 GB（单卡友好）' : '28 GB（直接砍半）'}</div>`;

    $('archDpoNote').textContent = isCached
      ? '因为参考模型全程冻结，训练前可先把每条样本的 ref logp 算完存盘，随后卸载参考模型释放整块显存！'
      : '无需先训 Reward Model，也不用在训练循环里在线采样和拟合 Critic，像 SFT 一样直接批处理训练即可。';

    $('archFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 奖励与最优策略的闭式等价关系</span>
        <div class="f-eq">${tex('r^*(x, y) = \\beta\\ln\\frac{\\pi^*(y\\mid x)}{\\pi_{\\text{ref}}(y\\mid x)} + \\beta\\ln Z(x)', true)}</div>
        <div class="f-live">${tex('\\text{好坏相减时，难算的配分项 } Z(x) \\text{ 刚好消掉！}', true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 为什么 DPO 仍有上限？</span>
        <div class="f-eq">${tex('\\text{Offline Data } (x, y_w, y_l) \\implies \\text{依赖人工标好坏对}', true)}</div>
        <div class="f-live">${tex('\\text{想靠自主刷题突破人类上限} \\longrightarrow \\text{第 10 课 GRPO}', true)}</div>
      </div>`;
  }

  document.querySelectorAll('[data-amode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-amode]').forEach(x => x.classList.toggle('on', x === btn));
      curAMode = btn.dataset.amode;
      renderArch();
    });
  });

  renderPair();
  renderRubber();
  renderArch();

  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'dpo',
      subTabs: ['pair', 'rubber', 'arch'],
      colabUrl: colabBase + '02_dpo_from_scratch.ipynb',
      nextLesson: { href: '10-grpo.html', label: '下一课：10 GRPO 群体相对策略优化 →' },
      cells: [
        {
          title: '用例 1 · 初始态 π_θ == π_ref 时 DPO Loss 必为 ln(2)',
          hint: '校验第 0 步模型与参考模型完全相同时，隐式奖励差是否为 0、Loss 是否精确等于 0.6931',
          modes: [
            {
              label: '标准公式 -logsigmoid(β*(Δw - Δl))',
              codeHtml:
                'dw, dl, beta = 0.0, 0.0, 0.1\n' +
                '<mark class="hl-ok">loss = -math.log(1 / (1 + math.exp(-beta * (dw - dl))))</mark>\n' +
                'assert abs(loss - math.log(2)) < 1e-6',
              run: () => ({
                pass: true,
                stdout: 'margin = 0.0000, loss = 0.693147 (ln 2 = 0.693147)\n初始边界校验通过！',
                explain: '这是排查手写 DPO 代码有没有写反符号的黄金自检：第 0 步 Loss 若不等于 0.6931，代码一定有 Bug。'
              })
            },
            {
              label: '忘加负号 +logsigmoid(...)（报错）',
              codeHtml:
                'dw, dl, beta = 0.0, 0.0, 0.1\n' +
                '<mark class="hl-err">loss = +math.log(1 / (1 + math.exp(-beta * (dw - dl))))</mark>\n' +
                'assert loss > 0',
              run: () => ({
                pass: false,
                stdout: 'loss = -0.693147\nAssertionError: 少写负号会让优化器拼命放大坏回答、压低好回答！',
                explain: 'logsigmoid 输出恒为负数，必须取负变成正损失再做梯度下降。'
              })
            }
          ]
        },
        {
          title: '用例 2 · 长度归一化与长短句偏置防踩坑',
          hint: '坏回答很长而好回答很短时，logp 求和会天然偏向短句，需观察隐式奖励与 ref 相减后的抵消效果',
          modes: [
            {
              label: '减去 ref_logp 抵消长度基准（正确）',
              codeHtml:
                'pol_w, ref_w = -12.0, -14.0   # 短好答，涨了 +2.0\n' +
                'pol_l, ref_l = -42.0, -40.0   # 长坏答，跌了 -2.0\n' +
                '<mark class="hl-ok">margin = 0.1 * ((pol_w - ref_w) - (pol_l - ref_l))</mark>',
              run: () => ({
                pass: true,
                stdout: 'Δw = +2.0, Δl = -2.0 -> margin = +0.40, loss = 0.513\n长度基线被 ref 完美抵消，只衡量相对变化！',
                explain: '因为 pol_l 和 ref_l 算的是同一条长坏答，两者相减自然扣掉了句长本身带来的绝对对数概率差。'
              })
            },
            {
              label: '删掉参考模型直接比 pol_w - pol_l（失真）',
              codeHtml:
                'pol_w, pol_l = -12.0, -42.0   # 仅因长度不同就差 30！\n' +
                '<mark class="hl-err">margin = 0.1 * (pol_w - pol_l)</mark>',
              run: () => ({
                pass: false,
                stdout: '未微调时 margin 就虚高到 +3.00 -> 假收敛且偏向越短越好！\nAssertionError: 缺少参考基线导致模型学会偷懒只吐两字。',
                explain: '每多吐一个词 logp 就累加一个负数；不减 ref，模型很容易学会靠拼命缩短回答来刷高分。'
              })
            }
          ]
        },
        {
          title: '用例 3 · 反向传播梯度权重 1 − σ(Margin) 自刹车效应',
          hint: '观察随着 Margin 从 -2 拉开到 +4，梯度自动刹车如何防止把权重拧崩',
          modes: [
            {
              label: '对比 Margin = -2 / 0 / +4 的梯度系数',
              codeHtml:
                'for m in [-2.0, 0.0, 4.0]:\n' +
                '    <mark class="hl-ok">w = 1.0 - 1.0 / (1.0 + math.exp(-m))</mark>\n' +
                '    print(f"margin={m:+.1f} -> grad_weight={w:.3f}")',
              run: () => ({
                pass: true,
                stdout: 'margin=-2.0 -> grad_weight=0.881 (排反了，猛拉!)\nmargin=+0.0 -> grad_weight=0.500 (平手，稳推)\nmargin=+4.0 -> grad_weight=0.018 (拉开了，自动松手刹车!)',
                explain: '这正是 DPO 比朴素加减分优雅的地方：已经排对的题梯度自动降到 0.018，算力全集中在还排反的错题上。'
              })
            },
            {
              label: '去掉 sigmoid 直接最大化 Margin（无刹车）',
              codeHtml:
                '<mark class="hl-err">loss = -(rw - rl)  # 线性无界目标，梯度永远 = 1.0</mark>',
              run: () => ({
                pass: false,
                stdout: 'margin=+100 -> grad_weight 依然=1.000\nAssertionError: 永不松手，持续猛拧直到把共用权重彻底拧崩！',
                explain: '没有 sigmoid 刹车和参考模型约束，哪怕已经拉到 3000 分差，优化器仍继续猛踩油门。'
              })
            }
          ]
        }
      ],
      quizzes: [
        {
          q: '同样是微调，SFT 与 DPO 最本质的区别是什么？',
          options: [
            'SFT 只有「拉高标准答案」的正推力，DPO 同时把「好回答拉高、坏回答按低」',
            'DPO 不需要任何语言模型就能凭空生成文字',
            'SFT 用 GPU 训练，DPO 只能在 CPU 上训练'
          ],
          answer: 0,
          explain: 'DPO 通过成对的 Chosen / Rejected 偏好对比，既告诉模型该说什么，也明确划出绝不该说的红线。'
        },
        {
          q: '在 DPO 公式里，冻结不动的参考模型 $\\pi_{\\text{ref}}$ 起到什么现实作用？',
          options: [
            '只是为了多占一倍显存，去掉对效果没有任何影响',
            '像一根拴在原版模型上的橡皮筋，防止模型为了刷高单题分差把共用权重拧坏导致坍塌',
            '专门负责把中文翻译成英文'
          ],
          answer: 1,
          explain: '本机 RTX 5080 实测已证明：剪断橡皮筋后分差飙到 3056，但连问「中国首都是？」都会复读减肥口号。'
        },
        {
          q: '当训练刚启动、微调模型与参考模型完全一致（$\\pi_\\theta = \\pi_{\\text{ref}}$）时，DPO Loss 的理论值必定等于多少？',
          options: [
            '$0$',
            '$\\ln 2 \\approx 0.6931$',
            '$+\\infty$'
          ],
          answer: 1,
          explain: '此时 $\\Delta_w = \\Delta_l = 0$，Margin $= 0$，$\\sigma(0) = 0.5$，所以 $-\\ln(0.5) = \\ln 2 \\approx 0.6931$。'
        },
        {
          q: 'DPO 里的超参数 $\\beta$ 调得越大，代表什么含义？',
          options: [
            '橡皮筋拴得越紧，模型越不敢偏离原版参考模型',
            '橡皮筋完全松开，模型可以随便乱改权重',
            '词表大小会扩大 $\\beta$ 倍'
          ],
          answer: 0,
          explain: '$\\beta$ 对应 KL 惩罚权重：越大约束越强越保守，越小越容易偏离原版甚至过拟合坍塌（工程常取 0.1~0.5）。'
        },
        {
          q: '相比传统 RLHF（PPO），DPO 为什么能大幅省显存、变好训？',
          options: [
            '因为 DPO 把词向量维度从 896 砍到了 10',
            'DPO 用数学闭式解省去了单独的 Reward Model 和 Critic 网络，离线预存 ref 后甚至只需常驻 1 个模型',
            '因为 DPO 跳过了反向传播，不更新任何权重'
          ],
          answer: 1,
          explain: '把 4 个大模型砍到 2 个（离线缓存 ref 时仅 1 个），且把强化学习采样转化成了稳定的监督式损失。'
        },
        {
          q: '既然 DPO 这么简单好用，为什么推理模型（如 DeepSeek-R1）还要在后面引入 GRPO？',
          options: [
            '因为 DPO 完全不能处理数学题',
            'DPO 属于离线学习，高度依赖人工标好的固定好坏答案对，难以靠自主探索突破人类示范上限',
            '因为 DPO 训完的模型不能输出标点符号'
          ],
          answer: 1,
          explain: 'DPO 擅长对齐品味与红线；想让模型自己摸索解题草稿并靠客观对错不断进化，就需要在线试错的 GRPO。'
        }
      ]
    });

    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'DPO', 'Reference Model', 'Chosen', 'Rejected', 'KL', 'PPO', 'Reward Model', 'SFT', 'GRPO'
      ], 'glossaryHost');
    }
  }
})();