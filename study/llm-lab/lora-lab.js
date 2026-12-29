// ===== 大模型基础 · 第 05 课（LoRA 低秩微调与无损合并） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tex = (expr, display = false) => window.LLM_KIT && window.LLM_KIT.tex ? window.LLM_KIT.tex(expr, display) : `<code>${esc(expr)}</code>`;

  // ==========================================================
  // 视图 5a：低秩瘦矩阵拆解
  // ==========================================================
  let curDim = 3584;

  function renderRank() {
    const r = parseInt($('loraRankSlider').value, 10);
    $('loraRankVal').textContent = r;
    const d = curDim;
    const fullParams = d * d;
    const loraParams = 2 * d * r;
    const pct = (loraParams / fullParams) * 100;
    const savePct = Math.max(0, 100 - pct);
    const fullOptMB = (fullParams * 12) / (1024 * 1024); // FP32 权重副本 + AdamW m, v = 12B/param
    const loraOptMB = (loraParams * 12) / (1024 * 1024);

    $('loraRatioBadge').textContent = `仅训 ${pct.toFixed(2)}% 参数`;
    $('loraSaveBadge').textContent = `省 ${savePct.toFixed(1)}% 优化器状态`;

    // SVG 几何比例图（文字全部放在瘦条外部，保证 r=1..128 绝不压字）
    const barW = Math.max(8, Math.min(42, Math.round((r / 128) * 42)));
    const aY = Math.round(88 - barW / 2);
    $('loraSvgWrap').innerHTML = `
      <svg viewBox="0 0 400 184" role="img" aria-label="LoRA 冻结大矩阵与瘦矩阵旁路">
        <rect x="18" y="28" width="122" height="122" rx="10" fill="rgba(142,142,147,0.14)" stroke="rgba(255,255,255,0.28)" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="79" y="79" text-anchor="middle" fill="#f5f5f7" font-size="14" font-weight="700">冻结 W</text>
        <text x="79" y="99" text-anchor="middle" fill="#a1a1a6" font-size="11">${d} × ${d}</text>
        <text x="79" y="117" text-anchor="middle" fill="#8e8e93" font-size="10">不算梯度</text>
        <text x="162" y="94" text-anchor="middle" fill="#ffd60a" font-size="20" font-weight="700">+</text>
        <text x="${188 + barW / 2}" y="20" text-anchor="middle" fill="#30d158" font-size="11.5" font-weight="700">B</text>
        <rect x="188" y="28" width="${barW}" height="122" rx="5" fill="rgba(48,209,88,0.24)" stroke="#30d158" stroke-width="1.6"/>
        <text x="${188 + barW / 2}" y="168" text-anchor="middle" fill="#30d158" font-size="10.5">${d}×${r}</text>
        <text x="${206 + barW}" y="93" text-anchor="middle" fill="#a1a1a6" font-size="14" font-weight="700">×</text>
        <text x="${284 + barW}" y="${aY - 8}" text-anchor="middle" fill="#64d2ff" font-size="11.5" font-weight="700">A (${r}×${d})</text>
        <rect x="${224 + barW}" y="${aY}" width="120" height="${barW}" rx="5" fill="rgba(100,210,255,0.24)" stroke="#64d2ff" stroke-width="1.6"/>
        <text x="${284 + barW}" y="${aY + barW + 17}" text-anchor="middle" fill="#8e8e93" font-size="10.5">仅训这两条瘦矩阵</text>
      </svg>`;

    $('loraKpis').innerHTML =
      `<div class="pt-kpi"><span>原矩阵参数</span><b>${(fullParams / 1e6).toFixed(2)} M</b></div>` +
      `<div class="pt-kpi"><span>LoRA 参数</span><b style="color:#30d158">${(loraParams / 1e3).toFixed(1)} K</b></div>` +
      `<div class="pt-kpi"><span>单矩阵优化器</span><b style="color:#64d2ff">${loraOptMB.toFixed(1)} / ${fullOptMB.toFixed(0)} MB</b></div>`;

    $('loraNote').textContent = `矩阵尺寸 d = ${d}、秩 r = ${r} 时，把 ${d}×${d} 的改变量 ΔW 拆成两块瘦矩阵相乘，单层可训练参数直降到 ${pct.toFixed(2)}%，且 AdamW 动量与方差显存按同比例暴减。`;

    $('loraFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① LoRA 前向旁路公式</span>
        <div class="f-eq">${tex('y = W x + \\frac{\\alpha}{r}\\, B(A x)', true)}</div>
        <div class="f-live">${tex(`W\\in\\mathbb{R}^{${d}\\times ${d}},\\; B\\in\\mathbb{R}^{${d}\\times ${r}},\\; A\\in\\mathbb{R}^{${r}\\times ${d}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 参数压缩比</span>
        <div class="f-eq">${tex('\\text{Ratio} = \\frac{r(d_{\\text{in}} + d_{\\text{out}})}{d_{\\text{in}} \\cdot d_{\\text{out}}} = \\frac{2r}{d}', true)}</div>
        <div class="f-live">${tex(`= \\frac{2 \\times ${r}}{${d}} = \\textcolor{#30d158}{${pct.toFixed(2)}\\%}`, true)}</div>
      </div>`;
  }

  $('loraRankSlider').addEventListener('input', renderRank);
  document.querySelectorAll('[data-ldim]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-ldim]').forEach(x => x.classList.toggle('on', x === btn));
      curDim = parseInt(btn.dataset.ldim, 10);
      renderRank();
    });
  });

  // ==========================================================
  // 视图 5b：B=0 零扰动初始化
  // ==========================================================
  const INIT_MODES = {
    good: {
      ok0: true, b0: 'Δy = 0（完美保护原模型）',
      s0: [
        { k: 'A 初始值', v: '随机高斯 N(0, σ²)', tag: '非零', ok: true },
        { k: 'B 初始值', v: '严格全 0', tag: '归零', ok: true },
        { k: '第 0 步 Δy = B(Ax)', v: '0 · (Ax) = 0.000', tag: '零扰动', ok: true }
      ],
      ok1: true, b1: 'B 立即收到非零梯度',
      s1: [
        { k: '∂L/∂B = g · (Ax)ᵀ', v: 'Ax ≠ 0 → 梯度非零！', tag: 'B 先起跑', ok: true },
        { k: '∂L/∂A = Bᵀg · xᵀ', v: '第 1 步=0，第 2 步起≠0', tag: '紧随跟进', ok: true }
      ],
      note: '完美设计：第 0 步 B=0 保证微调起步时模型输出与原版 100% 一致不乱说；第 1 步反向传播时因为 A 非零，B 立刻获得非零梯度破冰，第 2 步起 A 和 B 一起协同优化。'
    },
    both0: {
      ok0: true, b0: 'Δy = 0（但埋下死锁）',
      s0: [
        { k: 'A 初始值', v: '全 0', tag: '全零', ok: false },
        { k: 'B 初始值', v: '全 0', tag: '全零', ok: false },
        { k: '第 0 步 Δy = B(Ax)', v: '0 · 0 = 0.000', tag: '看似正常', ok: true }
      ],
      ok1: false, b1: '双双梯度死锁 = 0！',
      s1: [
        { k: '∂L/∂B = g · (Ax)ᵀ', v: '因为 A=0 → 梯度恒为 0', tag: '死锁', ok: false },
        { k: '∂L/∂A = Bᵀg · xᵀ', v: '因为 B=0 → 梯度恒为 0', tag: '死锁', ok: false }
      ],
      note: '致命陷阱：A 和 B 互相乘在对方的梯度里！只要两个都设为 0，无论训多少步，A 和 B 的梯度永远严格为 0，参数纹丝不动。'
    },
    bothr: {
      ok0: false, b0: 'Δy 随机噪声（开局炸毁）',
      s0: [
        { k: 'A 初始值', v: '随机高斯', tag: '非零', ok: false },
        { k: 'B 初始值', v: '随机高斯', tag: '非零', ok: false },
        { k: '第 0 步 Δy = B(Ax)', v: '随机大噪声注入每层！', tag: '破坏预训练', ok: false }
      ],
      ok1: false, b1: '从乱码高 Loss 挣扎起跑',
      s1: [
        { k: '初始 Loss', v: '原模型能力瞬间被冲毁', tag: '起跑崩坏', ok: false },
        { k: '梯度方向', v: '被迫先花大量步数消噪', tag: '极难收敛', ok: false }
      ],
      note: '如果 A 和 B 都随机初始化，第 0 步就会往 24 层的残差主干疯狂注入随机噪声，直接把预训练好不容易学到的知识冲乱。'
    }
  };
  let curIMode = 'good';

  function renderInit() {
    const m = INIT_MODES[curIMode];
    $('initStep0Card').className = 'lab-card' + (m.ok0 ? ' norm-out-card' : '');
    $('initStep1Card').className = 'lab-card' + (m.ok1 ? ' norm-out-card' : '');
    $('initStep0Badge').textContent = m.b0;
    $('initStep0Badge').className = 'card-sub ' + (m.ok0 ? 'norm-ok-badge' : 'badge-warn-txt');
    $('initStep1Badge').textContent = m.b1;
    $('initStep1Badge').className = 'card-sub ' + (m.ok1 ? 'norm-ok-badge' : 'badge-warn-txt');

    const renderList = arr => arr.map(x => `<div class="arch-row ${x.ok ? 'is-ok' : ''}"><b>${esc(x.k)}</b><span>${esc(x.v)}</span><em>${esc(x.tag)}</em></div>`).join('');
    $('initStep0Box').innerHTML = renderList(m.s0);
    $('initStep1Box').innerHTML = renderList(m.s1);
    $('initNote').textContent = m.note;

    $('initFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 链式法则对 B 求导</span>
        <div class="f-eq">${tex('\\frac{\\partial \\mathcal{L}}{\\partial B} = \\frac{\\alpha}{r}\\, g\\,(A x)^\\top', true)}</div>
        <div class="f-live">${tex(curIMode === 'both0' ? 'A = 0 \\implies \\textcolor{#ff6b86}{\\nabla B \\equiv 0\\;(\\text{死锁})}' : 'A \\ne 0 \\implies \\textcolor{#30d158}{\\nabla B \\ne 0\\;(\\text{可更新})}', true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 链式法则对 A 求导</span>
        <div class="f-eq">${tex('\\frac{\\partial \\mathcal{L}}{\\partial A} = \\frac{\\alpha}{r}\\, (B^\\top g)\\, x^\\top', true)}</div>
        <div class="f-live">${tex('\\text{第 1 步 B 更新为非零后，第 2 步起 } \\nabla A \\ne 0', true)}</div>
      </div>`;
  }

  document.querySelectorAll('[data-imode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-imode]').forEach(x => x.classList.toggle('on', x === btn));
      curIMode = btn.dataset.imode;
      renderInit();
    });
  });

  // ==========================================================
  // 视图 5c：无损合并对比
  // ==========================================================
  let curMMode = 'split';
  function renderMerge() {
    const isMerged = curMMode === 'merged';
    $('mergePerfBadge').textContent = isMerged ? '额外延迟 0.0%（完全白嫖）' : '额外延迟 +15%~20%';
    $('mergePerfBadge').className = 'card-sub ' + (isMerged ? 'norm-ok-badge' : 'badge-warn-txt');

    $('mergeMathBox').textContent = isMerged
      ? '已知 x = [2, 1],  W = [[1, 0], [0, 1]],  B = [[0.5], [1.0]],  A = [[1, 2]],  α/r = 1\n\n' +
        '【上线前离线合并 1 次】\n' +
        'ΔW = B · A = [[0.5, 1.0], [1.0, 2.0]]\n' +
        'W_merged = W + ΔW = [[1.5, 1.0], [1.0, 3.0]]\n\n' +
        '【线上单次推理】\n' +
        'y = W_merged · x = [1.5×2 + 1.0×1, 1.0×2 + 3.0×1] = [4.0, 5.0]  ✔ 精确一致！'
      : '已知 x = [2, 1],  W = [[1, 0], [0, 1]],  B = [[0.5], [1.0]],  A = [[1, 2]],  α/r = 1\n\n' +
        '【训练/多租户期：每次推理跑 3 次矩阵乘】\n' +
        '1) 主干路：W · x = [2.0, 1.0]\n' +
        '2) 瘦路 A：h = A · x = [1×2 + 2×1] = [4.0]\n' +
        '3) 瘦路 B：Δy = B · h = [2.0, 4.0]\n' +
        '4) 相加  ：y = [2.0, 1.0] + [2.0, 4.0] = [4.0, 5.0]';

    $('mergeList').innerHTML = isMerged
      ? `<div class="arch-row is-ok"><b>线上矩阵乘次数</b><span>仅 1 次（与原版完全相同）</span><em>0 额外算子</em></div>` +
        `<div class="arch-row is-ok"><b>线上推理延迟</b><span>+0.0 ms</span><em>零延迟白嫖</em></div>` +
        `<div class="arch-row is-ok"><b>适用场景</b><span>单业务固化模型 / 端侧量化部署</span><em>推荐上线态</em></div>`
      : `<div class="arch-row"><b>每次矩阵乘次数</b><span>3 次（W + A + B）+ 1 次加法</span><em>多 2 个小算子</em></div>` +
        `<div class="arch-row"><b>线上额外延迟</b><span>+15% ~ 20% kernel 启动开销</span><em>有轻微损耗</em></div>` +
        `<div class="arch-row is-ok"><b>适用场景</b><span>1 个基座同时热切换 100 个客户 LoRA</span><em>多租户热插拔</em></div>`;

    $('mergeNote').textContent = isMerged
      ? '矩阵乘法满足分配律：离线把 ΔW 加回 W 后，部署时的网络结构、显存占用和推理速度与原始模型分毫不差！'
      : '如果一台服务器要同时服务医疗、法律、客服 3 套不同 LoRA，不合并反而更省显存——只常驻 1 份大基座 W，按请求动态切换仅几十 MB 的小适配器 A/B。';

    $('mergeFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 矩阵分配律无损合并</span>
        <div class="f-eq">${tex('W x + \\frac{\\alpha}{r} B A x = \\left(W + \\frac{\\alpha}{r} B A\\right) x = W_{\\text{merged}}\\, x', true)}</div>
        <div class="f-live">${tex('\\max \\left|y_{\\text{split}} - y_{\\text{merged}}\\right| \\approx 0', true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 缩放超参 α / r 的工程意义</span>
        <div class="f-eq">${tex('s = \\frac{\\alpha}{r}\\;\\;(\\text{常取 } \\alpha = 2r \\text{ 或 } \\alpha = r)', true)}</div>
        <div class="f-live">${tex('\\text{调 } r \\text{ 大小时保持旁路幅度稳定，无需重调学习率}', true)}</div>
      </div>`;
  }

  document.querySelectorAll('[data-mmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mmode]').forEach(x => x.classList.toggle('on', x === btn));
      curMMode = btn.dataset.mmode;
      renderMerge();
    });
  });

  renderRank();
  renderInit();
  renderMerge();

  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'lora',
      subTabs: ['rank', 'init', 'merge'],
      colabUrl: colabBase + '05_lora_from_scratch.ipynb',
      cells: [
        {
          title: '用例 1 · 检验 LoRA 初始化零扰动（Δy == 0）',
          hint: '确保第 0 步挂上 LoRA 旁路后，模型输出与原始基座完全一致',
          modes: [
            {
              label: 'A 随机、B 全 0（正确）',
              codeHtml:
                'A = randn(r, d) * 0.02\n' +
                '<mark class="hl-ok">B = zeros(d, r)</mark>\n' +
                'delta_y = (alpha / r) * (B @ (A @ x))',
              run: () => ({
                pass: true,
                stdout: 'max(|delta_y|) = 0.000000e+00\n第 0 步输出与原版基座 100% 严格相等，零扰动！',
                explain: 'B=0 锁死第 0 步输出增量为 0，同时保留 A 非零让第 1 步梯度顺利传回 B。'
              })
            },
            {
              label: 'A、B 同时随机初始化（踩坑）',
              codeHtml:
                'A = randn(r, d) * 0.02\n' +
                '<mark class="hl-err">B = randn(d, r) * 0.02</mark>\n' +
                'assert max(abs(B @ (A @ x))) == 0',
              run: () => ({
                pass: false,
                stdout: 'max(|delta_y|) = 0.4182\nAssertionError: 还没开始训就把每层激活注满随机噪声！',
                explain: '随机噪点经 24 层放大后会直接破坏基座模型的初始语言能力。'
              })
            }
          ]
        },
        {
          title: '用例 2 · 先算 A·x 再乘 B，切忌先算 B·A',
          hint: '训练前向计算顺序决定复杂度：B(Ax) 是 O(dr)，而 (BA)x 是 O(d²r) 反而比原矩阵更慢！',
          modes: [
            {
              label: 'B @ (A @ x) 先降维再升维（极快）',
              codeHtml:
                '# d=4096, r=16\n' +
                '<mark class="hl-ok">h = A @ x        # 4096*16 = 65K ops\ndy = B @ h       # 16*4096 = 65K ops</mark>',
              run: () => ({
                pass: true,
                stdout: '总乘加数 = 131,072 ops（仅为原 W@x 的 0.78%！）',
                explain: '先把 x 从 4096 压到 16 维窄瓶颈，再乘 B 扩回 4096，速度几乎零感知。'
              })
            },
            {
              label: '(B @ A) @ x 先拼大矩阵（暴慢！）',
              codeHtml:
                '# d=4096, r=16\n' +
                '<mark class="hl-err">dW = B @ A       # 4096*4096*16 = 2.68 亿 ops!\ndy = dW @ x</mark>',
              run: () => ({
                pass: false,
                stdout: '总乘加数 = 285,212,672 ops（比正确顺序慢了 2176 倍！）\nAssertionError: 训练期绝不能每步显式拼出 d×d 大矩阵！',
                explain: 'B@A 只在训练彻底结束准备部署上线时离线算 1 次，训练循环中必须写 B(Ax)。'
              })
            }
          ]
        },
        {
          title: '用例 3 · 合并前后数值完全等价校验',
          hint: '验证 W_merged = W + (α/r) B@A 部署后输出误差在浮点精度内归零',
          modes: [
            {
              label: 'W_merged = W + (alpha/r) * (B @ A)（正确）',
              codeHtml:
                '<mark class="hl-ok">W_m = W + (alpha / r) * (B @ A)</mark>\n' +
                'assert max(abs(W_m @ x - (W @ x + (alpha/r)*B@(A@x)))) < 1e-6',
              run: () => ({
                pass: true,
                stdout: 'max_abs_diff = 1.19e-07 < 1e-6\n无损合并校验通过，线上推理额外延迟 = 0 ms！',
                explain: '合并后直接把原模型权重替换即可，现有所有推理引擎（vLLM / llama.cpp）零改动直接跑。'
              })
            },
            {
              label: '合并时漏乘缩放系数 α/r（精度错乱）',
              codeHtml:
                '<mark class="hl-err">W_m = W + (B @ A)  # 漏了 alpha/r = 2.0!</mark>\n' +
                'assert max(abs(W_m @ x - y_ref)) < 1e-6',
              run: () => ({
                pass: false,
                stdout: 'max_abs_diff = 1.8421\nAssertionError: 漏乘 α/r 导致微调效果缩水一半或放大一倍！',
                explain: '工程上线高频坑：手动合并 LoRA 时必须严格乘上训练配置里的 lora_alpha / r。'
              })
            }
          ]
        }
      ],
      quizzes: [
        {
          q: 'LoRA 为什么能把微调所需的显存砍掉一大截，让消费级显卡也能微调 7B 模型？',
          options: [
            '因为 LoRA 删掉了 Transformer 一半的层数',
            '因为原版大权重 $W$ 全部冻结不存梯度与 AdamW 优化器状态，只训练不到 1% 参数量的瘦矩阵 $A, B$',
            '因为 LoRA 把所有浮点数全改成了字符串'
          ],
          answer: 1,
          explain: '全量微调显存大头是优化器状态（每参数 12~16 字节）；冻结 $W$ 后优化器状态直降 99%。'
        },
        {
          q: 'LoRA 初始化时为什么要求 $A$ 用随机高斯、$B$ 必须严格初始化为全 $0$？',
          options: [
            '这样第 0 步旁路增量 $BAx = 0$ 不破坏原模型能力，且第 1 步反向传播时因为 $A \\ne 0$，$B$ 能立刻拿到非零梯度',
            '纯属随机写法，把 $A$ 和 $B$ 都设为 $0$ 效果完全一样',
            '因为 GPU 不能对非零矩阵做乘法'
          ],
          answer: 0,
          explain: '若 $A, B$ 全 0 会导致梯度互相锁死永远不更新；若全随机则第 0 步就把原模型冲毁。'
        },
        {
          q: '对于尺寸为 $4096 \\times 4096$ 的权重矩阵，挂上秩 $r = 16$ 的 LoRA 后，新增可训练参数约占原矩阵的多少？',
          options: [
            '约 $50\\%$',
            '约 $0.78\\%$（即 $\\frac{2r}{d} = \\frac{32}{4096}$）',
            '约 $16\\%$'
          ],
          answer: 1,
          explain: '原矩阵有 $4096^2 \\approx 1677$ 万参数，LoRA 两瘦矩阵共 $2 \\times 4096 \\times 16 = 13.1$ 万参数，仅占 0.78%。'
        },
        {
          q: '训练循环中计算 LoRA 旁路时，为什么要写 $B(Ax)$ 而不是 $(BA)x$？',
          options: [
            '两者计算量一模一样，怎么写都行',
            '$B(Ax)$ 先把向量压到极窄的 $r$ 维只需 $2dr$ 次乘加，而 $(BA)x$ 会先拼出巨大 $d\\times d$ 矩阵，慢上千倍',
            '因为矩阵乘法不满足结合律'
          ],
          answer: 1,
          explain: '矩阵乘法满足结合律但不同括号顺序计算量天壤之别，训练期务必先算 $Ax$。'
        },
        {
          q: 'LoRA 训练完成后准备上线部署，为什么说它可以做到「零额外推理延迟」？',
          options: [
            '因为上线时直接把 LoRA 权重删掉不用',
            '因为可提前离线把 $\\frac{\\alpha}{r}BA$ 直接加回原权重 $W$ 合成单矩阵，推理算子数与原版完全一致',
            '因为 LoRA 会自动把模型量化成 INT4'
          ],
          answer: 1,
          explain: '依据分配律 $Wx + \\frac{\\alpha}{r}BAx = (W + \\frac{\\alpha}{r}BA)x$，合并后线上零开销。'
        },
        {
          q: '什么业务场景下，工程师反而故意**不合并** LoRA 权重？',
          options: [
            '当单台服务器需要同时托管 50 个不同客户/场景的微调适配器，共享 1 份冻结基座热切换时',
            '当显存无限大、只有一个业务场景时',
            '当想要强行拖慢推理速度时'
          ],
          answer: 0,
          explain: '多租户热插拔（Multi-LoRA）只需驻留 1 份大基座 + 几十份极小适配器，极其节省服务器显存。'
        }
      ]
    });

    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'LoRA', 'Low-Rank', 'VRAM', 'BF16', 'FP32', 'SFT', 'Weight Tying'
      ], 'glossaryHost');
    }
  }
})();