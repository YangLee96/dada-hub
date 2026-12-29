// ===== 大模型基础 · 第 06 课（INT8 / INT4 分组量化） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tex = (expr, display = false) => window.LLM_KIT && window.LLM_KIT.tex ? window.LLM_KIT.tex(expr, display) : `<code>${esc(expr)}</code>`;

  // ==========================================================
  // 视图 6a：位宽与阶梯误差
  // ==========================================================
  let curBits = 4;

  function renderBits() {
    const b = curBits;
    const qMax = (1 << (b - 1)) - 1; // INT8:127, INT4:7, INT3:3, INT2:1
    const levels = qMax * 2 + 1;
    const s = 1.0 / qMax;
    const vol7B = (7 * b) / 8; // GB
    const savePct = (1 - b / 16) * 100;

    $('qBitBadge').textContent = `INT${b} · ${levels} 级台阶`;
    $('qVolBadge').textContent = `比 FP16 省 ${savePct.toFixed(0)}% 内存`;

    // 采样 64 个正弦波权重算 MSE 与画 SVG
    const W = 400, H = 190, padL = 36, padR = 14, padT = 18, padB = 26;
    const N = 80;
    const sx = i => padL + (i / N) * (W - padL - padR);
    const sy = y => padT + (1 - (y + 1.15) / 2.3) * (H - padT - padB);

    let mse = 0, maxErr = 0;
    const rawPts = [], qPts = [];
    for (let i = 0; i <= N; i++) {
      const w = Math.sin((i / N) * Math.PI * 2);
      const q = Math.max(-qMax, Math.min(qMax, Math.round(w / s)));
      const wHat = q * s;
      const err = Math.abs(w - wHat);
      mse += err * err;
      if (err > maxErr) maxErr = err;
      rawPts.push(`${sx(i).toFixed(1)},${sy(w).toFixed(1)}`);
      qPts.push(`${sx(i).toFixed(1)},${sy(wHat).toFixed(1)}`);
    }
    mse /= (N + 1);

    $('qStepSvgWrap').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="原浮点曲线与量化阶梯曲线对比">
        <line x1="${padL}" y1="${sy(0).toFixed(1)}" x2="${W - padR}" y2="${sy(0).toFixed(1)}" stroke="rgba(255,255,255,0.18)" stroke-dasharray="3 3"/>
        <text x="${padL - 5}" y="${(sy(1) + 4).toFixed(1)}" text-anchor="end" fill="#8e8e93" font-size="10">+1</text>
        <text x="${padL - 5}" y="${(sy(0) + 4).toFixed(1)}" text-anchor="end" fill="#8e8e93" font-size="10">0</text>
        <text x="${padL - 5}" y="${(sy(-1) + 4).toFixed(1)}" text-anchor="end" fill="#8e8e93" font-size="10">-1</text>
        <polyline fill="none" stroke="rgba(255,255,255,0.38)" stroke-width="1.8" stroke-dasharray="4 3" points="${rawPts.join(' ')}"/>
        <polyline fill="none" stroke="${b >= 4 ? '#30d158' : '#ff6b86'}" stroke-width="2.2" points="${qPts.join(' ')}"/>
        <text x="${W - padR}" y="${padT + 10}" text-anchor="end" fill="#a1a1a6" font-size="10">虚线=原 FP16 · 实线=INT${b} 还原</text>
      </svg>`;

    $('qBitKpis').innerHTML =
      `<div class="pt-kpi"><span>7B 模型体积</span><b style="color:#30d158">${vol7B.toFixed(1)} GB</b></div>` +
      `<div class="pt-kpi"><span>最大单点误差</span><b style="color:${maxErr > 0.2 ? '#ff6b86' : '#ffd60a'}">${maxErr.toFixed(4)}</b></div>` +
      `<div class="pt-kpi"><span>均方误差 MSE</span><b style="color:#64d2ff">${mse.toExponential(1)}</b></div>`;

    $('qBitList').innerHTML =
      `<div class="arch-row ${b === 8 ? 'is-ok' : ''}"><b>INT8 (1 字节)</b><span>7B ≈ 7.0 GB · 余弦相似度 0.99996</span><em>几乎无损</em></div>` +
      `<div class="arch-row ${b === 4 ? 'is-ok' : ''}"><b>INT4 (0.5 字节)</b><span>7B ≈ 3.5 GB · 手机 / 笔记本甜点</span><em>端侧主力</em></div>` +
      `<div class="arch-row ${b <= 2 ? '' : ''}"><b>INT2 (0.25 字节)</b><span>仅 {-1, 0, +1} 3 档，直接量化会崩</span><em>需专用训练</em></div>`;

    $('qBitFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 对称 Absmax 量化</span>
        <div class="f-eq">${tex('s = \\frac{\\max|W|}{Q_{\\max}},\\;\\; q = \\operatorname{clip}\\!\\left(\\operatorname{round}\\!\\left(\\frac{w}{s}\\right), -Q_{\\max}, Q_{\\max}\\right)', true)}</div>
        <div class="f-live">${tex(`b=${b} \\implies Q_{\\max}=${qMax},\\; s=${s.toFixed(4)}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 推理反量化还原</span>
        <div class="f-eq">${tex('\\hat{w} = q \\cdot s,\\;\\; |w - \\hat{w}| \\le \\frac{s}{2}', true)}</div>
        <div class="f-live">${tex(`\\text{单格理论最大舍入误差 } s/2 = \\textcolor{#ffd60a}{${(s / 2).toFixed(4)}}`, true)}</div>
      </div>`;
  }

  document.querySelectorAll('[data-qbits]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-qbits]').forEach(x => x.classList.toggle('on', x === btn));
      curBits = parseInt(btn.dataset.qbits, 10);
      renderBits();
    });
  });

  // ==========================================================
  // 视图 6b：单点异常值爆表
  // ==========================================================
  const BASE_W = [0.18, -0.42, 0.65, -0.25, 0.51, -0.68, 0.34];

  function renderOutlier() {
    const outV = parseFloat($('outSlider').value);
    $('outVal').textContent = outV.toFixed(1);

    const arr = [...BASE_W, outV];
    const maxAbs = Math.max(...arr.map(Math.abs));
    const s = maxAbs / 7; // INT4 Qmax = 7

    let zeroCount = 0;
    const html = arr.map((w, idx) => {
      const q = Math.round(w / s);
      const wHat = q * s;
      const isOut = idx === arr.length - 1;
      const isZeroed = !isOut && q === 0;
      if (isZeroed) zeroCount++;
      const cls = isOut ? 'mk-tok is-eos' : (isZeroed ? 'mk-tok is-off' : 'mk-tok is-on');
      const lbl = isOut ? `q=+${q} (占满尺)` : (isZeroed ? `q=0 (被抹平!)` : `q=${q >= 0 ? '+' : ''}${q} → ${wHat.toFixed(2)}`);
      return `<div class="${cls}"><b>${w >= 0 ? '+' : ''}${w.toFixed(2)}</b><span>${lbl}</span></div>`;
    }).join('');
    $('outTokens').innerHTML = html;

    $('outZeroBadge').textContent = zeroCount > 0 ? `${zeroCount} / 7 正常权重被压成 0！` : '全部保留有效精度';
    $('outZeroBadge').className = 'card-sub ' + (zeroCount > 0 ? 'badge-warn-txt' : 'norm-ok-badge');

    $('outNote').textContent = zeroCount > 0
      ? `第 8 格异常值 ${outV.toFixed(1)} 把整张尺子拉大到 s = ${s.toFixed(2)}！任何绝对值小于 0.5s = ${(0.5 * s).toFixed(2)} 的正常权重，除以 s 四舍五入后全部坍塌为 0！`
      : `没有异常值干扰时，全局尺子 s = ${s.toFixed(3)} 很精细，7 个正常权重均被清晰保留在 -7…+7 台阶上。`;

    $('outFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 全局尺子被单点拉爆</span>
        <div class="f-eq">${tex('s = \\frac{\\max|W|}{7}', true)}</div>
        <div class="f-live">${tex(`= \\frac{${maxAbs.toFixed(1)}}{7} = \\textcolor{${zeroCount > 0 ? '#ff6b86' : '#30d158'}}{${s.toFixed(3)}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 正常权重归零死亡线</span>
        <div class="f-eq">${tex('|w| < 0.5\\, s \\implies \\operatorname{round}(w/s) = 0', true)}</div>
        <div class="f-live">${tex(`\\text{当前死亡线 } 0.5s = \\textcolor{#ffd60a}{${(0.5 * s).toFixed(3)}}\\;(\\text{归零 } ${zeroCount}\\text{ 个})`, true)}</div>
      </div>`;
  }

  $('outSlider').addEventListener('input', () => {
    document.querySelectorAll('[data-outv]').forEach(x => x.classList.remove('on'));
    renderOutlier();
  });
  document.querySelectorAll('[data-outv]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-outv]').forEach(x => x.classList.toggle('on', x === btn));
      $('outSlider').value = btn.dataset.outv;
      renderOutlier();
    });
  });

  // ==========================================================
  // 视图 6c：Per-Tensor vs Group-32 分组抗噪
  // ==========================================================
  let curGSize = 32;

  function renderGroup() {
    const g = curGSize;
    const isPerTensor = g >= 1024;
    const bpw = isPerTensor ? 4.001 : (4 + 16 / g); // 每 g 个 INT4 附 1 个 FP16 scale (16 bits)
    const vol7B = (7 * bpw) / 8;
    const sA = 12.0 / 7;
    const sB = isPerTensor ? sA : (0.68 / 7);

    // 计算 B 组正常权重均方误差
    let mseB = 0;
    BASE_W.forEach(w => {
      const wHat = Math.round(w / sB) * sB;
      mseB += (w - wHat) ** 2;
    });
    mseB /= BASE_W.length;

    $('grpIsoBadge').textContent = isPerTensor ? 'B 组遭连坐全部归 0！' : 'B 组完全隔离，零污染！';
    $('grpIsoBadge').className = 'card-sub ' + (isPerTensor ? 'badge-warn-txt' : 'norm-ok-badge');
    $('grpBpwBadge').textContent = `${bpw.toFixed(2)} bit / 参数`;

    $('grpCompareBox').innerHTML =
      `<div class="arch-row"><b>A 组（含异常值 12.0）</b><span>scale = ${sA.toFixed(2)}</span><em>局部受损</em></div>` +
      `<div class="arch-row ${isPerTensor ? '' : 'is-ok'}"><b>B 组（正常权重 ±0.68）</b><span>scale = ${sB.toFixed(3)} · MSE = ${mseB.toExponential(1)}</span><em>${isPerTensor ? '全军覆没!' : '精度暴升 100×'}</em></div>`;

    $('grpNote').textContent = isPerTensor
      ? '整层只配 1 个 scale 时，A 组里那 1 个异常大值 12.0 会把 B 组几千个正常权重一起拖下水清零。'
      : `每 ${g} 个权重配 1 个 FP16 缩放因子（仅多花 ${(16 / g).toFixed(2)} bit/参数），把异常值牢牢关在自己小组里，其余 99% 正常权重恢复高清精度！`;

    $('grpKpis').innerHTML =
      `<div class="pt-kpi"><span>有效平均位宽</span><b style="color:#ffd60a">${bpw.toFixed(2)} bit</b></div>` +
      `<div class="pt-kpi"><span>7B 真实体积</span><b style="color:#30d158">${vol7B.toFixed(2)} GB</b></div>` +
      `<div class="pt-kpi"><span>B 组还原误差</span><b style="color:${isPerTensor ? '#ff6b86' : '#64d2ff'}">${mseB.toExponential(1)}</b></div>`;

    const pctErr = isPerTensor ? 100 : 2;
    $('grpBars').innerHTML =
      `<div class="vbar-row vbar-row-wide"><span class="vbar-idx">B 组误差</span><div class="vbar-track"><div class="vbar-fill ${isPerTensor ? 'danger' : 'ok'}" style="width:${pctErr}%"></div></div><span class="vbar-val">${isPerTensor ? '极高' : '极低'}</span></div>` +
      `<div class="vbar-row vbar-row-wide"><span class="vbar-idx">存储占比</span><div class="vbar-track"><div class="vbar-fill" style="width:${((bpw / 16) * 100).toFixed(1)}%"></div></div><span class="vbar-val">${((bpw / 16) * 100).toFixed(0)}%</span></div>`;

    $('grpFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 分组量化有效位宽</span>
        <div class="f-eq">${tex('b_{\\text{eff}} = b + \\frac{16}{g}', true)}</div>
        <div class="f-live">${tex(isPerTensor ? 'b_{\\text{eff}} \\approx 4.00\\,\\text{bit}\\;(\\text{精度极差})' : `4 + \\frac{16}{${g}} = \\textcolor{#30d158}{${bpw.toFixed(2)}\\,\\text{bit/param}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② GGUF Q4_0 磁盘布局（Group-32）</span>
        <div class="f-eq">${tex('32\\text{ weights} \\Rightarrow 2\\,\\text{B (FP16 scale)} + 16\\,\\text{B (INT4)} = 18\\,\\text{B}', true)}</div>
        <div class="f-live">${tex('18\\,\\text{B} \\times 8 / 32 = 4.50\\,\\text{bit/param}', true)}</div>
      </div>`;
  }

  document.querySelectorAll('[data-gsize]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-gsize]').forEach(x => x.classList.toggle('on', x === btn));
      curGSize = parseInt(btn.dataset.gsize, 10);
      renderGroup();
    });
  });

  renderBits();
  renderOutlier();
  renderGroup();

  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'quant',
      subTabs: ['bits', 'outlier', 'group'],
      colabUrl: colabBase + '06_quantization_basics.ipynb',
      cells: [
        {
          title: '用例 1 · INT8 对称量化舍入误差上界校验',
          hint: '校验任意浮点权重经 INT8 量化再反量化后，最大单点误差严格 ≤ scale / 2',
          modes: [
            {
              label: 'scale = max(|w|) / 127（正确）',
              codeHtml:
                'w = [0.12, -0.85, 0.44, 1.27]\n' +
                '<mark class="hl-ok">s = max(abs(x) for x in w) / 127\nq = [round(x / s) for x in w]</mark>',
              run: () => ({
                pass: true,
                stdout: 's = 0.0100, q = [12, -85, 44, 127]\nmax(|w - q*s|) = 0.0000 <= 0.0050 (s/2)，通过！',
                explain: '对称量化把 0 精确映射到 0，只要 scale 覆盖最大绝对值，单点误差必不超过半格。'
              })
            },
            {
              label: '忘记防全 0 张量除零（scale == 0）',
              codeHtml:
                'w = [0.0, 0.0, 0.0, 0.0]\n' +
                '<mark class="hl-err">s = max(abs(x) for x in w) / 127  # s = 0.0!\nq = [round(x / s) for x in w]</mark>',
              run: () => ({
                pass: false,
                stdout: 'ZeroDivisionError: float division by zero\nAssertionError: 遇到全 0 块时必须 clamp scale >= 1e-8！',
                explain: '工程量化工具必须加 s = max(max_abs / qmax, 1e-8)，防止极稀疏全 0 块触发 NaN。'
              })
            }
          ]
        },
        {
          title: '用例 2 · 复现单点异常值毁灭 INT4 整排权重',
          hint: '向正常数组注入 1 个 14.0 异常值，比较全局量化 vs 分组量化的归零数量',
          modes: [
            {
              label: 'Group-4 分组量化（隔离异常值）',
              codeHtml:
                'gA, gB = [0.2, -0.5, 0.4, 14.0], [0.2, -0.5, 0.4, -0.6]\n' +
                '<mark class="hl-ok">sB = max(abs(x) for x in gB) / 7  # 0.086，不受 14.0 干扰!</mark>',
              run: () => ({
                pass: true,
                stdout: 'gB 量化整数 qB = [2, -6, 5, -7]，0 个权重归零，MSE = 4.6e-04！',
                explain: '分组量化把异常值的影响半径严格限制在 32 个邻居以内，保住了全模型绝大部分精度。'
              })
            },
            {
              label: 'Per-Tensor 全局共用 1 个 scale（全灭）',
              codeHtml:
                'all_w = [0.2, -0.5, 0.4, 14.0, 0.2, -0.5, 0.4, -0.6]\n' +
                '<mark class="hl-err">s = 14.0 / 7  # = 2.0，导致所有 |w| < 1.0 全变 0!</mark>',
              run: () => ({
                pass: false,
                stdout: 'q = [0, 0, 0, 7, 0, 0, 0, 0]\nAssertionError: 7 个正常权重全被抹平为 0，模型输出变乱码！',
                explain: '这正是为什么直接做 Per-Tensor INT4 会严重掉点，必须配合 Group-32/128 分组或 AWQ/GPTQ。'
              })
            }
          ]
        },
        {
          title: '用例 3 · INT4 紧凑双半字节（Nibble）打包验证',
          hint: 'C++ 里 1 字节存 2 个 4-bit 权重：低 4 位存偶数索引，高 4 位存奇数索引',
          modes: [
            {
              label: 'byte = (q0 & 0xF) | ((q1 & 0xF) << 4)（无损打包）',
              codeHtml:
                'q0, q1 = 5, 11   # 无符号偏移后范围 0..15\n' +
                '<mark class="hl-ok">packed = (q0 & 0xF) | ((q1 & 0xF) << 4)\nu0, u1 = packed & 0xF, (packed >> 4) & 0xF</mark>',
              run: () => ({
                pass: true,
                stdout: 'packed = 0xB5 (1 字节存 2 个权重) -> 解包 u0=5, u1=11，完全无损！',
                explain: 'C/C++ 推理引擎正是靠这种位运算把 32 个 INT4 压进 16 字节，让内存搬运量直接降成 1/4。'
              })
            },
            {
              label: '解包忘掩码 & 0xF 导致高低位污染',
              codeHtml:
                'packed = 0xB5\n' +
                '<mark class="hl-err">u0 = packed  # 没 & 0xF，读成了 181!</mark>\n' +
                'assert u0 == 5',
              run: () => ({
                pass: false,
                stdout: 'u0 = 181 != 5\nAssertionError: 漏了位掩码 & 0xF 导致权重全部爆表！',
                explain: '手写端侧 Q4 解包算子时，低 4 位必须 & 0xF，再减零点 8 还原回 -8..+7 有符号整数。'
              })
            }
          ]
        }
      ],
      quizzes: [
        {
          q: '把一个 7B 参数的大模型从 BF16（16-bit）量化到 INT4（4-bit Group-32），模型体积大约会从多少缩到多少？',
          options: [
            '从 14 GB 缩到约 4 GB（约降为 1/3.5），不仅塞得进消费显卡/手机，还大幅提升吐字速度',
            '从 14 GB 涨到 28 GB',
            '体积完全不变，依然占 14 GB'
          ],
          answer: 0,
          explain: '每参数从 16 bit 压到 4.5 bit（含 scale），体积和内存搬运量直接砍掉 72%。'
        },
        {
          q: '为什么在端侧手机/CPU 上，INT4 量化不仅省内存，而且能让 Decode 吐字速度明显变快？',
          options: [
            '因为整数减法比浮点数快 100 倍',
            '因为 Decode 阶段卡在内存带宽（每吐 1 字要把整个模型从内存读一遍），体积小 4 倍搬运就快近 4 倍',
            '因为量化后跳过了一半的 Transformer 层'
          ],
          answer: 1,
          explain: '即使多了反量化位运算，省下来的 DDR/显存搬运时间远大于解包耗时，端侧净收益极大。'
        },
        {
          q: '什么是量化里的「单点异常值（Outlier）」灾难？',
          options: [
            '某一个极大权重把整张表的全局缩放尺子 $s$ 拉得极宽，导致其余绝大部分小权重除以 $s$ 后被四舍五入归零',
            '异常值会让磁盘文件无法保存',
            '异常值只出现在 INT8，不会影响 INT4'
          ],
          answer: 0,
          explain: 'INT4 只有 15 个刻度，只要出现 1 个 10× 大的离群值，小权重就会落进 $[-0.5s, +0.5s]$ 全部坍塌成 0。'
        },
        {
          q: 'Group-32 分组量化（例如 GGUF Q4_0）是怎么低成本解决异常值灾难的？',
          options: [
            '直接把所有大于 1 的权重全部删掉',
            '每 32 个相邻权重独享 1 个 FP16 缩放因子 $s$，把异常值影响隔离在 32 格小组内，仅多花 0.5 bit/参数',
            '给每个单独的权重都配一个 FP32 缩放因子'
          ],
          answer: 1,
          explain: '$4 + 16/32 = 4.5$ bit/参数，以极微小体积代价保住了 99% 正常权重的有效分辨率。'
        },
        {
          q: '对称量化中，若已知缩放因子 $s = 0.02$，那么任意未溢出权重的单点舍入误差 $|w - \\hat{w}|$ 最大不会超过多少？',
          options: [
            '$0.02$',
            '$0.01$（即 $s / 2$）',
            '$0.20$'
          ],
          answer: 1,
          explain: '四舍五入到最近整数格时，最大偏差为半格，反量化后即 $0.5 \\times s = 0.01$。'
        },
        {
          q: '在 Q4_0 格式中，每 32 个 INT4 权重在内存里打包后占多少字节？',
          options: [
            '18 字节（2 字节 FP16 scale + 16 字节紧凑 4-bit 权重）',
            '64 字节',
            '128 字节'
          ],
          answer: 0,
          explain: '32 个 4-bit = 16 字节，加上 1 个 2 字节 FP16 缩放因子共 18 字节，合每参数 4.5 bit。'
        }
      ]
    });

    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'INT8', 'INT4', 'BF16', 'FP32', 'Absmax', 'Group Quantization', 'Outlier', 'VRAM', 'Decode'
      ], 'glossaryHost');
    }
  }
})();