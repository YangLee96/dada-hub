// ===== 大模型基础 · 第 07 课（纯 C++ 端侧推理：mmap、融合 GEMV 与 Roofline 带宽墙） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tex = (expr, display = false) => window.LLM_KIT && window.LLM_KIT.tex ? window.LLM_KIT.tex(expr, display) : `<code>${esc(expr)}</code>`;

  // ==========================================================
  // 视图 7a：mmap 零拷贝映射
  // ==========================================================
  let curLMode = 'mmap';

  function renderMmap() {
    const isMmap = curLMode === 'mmap';
    $('mmapPathBadge').textContent = isMmap ? '0 次用户态拷贝 · 按页按需加载' : '磁盘 → 内核 → 堆 (2 份内存)';
    $('mmapPathBadge').className = 'card-sub ' + (isMmap ? 'norm-ok-badge' : 'badge-warn-txt');
    $('mmapTimeBadge').textContent = isMmap ? '映射 < 5 ms（秒级启动）' : '全量读盘 ~1.8 s';
    $('mmapTimeBadge').className = 'card-sub ' + (isMmap ? 'norm-ok-badge' : 'badge-warn-txt');

    $('mmapCodeBox').textContent = isMmap
      ? '// llama.cpp 核心零拷贝加载（仅建立页表映射，不拷贝数据）\n' +
        'int fd = open("qwen7b-q4.gguf", O_RDONLY);\n' +
        'void* ptr = mmap(NULL, file_size, PROT_READ, MAP_PRIVATE, fd, 0);\n\n' +
        '// 指针偏移直接指向第 L 层权重，OS 缺页中断自动读入并复用 Page Cache\n' +
        'const block_q4_0* w = (const block_q4_0*)((char*)ptr + tensor_offset);'
      : '// 传统 fread 加载（先申请 4GB 堆内存，再从内核页缓存全量 memcpy 一次）\n' +
        'FILE* fp = fopen("qwen7b-q4.gguf", "rb");\n' +
        'void* buf = malloc(file_size);          // 额外吃掉 4.0 GB 匿名 RAM!\n' +
        'fread(buf, 1, file_size, fp);           // 阻塞主线程搬运 4.0 GB\n' +
        '// 内核 Page Cache + 用户态 malloc 峰值双倍占用，手机极易 OOM 闪退！';

    $('mmapKpis').innerHTML = isMmap
      ? `<div class="pt-kpi"><span>建立映射耗时</span><b style="color:#30d158">< 5 ms</b></div>` +
        `<div class="pt-kpi"><span>私有堆内存</span><b style="color:#30d158">0 MB</b></div>` +
        `<div class="pt-kpi"><span>多进程共享</span><b style="color:#64d2ff">100% 复用</b></div>`
      : `<div class="pt-kpi"><span>阻塞加载耗时</span><b style="color:#ff6b86">~1800 ms</b></div>` +
        `<div class="pt-kpi"><span>峰值总内存</span><b style="color:#ff6b86">4~8 GB</b></div>` +
        `<div class="pt-kpi"><span>内存紧缺回收</span><b style="color:#ff6b86">无法丢弃页</b></div>`;

    $('mmapList').innerHTML = isMmap
      ? `<div class="arch-row is-ok"><b>零拷贝直指 Page Cache</b><span>跳过内核态到用户态的 4GB memcpy</span><em>秒开模型</em></div>` +
        `<div class="arch-row is-ok"><b>端侧抗 OOM 杀进程</b><span>只读文件页内存紧张时 OS 可自动换出</span><em>手机救命</em></div>`
      : `<div class="arch-row"><b>双倍内存峰值风险</b><span>内核缓存 + malloc 堆内存同时存在</span><em>极易 OOM</em></div>` +
        `<div class="arch-row"><b>冷热启动都要全读</b><span>每次重启进程必须重拷贝完整权重文件</span><em>启动慢</em></div>`;

    $('mmapFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 内存路径对比</span>
        <div class="f-eq">${tex('\\text{mmap}:\\; \\text{Disk} \\xrightarrow{\\text{Page Fault}} \\text{Page Cache} \\equiv \\text{User Ptr}', true)}</div>
        <div class="f-live">${tex('\\text{省去 } 4.0\\,\\text{GB}\\text{ 堆分配与 } \\text{memcpy}', true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 权重文件对齐要求</span>
        <div class="f-eq">${tex('\\text{tensor\\_offset} \\bmod 32 = 0\\;\\;(\\text{AVX2 / NEON 向量对齐})', true)}</div>
        <div class="f-live">${tex('\\text{GGUF 按 32B 对齐，mmap 后直接喂给 SIMD}', true)}</div>
      </div>`;
  }

  document.querySelectorAll('[data-lmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-lmode]').forEach(x => x.classList.toggle('on', x === btn));
      curLMode = btn.dataset.lmode;
      renderMmap();
    });
  });

  // ==========================================================
  // 视图 7b：Q4 融合反量化 GEMV 与多核带宽墙
  // ==========================================================
  let curGMode = 'fused';

  function renderGemv() {
    const cores = parseInt($('coreSlider').value, 10);
    $('coreVal').textContent = cores;
    const isFused = curGMode === 'fused';

    // 7B Q4 模型大小 ~ 4.0 GB；若先解压成 FP32 则要写 28 GB 再读 28 GB = 60 GB 总 DDR 流量！
    const rwBytesGB = isFused ? 4.0 : 60.0;
    const bwPeak = 63.6; // 本机 Ultra 7 DDR5 实测带宽 GB/s
    // 单核约 10.5 GB/s，6~8 核打满 63.6 GB/s
    const effBw = Math.min(bwPeak, cores * 10.6);
    const tps = effBw / rwBytesGB;
    const hitWall = cores >= 6;

    $('gemvMemBadge').textContent = isFused ? '每字只读 4.0 GB（直省 15×）' : '额外读写 56 GB 中间 FP32！';
    $('gemvMemBadge').className = 'card-sub ' + (isFused ? 'norm-ok-badge' : 'badge-warn-txt');
    $('gemvTpsBadge').textContent = `${tps.toFixed(1)} tok/s${hitWall ? '（已撞带宽墙）' : ''}`;
    $('gemvTpsBadge').className = 'card-sub ' + (hitWall ? 'badge-warn-txt' : 'norm-ok-badge');

    $('gemvBars').innerHTML =
      `<div class="vbar-row vbar-row-wide"><span class="vbar-idx">朴素先解压</span><div class="vbar-track"><div class="vbar-fill danger" style="width:100%"></div></div><span class="vbar-val">60 GB</span></div>` +
      `<div class="vbar-row vbar-row-wide"><span class="vbar-idx">融合 GEMV</span><div class="vbar-track"><div class="vbar-fill ok" style="width:${((4 / 60) * 100).toFixed(1)}%"></div></div><span class="vbar-val">4.0 GB</span></div>`;

    $('gemvNote').textContent = isFused
      ? '融合内核每从内存读入 18 字节 Q4_0 块，直接在 CPU 的 AVX2 / ARM NEON 向量寄存器里原地解包成浮点并乘加（FMA），中间结果绝不落地 DDR 内存！'
      : '若先调一次函数把 Q4 权重整块反量化成 28 GB FP32 写回内存，再调矩阵乘法把 28 GB 读出来，光内存读写就暴涨 15 倍，吐字慢成幻灯片。';

    $('gemvKpis').innerHTML =
      `<div class="pt-kpi"><span>有效内存带宽</span><b style="color:${hitWall ? '#ffd60a' : '#30d158'}">${effBw.toFixed(1)} GB/s</b></div>` +
      `<div class="pt-kpi"><span>理论吐字速度</span><b style="color:${isFused ? '#30d158' : '#ff6b86'}">${tps.toFixed(1)} tok/s</b></div>` +
      `<div class="pt-kpi"><span>多核扩展状态</span><b style="color:${hitWall ? '#ff6b86' : '#64d2ff'}">${hitWall ? '带宽饱和跑平' : '线性加速中'}</b></div>`;

    $('gemvList').innerHTML =
      `<div class="arch-row ${!hitWall ? 'is-ok' : ''}"><b>1 → 6 核</b><span>单核不够喂饱内存总线，加核提速明显</span><em>计算跟进</em></div>` +
      `<div class="arch-row ${hitWall ? 'is-ok' : ''}"><b>8 → 16 核</b><span>DDR5 总线卡死 63.6 GB/s，再加核几乎不提速</span><em>撞上带宽墙</em></div>`;

    $('gemvFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① Decode 理论速度天花板</span>
        <div class="f-eq">${tex('\\text{tok/s}_{\\max} = \\frac{\\text{Memory Bandwidth}}{\\text{Model Bytes}}', true)}</div>
        <div class="f-live">${tex(`= \\frac{${effBw.toFixed(1)}\\,\\text{GB/s}}{${rwBytesGB.toFixed(1)}\\,\\text{GB}} = \\textcolor{${isFused ? '#30d158' : '#ff6b86'}}{${tps.toFixed(1)}\\,\\text{tok/s}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 为什么融合算子是端侧生命线？</span>
        <div class="f-eq">${tex('\\text{Register: } \\sum_j (q_j \\cdot s)\\, x_j\\;\\;(\\text{零中间 DDR 写回})', true)}</div>
        <div class="f-live">${tex('\\text{每读 18 B 算 32 次乘加，算完立刻丢弃解包寄存器}', true)}</div>
      </div>`;
  }

  $('coreSlider').addEventListener('input', renderGemv);
  document.querySelectorAll('[data-gmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-gmode]').forEach(x => x.classList.toggle('on', x === btn));
      curGMode = btn.dataset.gmode;
      renderGemv();
    });
  });

  // ==========================================================
  // 视图 7c：Roofline 屋顶线模型
  // ==========================================================
  const HW_MAP = {
    rtx5080: { name: 'RTX 5080', bw: 960, peak: 56.0 },   // GB/s, TFLOPS (FP16/BF16 practical)
    cpu: { name: '桌面 DDR5 CPU', bw: 63.6, peak: 1.2 },  // 本机实测
    phone: { name: '旗舰手机 NPU/SoC', bw: 68.0, peak: 20.0 }
  };
  let curHw = 'rtx5080';

  function renderRoofline() {
    const hw = HW_MAP[curHw];
    const B = parseInt($('batchSlider').value, 10);
    $('batchVal').textContent = B;

    // Q4 模型每参数约 0.5625 B (4.5 bit)，每次推理每个参数做 2*B 次 FLOPs -> 算术强度 I = (2*B) / 0.5625 ≈ 3.55 * B FLOPs/Byte
    const intensity = (2 * B) / 0.5625;
    const ridge = (hw.peak * 1000) / hw.bw; // 拐点 FLOPs/Byte
    const achievedTflops = Math.min(hw.peak, (intensity * hw.bw) / 1000);
    const utilPct = (achievedTflops / hw.peak) * 100;
    const isMemBound = intensity < ridge;
    const totalTps = (achievedTflops * 1e12) / (2 * 7e9); // 7B 每 token ~ 14 GFLOPs

    $('roofZoneBadge').textContent = isMemBound ? '内存带宽受限 (Memory-Bound)' : '算力受限 (Compute-Bound)';
    $('roofZoneBadge').className = 'card-sub ' + (isMemBound ? 'badge-warn-txt' : 'norm-ok-badge');
    $('roofPeakBadge').textContent = `算力利用率 ${utilPct.toFixed(1)}%`;

    // 双对数 SVG Roofline（X: log10(I) 从 0 到 3.2，Y: log10(TFLOPS)）
    const W = 400, H = 194, padL = 44, padR = 16, padT = 18, padB = 28;
    const lxMin = 0, lxMax = 3.2; // I = 1 .. 1585
    const lyMin = -1.5, lyMax = 2.1; // 0.03 .. 125 TFLOPS
    const sx = v => padL + ((Math.log10(Math.max(1, v)) - lxMin) / (lxMax - lxMin)) * (W - padL - padR);
    const sy = v => padT + (1 - (Math.log10(Math.max(0.032, v)) - lyMin) / (lyMax - lyMin)) * (H - padT - padB);

    const x0 = sx(1), y0 = sy((1 * hw.bw) / 1000);
    const xR = sx(ridge), yR = sy(hw.peak);
    const xEnd = W - padR;
    const cx = sx(intensity), cy = sy(achievedTflops);

    $('roofSvgWrap').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Roofline 屋顶线图">
        <rect x="${padL}" y="${padT}" width="${Math.max(0, xR - padL).toFixed(1)}" height="${H - padT - padB}" fill="rgba(255,55,95,0.06)"/>
        <rect x="${xR.toFixed(1)}" y="${padT}" width="${Math.max(0, xEnd - xR).toFixed(1)}" height="${H - padT - padB}" fill="rgba(48,209,88,0.06)"/>
        <line x1="${padL}" y1="${H - padB}" x2="${xEnd}" y2="${H - padB}" stroke="rgba(255,255,255,0.22)"/>
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="rgba(255,255,255,0.22)"/>
        <line x1="${xR.toFixed(1)}" y1="${yR.toFixed(1)}" x2="${xR.toFixed(1)}" y2="${H - padB}" stroke="rgba(255,214,10,0.4)" stroke-dasharray="3 3"/>
        <polyline fill="none" stroke="#64d2ff" stroke-width="2.6" points="${x0.toFixed(1)},${y0.toFixed(1)} ${xR.toFixed(1)},${yR.toFixed(1)} ${xEnd},${yR.toFixed(1)}"/>
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.5" fill="${isMemBound ? '#ff6b86' : '#30d158'}" stroke="#000" stroke-width="1.5"/>
        <text x="${padL + 6}" y="${padT + 12}" fill="#ff7a93" font-size="10">带宽墙斜坡</text>
        <text x="${xEnd - 4}" y="${padT + 12}" text-anchor="end" fill="#30d158" font-size="10">算力屋顶 ${hw.peak} TF</text>
        <text x="${padL}" y="${H - 8}" fill="#8e8e93" font-size="10">I=1</text>
        <text x="${sx(10).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#8e8e93" font-size="10">10</text>
        <text x="${sx(100).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#8e8e93" font-size="10">100</text>
        <text x="${xEnd}" y="${H - 8}" text-anchor="end" fill="#8e8e93" font-size="10">1000 FLOP/B</text>
      </svg>`;

    $('roofKpis').innerHTML =
      `<div class="pt-kpi"><span>算术强度 I</span><b>${intensity.toFixed(1)} FLOP/B</b></div>` +
      `<div class="pt-kpi"><span>平台拐点 I*</span><b style="color:#ffd60a">${ridge.toFixed(1)} FLOP/B</b></div>` +
      `<div class="pt-kpi"><span>总吞吐速度</span><b style="color:#30d158">${totalTps.toFixed(0)} tok/s</b></div>`;

    $('roofNote').textContent = isMemBound
      ? `当前 B = ${B}（算术强度 ${intensity.toFixed(1)} < 拐点 ${ridge.toFixed(1)}）：${hw.name} 超过 ${(100 - utilPct).toFixed(0)}% 的算力核心在干等内存搬运权重！此时只有“量化减小权重体积”或“增大并发 Batch”才能真正提速。`
      : `当前 B = ${B} 已越过拐点 ${ridge.toFixed(1)}，权重读进芯片一次被 ${B} 条数据复用，算力核心跑满 100%（对应 Prefill 阶段或高并发批处理）！`;

    $('roofFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 算术强度（每搬 1 字节算几次）</span>
        <div class="f-eq">${tex('I = \\frac{\\text{FLOPs}}{\\text{Bytes}} \\approx \\frac{2 B}{b_{\\text{eff}} / 8}', true)}</div>
        <div class="f-live">${tex(`B=${B} \\implies I = \\textcolor{#ffd60a}{${intensity.toFixed(1)}\\,\\text{FLOP/B}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② Roofline 性能上限方程</span>
        <div class="f-eq">${tex('P = \\min\\!\\big(P_{\\text{peak}},\\; I \\times \\text{BW}\\big)', true)}</div>
        <div class="f-live">${tex(`= \\textcolor{${isMemBound ? '#ff6b86' : '#30d158'}}{${achievedTflops.toFixed(2)}\\,\\text{TFLOPS}}`, true)}</div>
      </div>`;
  }

  $('batchSlider').addEventListener('input', renderRoofline);
  document.querySelectorAll('[data-hw]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-hw]').forEach(x => x.classList.toggle('on', x === btn));
      curHw = btn.dataset.hw;
      renderRoofline();
    });
  });

  renderMmap();
  renderGemv();
  renderRoofline();

  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'cpp-infer',
      subTabs: ['mmap', 'gemv', 'roofline'],
      colabUrl: colabBase + '00_cpp_infer_guide.ipynb',
      cells: [
        {
          title: '用例 1 · 用内存带宽反推端侧理论极速（tok/s）',
          hint: '手机 LPDDR5X 带宽 68 GB/s 跑 3B-Q4 (1.8 GB) 与 7B-FP16 (14 GB) 的速度差距',
          modes: [
            {
              label: '3B-Q4 (1.8 GB) 在 68 GB/s 手机上',
              codeHtml:
                'bw_gbs, size_gb = 68.0, 1.8\n' +
                '<mark class="hl-ok">max_tps = bw_gbs / size_gb  # 理论天花板</mark>',
              run: () => ({
                pass: true,
                stdout: 'max_tps = 37.8 tok/s（实测按 ~60% 带宽利用率可达 ~22 tok/s，阅读极流畅！）',
                explain: '只要算出带宽 / 模型字节数，无需跑分就能一眼预判任何手机或显卡的吐字上限。'
              })
            },
            {
              label: '7B-FP16 (14.0 GB) 硬塞 68 GB/s 手机',
              codeHtml:
                'bw_gbs, size_gb = 68.0, 14.0\n' +
                '<mark class="hl-err">max_tps = bw_gbs / size_gb</mark>\n' +
                'assert max_tps >= 15.0',
              run: () => ({
                pass: false,
                stdout: 'max_tps = 4.86 tok/s（实测不到 3 tok/s，且 14 GB 直接 OOM 闪退！）\nAssertionError: 不做量化在端侧根本跑不动！',
                explain: '这就是手机端侧部署铁律：INT4 量化同时解决 RAM 容量墙和 LPDDR 带宽墙。'
              })
            }
          ]
        },
        {
          title: '用例 2 · 计算硬件 Roofline 拐点 I*（区分带宽/算力瓶颈）',
          hint: 'RTX 5080 (56 TFLOPS / 960 GB/s) 的拐点约 58 FLOP/B，判断单路 Decode 在哪个区',
          modes: [
            {
              label: 'Decode B=1（I = 3.6 FLOP/B < 58）',
              codeHtml:
                'ridge = 56000 / 960.0   # 58.3 FLOP/B\n' +
                '<mark class="hl-ok">I_decode = (2 * 1) / 0.5625  # = 3.56 FLOP/B</mark>\n' +
                'assert I_decode < ridge  # 严重带宽受限!',
              run: () => ({
                pass: true,
                stdout: 'I = 3.56 << 58.3 -> 94% 算力核心在干等显存搬运（Memory-Bound）！',
                explain: '这也是为什么大厂推理集群拼命做 Continuous Batching（把几十个用户凑成大 B 爬上屋顶）。'
              })
            },
            {
              label: '误以为堆算力就能提速单人 Decode',
              codeHtml:
                'bw = 960.0  # 带宽不变，只把算力翻倍到 112 TFLOPS\n' +
                '<mark class="hl-err">perf_before = min(56000, 3.56 * bw)\nperf_after  = min(112000, 3.56 * bw)</mark>\n' +
                'assert perf_after > perf_before',
              run: () => ({
                pass: false,
                stdout: 'perf_before = 3417 GFLOPS, perf_after = 3417 GFLOPS（提升 0.0%！）\nAssertionError: 带宽墙内翻倍算力对单路吐字毫无帮助！',
                explain: '在斜坡区里，唯一能提高斜率的是买更高显存带宽（GDDR7 / HBM），或用量化缩小搬运字节。'
              })
            }
          ]
        },
        {
          title: '用例 3 · C++ 融合反量化 Q4_0 单块（32 权重）校验',
          hint: '模拟单次内层循环读取 18 字节，不分配中间数组直接累加点积',
          modes: [
            {
              label: '寄存器原地解包并 FMA 累加（零堆分配）',
              codeHtml:
                'scale, x_val, nibble = 0.05, 2.0, 11  # 11 - 8 = +3\n' +
                '<mark class="hl-ok">acc += ((nibble - 8) * scale) * x_val  # 全在寄存器完成</mark>',
              run: () => ({
                pass: true,
                stdout: 'w_hat = +0.15, acc += 0.30（0 字节额外内存写回，L1 缓存零压力！）',
                explain: 'llama.cpp 真正快的原因不是魔法，而是把解包、缩放、乘累加焊死在 1 条 SIMD 循环里。'
              })
            },
            {
              label: '先 malloc 解压整个权重表再做点积（慢 10×）',
              codeHtml:
                '<mark class="hl-err">float* tmp = malloc(N * 4);  // 每层重复申请/写回巨大内存</mark>',
              run: () => ({
                pass: false,
                stdout: 'AssertionError: 反复写回又读出 4× 大的 FP32 权重，彻底抹杀 INT4 的带宽红利！',
                explain: '端侧 C++ 算子优化第一铁律：能寄存器内融合算完的数据，绝不写回主内存。'
              })
            }
          ]
        }
      ],
      quizzes: [
        {
          q: '为什么 llama.cpp 等纯 C++ 推理引擎加载 4 GB 模型文件几乎是瞬间完成，而不像传统程序等好几秒？',
          options: [
            '因为 mmap 只建立虚拟内存到磁盘页缓存的映射表，零拷贝且按需缺页加载，免去了 4 GB 堆内存拷贝',
            '因为 mmap 会把模型文件自动压缩成 10 MB',
            '因为 C++ 不需要把权重读进内存就能运算'
          ],
          answer: 0,
          explain: '同时在内存紧张的手机上，操作系统可以直接安全回收只读文件映射页，极大降低 OOM 闪退概率。'
        },
        {
          q: '为什么把模型量化成 INT4 后，如果在推理时“先把整个 INT4 矩阵反量化成 FP32 存进内存，再做矩阵乘法”，反而达不到提速目的？',
          options: [
            '因为 FP32 乘法比 INT4 慢',
            '因为额外写回再读出 4× 大的 FP32 矩阵会彻底吃爆内存带宽，必须用融合算子在寄存器内即解即乘',
            '因为反量化后数值全变成 0 了'
          ],
          answer: 1,
          explain: '融合反量化 GEMV 保证从 DDR 内存里只搬运 4.5 bit/参数的紧缩字节，零中间矩阵写回。'
        },
        {
          q: '在桌面 CPU（如 16 核 DDR5）跑单路大模型吐字时，为什么开到 6~8 核后再加到 16 核速度几乎不再提升？',
          options: [
            '因为后 8 个核心不支持浮点数运算',
            '因为 6~8 核已经把 DDR5 内存总带宽（如 63.6 GB/s）彻底跑满，再加核只是让更多核心排队等内存',
            '因为操作系统限制单进程最多用 8 核'
          ],
          answer: 1,
          explain: 'Decode 是典型的 Memory-Bound（内存带宽受限）任务，带宽打满后加核数徒增功耗与线程同步开销。'
        },
        {
          q: '用内存带宽反推理论极限：某设备内存带宽为 $100\\,\\text{GB/s}$，跑一个 $5\\,\\text{GB}$ 的量化模型（Batch=1），理论最高吐字速度不会超过多少？',
          options: [
            '$500\\,\\text{tok/s}$',
            '$20\\,\\text{tok/s}$（即 $100 / 5$）',
            '$100\\,\\text{tok/s}$'
          ],
          answer: 1,
          explain: '每吐 1 个 Token 必须把全部 $5\\,\\text{GB}$ 权重至少从内存流式读过 1 遍，故物理天花板严格受限于 $\\text{BW} / \\text{Size}$。'
        },
        {
          q: '在 Roofline 屋顶线模型中，为什么单路 Decode（$B=1$）落在斜坡区，而长文 Prefill 或大并发批处理（$B=128$）能爬上水平屋顶区？',
          options: [
            '因为大 $B$ 让每读进芯片 1 字节权重能被 128 个词共享复用，算术强度 $I$ 翻 128 倍越过硬件拐点',
            '因为 Prefill 不需要读取模型权重',
            '因为大 $B$ 会自动把内存带宽扩大 128 倍'
          ],
          answer: 0,
          explain: '权重搬运量不变、计算量放大 $B$ 倍，算术强度 $I = \\text{FLOPs}/\\text{Bytes}$ 同步放大 $B$ 倍，把闲置算力彻底喂饱。'
        },
        {
          q: '把全套 10 课串成一句话：从训练到手机端侧部署，现代大模型的最关键工程脉络是什么？',
          options: [
            'BPE+Transformer 建架构 → 预训练学知识 → SFT/DPO/GRPO 塑规矩与推理 → KV Cache/LoRA/INT4/C++ 融合算子打穿显存与带宽墙',
            '只要把学习率调大就能自动解决显存和速度问题',
            '端侧推理不需要分词器和注意力机制'
          ],
          answer: 0,
          explain: '恭喜通关大模型基础全系列 10 课！从文本切分、矩阵架构、后训练对齐一直到底层硬件带宽墙全链路贯通。'
        }
      ]
    });

    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'mmap', 'GEMV', 'SIMD', 'Roofline', 'Arithmetic Intensity', 'Bandwidth Wall', 'INT4', 'Prefill', 'Decode', 'NPU'
      ], 'glossaryHost');
    }
  }
})();