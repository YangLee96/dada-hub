// ===== 大模型基础 · 第 10 课（GRPO 群体相对策略优化） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tex = (expr, display = false) => window.LLM_KIT && window.LLM_KIT.tex ? window.LLM_KIT.tex(expr, display) : `<code>${esc(expr)}</code>`;

  // ==========================================================
  // 视图 10a：4 分身组内相对优势
  // ==========================================================
  const G_PRESETS = {
    step3: [0.40, 0.40, 1.00, 0.40],
    step5: [1.00, 0.15, 1.00, 0.40],
    flat: [0.40, 0.40, 0.40, 0.40],
    early: [0.00, 0.15, 0.00, 0.15]
  };

  function renderGroup() {
    const rs = [0, 1, 2, 3].map(i => {
      const v = parseFloat($(`r${i}`).value);
      $(`r${i}v`).textContent = v.toFixed(2);
      return v;
    });
    const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
    const variance = rs.reduce((a, x) => a + (x - mean) ** 2, 0) / rs.length;
    const std = Math.sqrt(variance);
    const isFlat = std < 1e-6;
    const advs = isFlat ? [0, 0, 0, 0] : rs.map(r => (r - mean) / (std + 1e-8));

    $('grpoStatBadge').textContent = `均值 ${mean.toFixed(2)} · 标准差 ${std.toFixed(2)}`;
    $('grpoActBadge').textContent = isFlat ? '全同分：直接跳过更新' : '奖优罚劣：有效更新';
    $('grpoActBadge').className = 'card-sub ' + (isFlat ? 'badge-warn-txt' : 'norm-ok-badge');

    const maxA = Math.max(1.8, ...advs.map(Math.abs));
    $('grpoAdvBars').innerHTML = advs.map((a, i) => {
      const pct = Math.min(100, (Math.abs(a) / maxA) * 100).toFixed(1);
      const pos = a > 1e-4, neg = a < -1e-4;
      const cls = pos ? 'is-pos' : neg ? 'is-neg' : 'is-zero';
      const tag = pos ? '放大概率 ↑' : neg ? '压低概率 ↓' : '零信号跳过';
      return `<div class="adv-row ${cls}">
        <span class="adv-name">分身 ${i + 1}</span>
        <div class="adv-track">
          <div class="adv-half adv-left">${neg ? `<div class="adv-bar neg" style="width:${pct}%"></div>` : ''}</div>
          <span class="adv-mid"></span>
          <div class="adv-half adv-right">${pos ? `<div class="adv-bar pos" style="width:${pct}%"></div>` : ''}</div>
        </div>
        <span class="adv-val">${a >= 0 ? '+' : ''}${a.toFixed(2)}</span>
        <span class="adv-act">${tag}</span>
      </div>`;
    }).join('');

    $('grpoGroupNote').textContent = isFlat
      ? '触发零方差保护：4 个分身得分完全一样（全对或全错），没有相对优劣信号，直接跳过本步梯度（防除以 0 产生 NaN）。'
      : `本组共产生 ${advs.filter(x => x > 0).length} 个正优势分身与 ${advs.filter(x => x < 0).length} 个负优势分身，所有优势总和严格等于 0，无需独立 Critic 模型。`;

    $('grpoFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 组内相对优势（替代 Critic 价值网络）</span>
        <div class="f-eq">${tex('A_i = \\frac{r_i - \\bar{r}}{\\sigma_r + \\varepsilon}', true)}</div>
        <div class="f-live">${tex(`\\bar{r} = ${mean.toFixed(2)},\\;\\; \\sigma_r = ${std.toFixed(2)},\\;\\; \\sum A_i = 0`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 零方差跳过条件</span>
        <div class="f-eq">${tex('\\sigma_r < 10^{-6} \\implies \\text{skip step (防除零与无效更新)}', true)}</div>
        <div class="f-live">${tex(isFlat ? '\\text{当前状态：}\\textcolor{#ff6b86}{\\text{已拦截跳过}}' : '\\text{当前状态：}\\textcolor{#30d158}{\\text{放行并更新策略权重}}', true)}</div>
      </div>` +
      `<div class="f-legend">
        <span class="f-leg-item">${tex('r_i')} 第 i 个分身拿到的客观裁判得分</span>
        <span class="f-leg-item">${tex('\\bar{r},\\,\\sigma_r')} 本组均值与标准差</span>
        <span class="f-leg-item">${tex('A_i')} 相对优势（正=鼓励，负=压低）</span>
      </div>`;
  }

  [0, 1, 2, 3].forEach(i => {
    $(`r${i}`).addEventListener('input', () => {
      document.querySelectorAll('[data-gpreset]').forEach(x => x.classList.remove('on'));
      renderGroup();
    });
  });
  document.querySelectorAll('[data-gpreset]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-gpreset]').forEach(x => x.classList.toggle('on', x === btn));
      const vals = G_PRESETS[btn.dataset.gpreset];
      vals.forEach((v, i) => { $(`r${i}`).value = v.toFixed(2); });
      renderGroup();
    });
  });

  // ==========================================================
  // 视图 10b：RTX 5080 实测涌现（0/6 → 6/6）
  // ==========================================================
  const EMERGE_CASES = [
    {
      q: '计算 (13 + 6) * 4 的精确值',
      ans: 76,
      before: '[答案] 70',
      beforeNote: '不打草稿直接硬心算，一步跨两道算术，算成 70（正确答案 76）。仅沾到 [答案] 标签拿 0.15 分。',
      after: '[思考] 首先计算括号内的加法：13 + 6 = 19，然后将结果与 4 相乘：19 × 4 = 76\n[答案] 76',
      afterNote: '先吐出中间结果 19，下一轮前向再看着 19 算 19×4=76，白嫖额外 24 层深度，拿到 1.00 满分！'
    },
    {
      q: '计算 (11 + 7) * 3 的精确值',
      ans: 54,
      before: '[答案] 52',
      beforeNote: '单次前向直接硬猜成 52（正确答案 54），缺少中间草稿态导致进位出错。',
      after: '[思考] 先算括号内 11 + 7 = 18，再计算 18 × 3 = 54\n[答案] 54',
      afterNote: '稳稳拆成两步：先写 18 再乘 3 得 54，规范思考与结果全对，1.00 满分。'
    },
    {
      q: '计算 (15 + 8) * 4 的精确值',
      ans: 92,
      before: '[答案] 88',
      beforeNote: '单次前向直接蒙成 88（正确答案 92），原版 0.5B 在 6 道测试新题中 0 题做对。',
      after: '[思考] 计算括号内 15 + 8 = 23，再把 23 乘以 4 得到 92\n[答案] 92',
      afterNote: '完全未在训练集中见过的新数字组合，泛化出稳定拆解流程，6/6 全对收官！'
    }
  ];
  let curQCase = 0;

  function renderEmerge() {
    const c = EMERGE_CASES[curQCase];
    $('emBeforeOut').innerHTML =
      `<div class="pt-term-prompt"><span class="pt-tag-in">新考题</span><span>${esc(c.q)}（真值 ${c.ans}）</span></div>` +
      `<div class="pt-term-out"><span class="pt-tag-out" style="background:rgba(255,55,95,.2);color:#ff6b86">瞎蒙</span><span>${esc(c.before)}</span></div>` +
      `<div class="pt-term-note">${esc(c.beforeNote)}</div>`;
    $('emAfterOut').innerHTML =
      `<div class="pt-term-prompt"><span class="pt-tag-in">新考题</span><span>${esc(c.q)}（真值 ${c.ans}）</span></div>` +
      `<div class="pt-term-out"><span class="pt-tag-out">涌现</span><span style="white-space:pre-wrap">${esc(c.after)}</span></div>` +
      `<div class="pt-term-note">${esc(c.afterNote)}</div>`;
  }

  document.querySelectorAll('[data-qcase]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-qcase]').forEach(x => x.classList.toggle('on', x === btn));
      curQCase = Number(btn.dataset.qcase);
      renderEmerge();
    });
  });

  // ==========================================================
  // 视图 10c：PPO 截断与 k3 KL 非负约束
  // ==========================================================
  let curASign = 1;

  function renderClip() {
    const r = parseFloat($('ratioSlider').value);
    $('ratioVal').textContent = r.toFixed(2);
    const eps = 0.2;
    const rClip = Math.max(1 - eps, Math.min(1 + eps, r));
    const unclipped = r * curASign;
    const clippedObj = Math.min(unclipped, rClip * curASign);
    const hitCap = (curASign > 0 && r > 1 + eps) || (curASign < 0 && r < 1 - eps);

    $('clipStatBadge').textContent = hitCap
      ? `已触顶截断！锁定在 ${clippedObj.toFixed(2)}`
      : `安全区内：目标 = ${clippedObj.toFixed(2)}`;
    $('clipStatBadge').className = 'card-sub ' + (hitCap ? 'badge-warn-txt' : 'norm-ok-badge');

    // SVG：横轴 r ∈ [0.4, 1.8]，纵轴 obj
    const W = 400, H = 196, padL = 42, padR = 16, padT = 18, padB = 30;
    const xMin = 0.4, xMax = 1.8;
    const yMin = curASign > 0 ? 0.2 : -1.9;
    const yMax = curASign > 0 ? 1.9 : -0.2;
    const sx = x => padL + ((x - xMin) / (xMax - xMin)) * (W - padL - padR);
    const sy = y => padT + (1 - (y - yMin) / (yMax - yMin)) * (H - padT - padB);

    const ptsRaw = [];
    const ptsClip = [];
    for (let x = xMin; x <= xMax + 0.001; x += 0.05) {
      const xc = Math.max(0.8, Math.min(1.2, x));
      ptsRaw.push(`${sx(x).toFixed(1)},${sy(x * curASign).toFixed(1)}`);
      ptsClip.push(`${sx(x).toFixed(1)},${sy(Math.min(x * curASign, xc * curASign)).toFixed(1)}`);
    }

    const cx = sx(r), cy = sy(clippedObj);
    const lblX = Math.min(W - 62, Math.max(padL + 10, cx - 12));
    const lblY = curASign > 0
      ? (hitCap ? Math.min(H - padB - 10, cy + 20) : Math.max(padT + 14, cy - 10))
      : (hitCap ? Math.max(padT + 14, cy - 10) : Math.min(H - padB - 10, cy + 20));
    $('clipSvgWrap').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="PPO 截断曲线">
        <rect x="${sx(0.8).toFixed(1)}" y="${padT}" width="${(sx(1.2) - sx(0.8)).toFixed(1)}" height="${H - padT - padB}" fill="rgba(48,209,88,0.08)"/>
        <line x1="${sx(0.8).toFixed(1)}" y1="${padT}" x2="${sx(0.8).toFixed(1)}" y2="${H - padB}" stroke="rgba(48,209,88,0.45)" stroke-dasharray="3 3"/>
        <line x1="${sx(1.2).toFixed(1)}" y1="${padT}" x2="${sx(1.2).toFixed(1)}" y2="${H - padB}" stroke="rgba(48,209,88,0.45)" stroke-dasharray="3 3"/>
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(255,255,255,0.22)"/>
        <text x="${sx(0.4)}" y="${H - 8}" text-anchor="start" fill="#8e8e93" font-size="10">0.4</text>
        <text x="${sx(0.8)}" y="${H - 8}" text-anchor="middle" fill="#30d158" font-size="10">0.8</text>
        <text x="${sx(1.0)}" y="${H - 8}" text-anchor="middle" fill="#a1a1a6" font-size="10">1.0</text>
        <text x="${sx(1.2)}" y="${H - 8}" text-anchor="middle" fill="#30d158" font-size="10">1.2</text>
        <text x="${sx(1.8)}" y="${H - 8}" text-anchor="end" fill="#8e8e93" font-size="10">1.8</text>
        <polyline fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="1.6" stroke-dasharray="4 4" points="${ptsRaw.join(' ')}"/>
        <polyline fill="none" stroke="#64d2ff" stroke-width="2.5" points="${ptsClip.join(' ')}"/>
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.5" fill="${hitCap ? '#ff6b86' : '#ffd60a'}" stroke="#000" stroke-width="1.5"/>
        <text x="${lblX.toFixed(1)}" y="${lblY.toFixed(1)}" fill="${hitCap ? '#ff6b86' : '#ffd60a'}" font-size="11" font-weight="700">J=${clippedObj.toFixed(2)}</text>
      </svg>`;

    // 假设 pi_ref == pi_old 对比 k1 与 k3
    const delta = Math.log(r); // log(pi_theta / pi_ref)
    const k1 = delta;          // 可能为负!
    const k3 = Math.exp(-delta) - 1 + delta; // = (pi_ref/pi_theta) - 1 - log(pi_ref/pi_theta) >= 0

    $('klCompareBox').innerHTML =
      `<div class="arch-row ${k1 < 0 ? '' : 'is-ok'}">
        <b>朴素 k1 = ln(πθ/πref)</b>
        <span style="color:${k1 < 0 ? '#ff6b86' : '#d1d1d6'}">${k1 >= 0 ? '+' : ''}${k1.toFixed(4)}</span>
        <em>${k1 < 0 ? '出现负数失真!' : '方差大'}</em>
      </div>` +
      `<div class="arch-row is-ok">
        <b>GRPO k3 = e^(−Δ) − 1 + Δ</b>
        <span style="color:#30d158">+${k3.toFixed(4)}</span>
        <em>永远 ≥ 0 且无偏</em>
      </div>`;

    $('klNote').textContent = k1 < 0
      ? `注意看！当 r = ${r.toFixed(2)} < 1 时，朴素 k1 变成了负数（${k1.toFixed(3)}），如果直接拿来当惩罚项反而变成了奖励；而 k3 恒为正（+${k3.toFixed(4)}），稳稳拉住橡皮筋。`
      : `无论 r 比 1 大还是比 1 小，由凸函数不等式 e^x ≥ 1 + x 可知 k3 永远非负，且在 r = 1 处平滑归零。`;

    $('clipFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① PPO 截断策略目标</span>
        <div class="f-eq">${tex('J_{\\text{clip}} = \\min\\!\\big(r A_i,\\; \\text{clip}(r, 1-\\varepsilon, 1+\\varepsilon) A_i\\big)', true)}</div>
        <div class="f-live">${tex(`r=${r.toFixed(2)},\\; A_i=${curASign > 0 ? '+1' : '-1'} \\implies J = ${clippedObj.toFixed(2)}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② Schulman k3 KL 非负估计</span>
        <div class="f-eq">${tex('\\mathbb{D}_{\\text{KL}}^{\\text{k3}} = \\frac{\\pi_{\\text{ref}}}{\\pi_\\theta} - \\ln\\frac{\\pi_{\\text{ref}}}{\\pi_\\theta} - 1 \\ge 0', true)}</div>
        <div class="f-live">${tex(`\\text{当前 } \\mathbb{D}_{\\text{KL}}^{\\text{k3}} = \\textcolor{#30d158}{+${k3.toFixed(4)}}`, true)}</div>
      </div>`;
  }

  $('ratioSlider').addEventListener('input', renderClip);
  document.querySelectorAll('[data-asign]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-asign]').forEach(x => x.classList.toggle('on', x === btn));
      curASign = Number(btn.dataset.asign);
      renderClip();
    });
  });

  renderGroup();
  renderEmerge();
  renderClip();

  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'grpo',
      subTabs: ['group', 'emerge', 'clip'],
      colabUrl: colabBase + '03_grpo_rl_from_scratch.ipynb',
      nextLesson: null,
      cells: [
        {
          title: '用例 1 · 组内相对优势 A_i 的零和性质',
          hint: '校验 4 分身归一化后总和必为 0，且唯一做对者获得最大正优势',
          modes: [
            {
              label: 'RTX 5080 Step 3 实测 [0.4, 0.4, 1.0, 0.4]',
              codeHtml:
                'r = [0.4, 0.4, 1.0, 0.4]\n' +
                'mean, std = sum(r)/4, 0.2598\n' +
                '<mark class="hl-ok">adv = [(x - mean) / (std + 1e-8) for x in r]</mark>',
              run: () => ({
                pass: true,
                stdout: 'adv = [-0.58, -0.58, +1.73, -0.58]\nsum(adv) = 0.000000，唯一答对的 3 号分身独享 +1.73 强力奖励！',
                explain: '零和归一化天然保持奖惩平衡，不需要额外维护一个 0.5B~70B 的 Critic 价值网络。'
              })
            },
            {
              label: '直接拿原始分 r 当优势（缺少基线）',
              codeHtml:
                'r = [0.4, 0.4, 1.0, 0.4]\n' +
                '<mark class="hl-err">adv = r  # 没减均值，连答错的 0.4 分也被当正奖励放大！</mark>',
              run: () => ({
                pass: false,
                stdout: 'adv = [+0.40, +0.40, +1.00, +0.40]\nAssertionError: 答错的 3 个分身也被奖励，模型学会胡言乱语！',
                explain: '减去组均值才是强化学习基线（Baseline）的精髓：只奖励「高于当前平均水平」的动作。'
              })
            }
          ]
        },
        {
          title: '用例 2 · 全同分组（零方差）安全跳过校验',
          hint: '4 个分身全对 [1,1,1,1] 或全错 [0,0,0,0] 时，std == 0 必须显式跳过',
          modes: [
            {
              label: '先判 std < 1e-6 再跳过（正确）',
              codeHtml:
                'r = [0.4, 0.4, 0.4, 0.4]\n' +
                '<mark class="hl-ok">if std < 1e-6: continue  # 无区分度，零开销跳过</mark>',
              run: () => ({
                pass: true,
                stdout: 'std = 0.000000 -> 安全跳过本组，零梯度、零 NaN！',
                explain: '跳过零方差组是 GRPO 工程实现里的铁律：既防除零异常，又不浪费反向传播显存。'
              })
            },
            {
              label: '直接 (r - mean) / std（触发 ZeroDivisionError）',
              codeHtml:
                'r = [0.4, 0.4, 0.4, 0.4]\n' +
                '<mark class="hl-err">adv = [(x - 0.4) / 0.0 for x in r]</mark>',
              run: () => ({
                pass: false,
                stdout: 'ZeroDivisionError / NaN\nAssertionError: 除零产生 NaN，一次反向传播直接报废整张模型权重！',
                explain: '即使分母加了 eps，全同分时分子全 0 也会带来无效算子开销，显式跳过最干净。'
              })
            }
          ]
        },
        {
          title: '用例 3 · k3 KL 散度估计量恒非负验证',
          hint: '比较 r = 0.6 与 r = 1.5 时朴素 k1 与 GRPO k3 的符号差异',
          modes: [
            {
              label: 'Schulman k3 = exp(-Δ) - 1 + Δ（恒 ≥ 0）',
              codeHtml:
                'for r in [0.6, 1.0, 1.5]:\n' +
                '    d = math.log(r)\n' +
                '    <mark class="hl-ok">k3 = math.exp(-d) - 1 + d  # 严格 ≥ 0</mark>',
              run: () => ({
                pass: true,
                stdout: 'r=0.6 -> k3=+0.1558\nr=1.0 -> k3=+0.0000\nr=1.5 -> k3=+0.0721\n全部非负，橡皮筋永远向正确方向拉拽！',
                explain: '由基础不等式 e^x >= 1 + x（仅在 x=0 取等）保证单样本 k3 估计永远不出现负惩罚。'
              })
            },
            {
              label: '朴素 k1 = log(πθ / πref)（r < 1 时变负）',
              codeHtml:
                'd = math.log(0.6)\n' +
                '<mark class="hl-err">k1 = d  # = -0.5108 < 0!</mark>\n' +
                'assert k1 >= 0',
              run: () => ({
                pass: false,
                stdout: 'k1 = -0.5108\nAssertionError: 惩罚项变负数，方差大且容易把策略往奇怪方向推！',
                explain: '虽然 k1 期望上等于 KL，但单步采样方差极大且频繁为负，DeepSeek GRPO 标配采用 k3。'
              })
            }
          ]
        }
      ],
      quizzes: [
        {
          q: '同样做强化学习，DeepSeek 提出的 GRPO 相比经典 PPO 省掉了哪一个庞大的神经网络？',
          options: [
            '省掉了输入分词器 Tokenizer',
            '省掉了单独预测预期回报的 Critic（价值网络），直接用同组 G 个分身的平均分作基线',
            '省掉了 Transformer 里的全部注意力层'
          ],
          answer: 1,
          explain: 'Critic 通常和策略模型一样大；用组内平均分替代 Critic 后，显存直接省掉一大块。'
        },
        {
          q: '为什么大模型面对多步算术题直接答经常算错，而学会先写几行草稿后再给答案正确率就暴涨？',
          options: [
            '因为写草稿时模型偷偷联网调用了系统计算器',
            '模型每吐 1 个字就完整跑一轮 24 层网络；写草稿等于把单次 24 层深度扩充成多轮 24 层接力算力',
            '因为模型遇到汉字就会自动跳过乘法运算'
          ],
          answer: 1,
          explain: '这就是思维链（CoT）的第一性物理本质：把计算空间外置到生成的 Token 序列里，化复杂一步为多次简单前向。'
        },
        {
          q: '在 GRPO 训练中，如果某道题采样的 4 个分身得分是 $[0.4, 0.4, 0.4, 0.4]$（全一样），应该怎么处理？',
          options: [
            '强行除以标准差 0 继续更新梯度',
            '标准差为 0 说明组内没有相对优劣信号，直接跳过本步不更新权重',
            '把这 4 条回答全当成满分 1.0 来奖励'
          ],
          answer: 1,
          explain: '全对说明题太简单、全错说明题太难，两种情况都提供不了「谁更好」的对比方向，必须跳过。'
        },
        {
          q: '为什么 GRPO 即使只给「结果对不对」的冷酷裁判、不给人工示范步骤，也能逼出模型自发写草稿？',
          options: [
            '只要 4 个分身里偶尔有 1 个碰巧先写中间步骤算对了，它就独享正优势被放大，经过多轮滚雪球成为固定习惯',
            '因为裁判脚本里偷偷硬编码了所有数学题的草稿过程',
            '因为模型在预训练时就已经背下了所有未见过的测试题'
          ],
          answer: 0,
          explain: '试错探索 + 组内相对淘汰，正是强化学习突破人类标注示范上限的核心魔力。'
        },
        {
          q: 'GRPO 目标函数里同时保留 PPO-Clip（如 $[0.8, 1.2]$）和 k3 KL 惩罚项，各自保护什么？',
          options: [
            '两者完全重复，随便删掉哪一个都没关系',
            'PPO-Clip 限制单步更新跨度防一把拧崩，k3 KL 像参考模型橡皮筋防多步累积跑偏坍塌',
            '两者都是用来压缩模型磁盘文件体积的'
          ],
          answer: 1,
          explain: 'Clip 管「单步步伐别迈太大」，k3 KL 管「跑再多步也别离原版基础能力太远」，双保险缺一不可。'
        },
        {
          q: '回看后训练三部曲 SFT → DPO → GRPO，三者最准确的工程分工顺序是什么？',
          options: [
            'SFT 教对话格式与规矩 → DPO 用好坏对比教品味与红线 → GRPO 用客观裁判自主刷题激发推理上限',
            'GRPO 先学识字 → DPO 做预训练 → SFT 删掉所有标点',
            '三者互相冲突，实际大厂训练只能三选一'
          ],
          answer: 0,
          explain: '现代前沿模型（如 Qwen / DeepSeek）正是按「预训练懂知识 → SFT 懂规矩 → DPO 懂品味 → GRPO 练推理」逐级打磨成型。'
        }
      ]
    });

    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'GRPO', 'Advantage', 'Reward', 'Critic', 'PPO', 'KL', 'Reference Model', 'DPO', 'SFT'
      ], 'glossaryHost');
    }
  }
})();