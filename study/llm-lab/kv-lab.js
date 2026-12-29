// ===== 大模型基础 · 第 04 课（Prefill / Decode、KV Cache 与采样） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tex = (expr, display = false) => window.LLM_KIT && window.LLM_KIT.tex ? window.LLM_KIT.tex(expr, display) : `<code>${esc(expr)}</code>`;

  // ==========================================================
  // 视图 4a：双轨赛跑（重算 O(T²) vs KV Cache O(T)）
  // ==========================================================
  let raceTimer = null;
  function stopRace() {
    if (raceTimer) { clearInterval(raceTimer); raceTimer = null; }
    $('kvRaceBtn').textContent = '▶ 模拟逐字生成';
  }

  function renderRace() {
    const T = parseInt($('kvLenSlider').value, 10);
    $('kvLenVal').textContent = T;

    const noCacheOps = (T * (T + 1)) / 2; // 累计历史 K/V 投影次数
    const cacheOps = T;                   // 每词只算 1 次
    const speedup = noCacheOps / cacheOps;

    $('kvSpeedBadge').textContent = `少算 ${speedup.toFixed(0)}× 投影`;

    const noPct = 100;
    const yesPct = Math.max(2, (cacheOps / noCacheOps) * 100);
    $('kvRaceBars').innerHTML =
      `<div class="vbar-row vbar-row-wide">
        <span class="vbar-idx">无缓存</span>
        <div class="vbar-track"><div class="vbar-fill danger" style="width:${noPct}%"></div></div>
        <span class="vbar-val">${(noCacheOps / 1000).toFixed(1)}k</span>
      </div>` +
      `<div class="vbar-row vbar-row-wide">
        <span class="vbar-idx">KV Cache</span>
        <div class="vbar-track"><div class="vbar-fill ok" style="width:${yesPct.toFixed(1)}%"></div></div>
        <span class="vbar-val">${(cacheOps / 1000).toFixed(2)}k</span>
      </div>`;

    $('kvRaceKpis').innerHTML =
      `<div class="pt-kpi"><span>5080 无缓存</span><b style="color:#ff6b86">26.5 tok/s</b></div>` +
      `<div class="pt-kpi"><span>5080 开 KV</span><b style="color:#30d158">135.4 tok/s</b></div>` +
      `<div class="pt-kpi"><span>实测提速</span><b style="color:#ffd60a">5.1× (+29MB)</b></div>`;

    $('kvRaceNote').textContent = `无缓存每吐第 t 个字都要把前面 1…t 的 K/V 全部重算一遍；开启 KV Cache 后，历史 K/V 驻留显存直接复用，只算最新 1 个字的 Q/K/V，用几十 MB 显存换取 5 倍以上解码提速。`;

    // SVG 曲线：O(T²) vs O(T)
    const W = 400, H = 190, padL = 44, padR = 16, padT = 18, padB = 28;
    const xMax = 4096, yMax = (xMax * xMax) / 2;
    const sx = x => padL + (x / xMax) * (W - padL - padR);
    const sy = y => padT + (1 - Math.min(1, y / yMax)) * (H - padT - padB);

    const ptsQuad = [], ptsLin = [];
    for (let x = 0; x <= xMax; x += 128) {
      ptsQuad.push(`${sx(x).toFixed(1)},${sy((x * x) / 2).toFixed(1)}`);
      ptsLin.push(`${sx(x).toFixed(1)},${sy(x * 180).toFixed(1)}`); // 放大可见线性基准
    }
    const cx = sx(T), cyQ = sy(noCacheOps), cyL = sy(T * 180);
    $('kvCurveWrap').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="无缓存与KV Cache计算量曲线">
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="rgba(255,255,255,0.22)"/>
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="rgba(255,255,255,0.22)"/>
        <text x="${padL}" y="${H - 8}" text-anchor="start" fill="#8e8e93" font-size="10">0</text>
        <text x="${sx(2048).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#8e8e93" font-size="10">2048</text>
        <text x="${sx(4096).toFixed(1)}" y="${H - 8}" text-anchor="end" fill="#8e8e93" font-size="10">4096 tok</text>
        <text x="${padL - 6}" y="${padT + 8}" text-anchor="end" fill="#ff7a93" font-size="10">O(T²)</text>
        <polyline fill="none" stroke="#ff6b86" stroke-width="2.4" points="${ptsQuad.join(' ')}"/>
        <polyline fill="none" stroke="#30d158" stroke-width="2.4" points="${ptsLin.join(' ')}"/>
        <line x1="${cx.toFixed(1)}" y1="${cyQ.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${H - padB}" stroke="rgba(255,214,10,0.4)" stroke-dasharray="3 3"/>
        <circle cx="${cx.toFixed(1)}" cy="${cyQ.toFixed(1)}" r="5" fill="#ff6b86" stroke="#000" stroke-width="1.4"/>
        <circle cx="${cx.toFixed(1)}" cy="${cyL.toFixed(1)}" r="5" fill="#30d158" stroke="#000" stroke-width="1.4"/>
        <text x="${Math.min(W - 88, Math.max(padL + 8, cx - 20)).toFixed(1)}" y="${Math.max(padT + 14, cyQ - 8).toFixed(1)}" fill="#ffd60a" font-size="11" font-weight="700">T=${T}</text>
      </svg>`;

    $('kvRaceFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 无缓存累计投影次数</span>
        <div class="f-eq">${tex('\\sum_{t=1}^{T} t = \\frac{T(T+1)}{2} = \\mathcal{O}(T^2)', true)}</div>
        <div class="f-live">${tex(`T=${T} \\implies \\textcolor{#ff6b86}{${noCacheOps.toLocaleString()}} \\text{ 次词投影}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② KV Cache 增量追加次数</span>
        <div class="f-eq">${tex('K_{1:t} = [K_{1:t-1};\\; k_t],\\;\\; \\text{总投影} = T = \\mathcal{O}(T)', true)}</div>
        <div class="f-live">${tex(`T=${T} \\implies \\textcolor{#30d158}{${cacheOps.toLocaleString()}} \\text{ 次（省 } ${speedup.toFixed(0)}\\times\\text{）}`, true)}</div>
      </div>`;
  }

  $('kvLenSlider').addEventListener('input', () => {
    stopRace();
    document.querySelectorAll('[data-rlen]').forEach(x => x.classList.remove('on'));
    renderRace();
  });
  document.querySelectorAll('[data-rlen]').forEach(btn => {
    btn.addEventListener('click', () => {
      stopRace();
      document.querySelectorAll('[data-rlen]').forEach(x => x.classList.toggle('on', x === btn));
      $('kvLenSlider').value = btn.dataset.rlen;
      renderRace();
    });
  });
  $('kvRaceBtn').addEventListener('click', () => {
    if (raceTimer) { stopRace(); return; }
    let cur = 128;
    $('kvLenSlider').value = cur;
    renderRace();
    $('kvRaceBtn').textContent = '⏸ 暂停';
    raceTimer = setInterval(() => {
      cur += 256;
      if (cur > 4096) { stopRace(); return; }
      $('kvLenSlider').value = cur;
      renderRace();
    }, 240);
  });

  // ==========================================================
  // 视图 4b：KV 缓存槽与显存账
  // ==========================================================
  const KV_ARCHS = {
    qwen05: { name: 'Qwen2.5-0.5B', layers: 24, nkv: 2, nq: 14, dhead: 64 },
    qwen7: { name: 'Qwen2.5-7B', layers: 28, nkv: 4, nq: 28, dhead: 128 },
    mha7: { name: '传统 MHA-7B', layers: 32, nkv: 32, nq: 32, dhead: 128 }
  };
  let curArch = 'qwen05';

  function renderSlots() {
    const a = KV_ARCHS[curArch];
    const L = parseInt($('slotCtxSlider').value, 10);
    $('slotCtxVal').textContent = L;

    const bytesPerTok = 2 * a.layers * a.nkv * a.dhead * 2; // 2(K+V) * layers * nkv * dhead * 2B(BF16)
    const totalMB = (bytesPerTok * L) / (1024 * 1024);
    const mhaBytes = 2 * a.layers * a.nq * a.dhead * 2;
    const savePct = (1 - bytesPerTok / mhaBytes) * 100;

    $('slotSaveBadge').textContent = savePct > 0.1 ? `GQA 省 ${savePct.toFixed(1)}% 显存` : '无 GQA（全量 MHA）';
    $('slotSaveBadge').className = 'card-sub ' + (savePct > 0.1 ? 'norm-ok-badge' : 'badge-warn-txt');

    const slotDemo = [
      { t: '今天', st: 'is-on', lbl: 'Prefill 写入' },
      { t: '天气', st: 'is-on', lbl: 'Prefill 写入' },
      { t: '真', st: 'is-on', lbl: 'Prefill 写入' },
      { t: '好', st: 'is-on', lbl: 'Decode t=4' },
      { t: '，', st: 'is-on', lbl: 'Decode t=5' },
      { t: '适合', st: 'is-eos', lbl: '当前 +1 格' },
      { t: '空槽', st: 'is-off', lbl: '待追加' }
    ];
    $('slotVisual').innerHTML = slotDemo.map(x => `<div class="mk-tok ${x.st}"><b>${esc(x.t)}</b><span>${esc(x.lbl)}</span></div>`).join('');
    $('slotNote').textContent = 'Prefill 阶段并行吃进整段 Prompt 并填满前几格；Decode 阶段每吐 1 个新字，只把该词的 K/V 追加到末尾 1 格，历史槽位只读不改。';

    $('slotKpis').innerHTML =
      `<div class="pt-kpi"><span>单 Token KV 占用</span><b>${(bytesPerTok / 1024).toFixed(1)} KB</b></div>` +
      `<div class="pt-kpi"><span>总 KV 显存</span><b style="color:${totalMB > 2048 ? '#ff6b86' : '#30d158'}">${totalMB >= 1024 ? (totalMB / 1024).toFixed(2) + ' GB' : totalMB.toFixed(0) + ' MB'}</b></div>` +
      `<div class="pt-kpi"><span>并发 16 路总 KV</span><b style="color:#64d2ff">${((totalMB * 16) / 1024).toFixed(2)} GB</b></div>`;

    $('slotArchList').innerHTML =
      `<div class="arch-row is-ok"><b>层数 × KV 头 × 头维</b><span>${a.layers} × ${a.nkv} × ${a.dhead}</span><em>${a.nq}Q : ${a.nkv}KV</em></div>` +
      `<div class="arch-row"><b>每词字节公式</b><span>2(K,V) × ${a.layers} × ${a.nkv} × ${a.dhead} × 2B</span><em>BF16</em></div>`;

    $('slotFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 单请求 KV Cache 显存公式</span>
        <div class="f-eq">${tex('\\text{VRAM}_{\\text{KV}} = 2 \\cdot N_L \\cdot N_{\\text{kv}} \\cdot d_h \\cdot L \\cdot 2\\,\\text{B}', true)}</div>
        <div class="f-live">${tex(`= ${(bytesPerTok / 1024).toFixed(1)}\\,\\text{KB/tok} \\times ${L} = \\textcolor{#30d158}{${totalMB >= 1024 ? (totalMB / 1024).toFixed(2) + '\\,\\text{GB}' : totalMB.toFixed(0) + '\\,\\text{MB}'}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② Prefill vs Decode 硬件瓶颈分化</span>
        <div class="f-eq">${tex('\\text{Prefill}:\\; \\text{GEMM (算力受限)}\\;\\;\\|\\;\\; \\text{Decode}:\\; \\text{GEMV (带宽受限)}', true)}</div>
        <div class="f-live">${tex('\\text{首字延迟看算力 (TTFT)，吐字速度看显存带宽}', true)}</div>
      </div>`;
  }

  $('slotCtxSlider').addEventListener('input', renderSlots);
  document.querySelectorAll('[data-karch]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-karch]').forEach(x => x.classList.toggle('on', x === btn));
      curArch = btn.dataset.karch;
      renderSlots();
    });
  });

  // ==========================================================
  // 视图 4c：Temperature 与 Top-P 采样
  // ==========================================================
  const RAW_CANDS = [
    { tok: '好', z: 9.2 },
    { tok: '热', z: 6.2 },
    { tok: '不错', z: 5.1 },
    { tok: '冷', z: 4.6 },
    { tok: '晴', z: 3.8 },
    { tok: '糟糕', z: 2.4 }
  ];
  const SAMP_PRESETS = {
    greedy: { t: 0.10, p: 0.50 },
    chat: { t: 0.70, p: 0.90 },
    wild: { t: 2.20, p: 1.00 }
  };

  function renderSample() {
    const T = parseFloat($('tempSlider').value);
    const topP = parseFloat($('toppSlider').value);
    $('tempVal').textContent = T.toFixed(2);
    $('toppVal').textContent = topP.toFixed(2);

    const scaled = RAW_CANDS.map(c => c.z / T);
    const maxS = Math.max(...scaled);
    const exps = scaled.map(s => Math.exp(s - maxS));
    const sumE = exps.reduce((a, b) => a + b, 0);
    const probs = exps.map(e => e / sumE);

    let cum = 0;
    const kept = probs.map((pr, idx) => {
      const keep = idx === 0 || cum < topP;
      cum += pr;
      return keep;
    });
    const keptCount = kept.filter(Boolean).length;
    $('sampPoolBadge').textContent = `保留 ${keptCount} / ${RAW_CANDS.length} 词`;

    $('sampBars').innerHTML = RAW_CANDS.map((c, idx) => {
      const pct = (probs[idx] * 100);
      const cls = kept[idx] ? (idx === 0 ? 'ok' : '') : 'neg';
      const op = kept[idx] ? '1' : '0.42';
      return `<div class="vbar-row vbar-row-wide" style="opacity:${op}">
        <span class="vbar-idx">"${esc(c.tok)}"</span>
        <div class="vbar-track"><div class="vbar-fill ${cls}" style="width:${Math.max(1.5, pct).toFixed(1)}%"></div></div>
        <span class="vbar-val">${pct.toFixed(1)}%${kept[idx] ? '' : ' ×'}</span>
      </div>`;
    }).join('');

    $('sampNote').textContent = T <= 0.25
      ? '低温模式：差距被 1/T 急剧拉大，第 1 名「好」几乎独占 100%，回答极其稳定，适合代码与数学。'
      : T >= 1.6
        ? '高温模式：分数除以大 T 被摊平，原本低分的冷门词「糟糕」也获得高抽奖概率，输出极易发散胡说。'
        : `平衡模式：Top-P = ${topP.toFixed(2)} 只保留累计概率达到 ${(topP * 100).toFixed(0)}% 的头部 ${keptCount} 个候选词，直接截断长尾胡话词。`;

    $('sampFormula').innerHTML =
      `<div class="f-step">
        <span class="f-label">① 温度缩放 Softmax</span>
        <div class="f-eq">${tex('p_i = \\frac{e^{z_i / T}}{\\sum_j e^{z_j / T}}', true)}</div>
        <div class="f-live">${tex(`T = ${T.toFixed(2)} \\implies p(\\text{好}) = \\textcolor{#30d158}{${(probs[0] * 100).toFixed(1)}\\%}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② Top-P（Nucleus 核采样）截断</span>
        <div class="f-eq">${tex('\\sum_{i \\in V_p} p_i \\ge p,\\;\\; \\text{丢弃长尾低分词再重归一}', true)}</div>
        <div class="f-live">${tex(`p = ${topP.toFixed(2)} \\implies |V_p| = \\textcolor{#ffd60a}{${keptCount}} \\text{ 个有效候选词}`, true)}</div>
      </div>`;
  }

  ['tempSlider', 'toppSlider'].forEach(id => {
    $(id).addEventListener('input', () => {
      document.querySelectorAll('[data-spreset]').forEach(x => x.classList.remove('on'));
      renderSample();
    });
  });
  document.querySelectorAll('[data-spreset]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-spreset]').forEach(x => x.classList.toggle('on', x === btn));
      const p = SAMP_PRESETS[btn.dataset.spreset];
      $('tempSlider').value = p.t;
      $('toppSlider').value = p.p;
      renderSample();
    });
  });

  renderRace();
  renderSlots();
  renderSample();

  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'kv-cache',
      subTabs: ['race', 'slots', 'sample'],
      onStageChange: stage => { if (stage !== 'demo') stopRace(); },
      colabUrl: colabBase + '04_kv_cache_decode.ipynb',
      cells: [
        {
          title: '用例 1 · KV Cache 拼接维度与缓存复用校验',
          hint: 'Prefill 缓存了 5 个词，Decode 新来 1 个词时必须沿序列维拼接成 6 个词',
          modes: [
            {
              label: 'cat([k_cache, k_new], dim=seq)（正确）',
              codeHtml:
                'k_cache_len, k_new_len = 5, 1\n' +
                '<mark class="hl-ok">k_all_len = k_cache_len + k_new_len  # -> 6</mark>\n' +
                'assert q_len == 1 and k_all_len == 6',
              run: () => ({
                pass: true,
                stdout: 'Q shape = [1, 14, 1, 64], K_all shape = [1, 2, 6, 64]\n只需算 1×6 向量点积，跳过前 5 词全量重算！',
                explain: 'Decode 每步 Q 长度恒为 1，仅拿这 1 个最新 Q 去查缓存里全部 6 个 K/V。'
              })
            },
            {
              label: '忘记缓存拼接，只用 k_new（失忆）',
              codeHtml:
                '<mark class="hl-err">k_all_len = k_new_len  # 只有 1 词，丢弃历史!</mark>\n' +
                'assert k_all_len == 6',
              run: () => ({
                pass: false,
                stdout: 'k_all_len = 1\nAssertionError: 模型看不到前面的任何字，瞬间变成金鱼记忆乱吐字！',
                explain: 'KV Cache 必须把新算的 K/V 持续追加到历史缓存里，缺了前文注意力就彻底失效。'
              })
            }
          ]
        },
        {
          title: '用例 2 · Decode 阶段 RoPE 位置偏移经典大坑',
          hint: '开启 KV Cache 时新词输入长度虽是 1，但它的位置编号必须是 past_len 而不是 0',
          modes: [
            {
              label: 'pos_id = past_len（正确对齐相对距离）',
              codeHtml:
                'past_len = 5\n' +
                '<mark class="hl-ok">pos_id = past_len  # 第 6 个词位置号 = 5</mark>\n' +
                'assert pos_id == 5',
              run: () => ({
                pass: true,
                stdout: '新词获得正确旋转角 θ·5，与缓存中 0..4 号词的相对距离严格一致！',
                explain: '手写 KV Cache 推理时最隐蔽的 Bug：一旦忘了传 start_pos=past_len，长文输出立刻逻辑错乱。'
              })
            },
            {
              label: '误把新词位置写死成 0（RoPE 错乱）',
              codeHtml:
                'past_len = 5\n' +
                '<mark class="hl-err">pos_id = 0  # 和第 1 个词撞位置了！</mark>\n' +
                'assert pos_id == past_len',
              run: () => ({
                pass: false,
                stdout: 'AssertionError: 所有新吐的字全挤在位置 0，和无缓存输出对不上！',
                explain: '验证手写 KV Cache 是否正确：用 greedy 解码对比 use_cache=False 与 True，输出必须逐字完全一致。'
              })
            }
          ]
        },
        {
          title: '用例 3 · Temperature = 0 除零防崩溃处理',
          hint: 'API 传 temperature=0 代表贪婪 argmax，绝不能直接拿 logits 除以 0',
          modes: [
            {
              label: 'T == 0 直接走 argmax 分支（安全）',
              codeHtml:
                'T = 0.0\n' +
                '<mark class="hl-ok">tok = logits.argmax() if T <= 1e-6 else sample(logits / T)</mark>',
              run: () => ({
                pass: true,
                stdout: '检测到 T=0 -> 直接返回 argmax 最高分词 "好"，零浮点异常！',
                explain: '工程推理引擎中 T=0 是确定性贪婪解码的约定写法，必须显式短路跳过除法。'
              })
            },
            {
              label: '直接执行 logits / T（触发 Inf / NaN）',
              codeHtml:
                'T = 0.0\n' +
                '<mark class="hl-err">probs = softmax(logits / T)  # ZeroDivisionError!</mark>',
              run: () => ({
                pass: false,
                stdout: 'ZeroDivisionError / NaN in softmax\nAssertionError: 直接除以 0 导致整条概率分布炸成 NaN！',
                explain: '极小 T 会把最大值指数拉爆成 Inf，进而产生 Inf/Inf=NaN，必须做 argmax 保护或减 max 稳定化。'
              })
            }
          ]
        }
      ],
      quizzes: [
        {
          q: '为什么开启 KV Cache 后，大模型生成长文本的速度能提升 5 倍甚至几十倍？',
          options: [
            '因为 KV Cache 把模型参数量压缩了一半',
            '因为历史词算好的 K/V 向量存在显存里直接复用，每吐 1 个新字不用把整段前文从头重算一遍',
            '因为 KV Cache 跳过了所有 SwiGLU 前馈层'
          ],
          answer: 1,
          explain: '无缓存每次生成都要把前面 1…t 词重新投影一遍（总计算量 $O(T^2)$），缓存复用后每步只算最新 1 词（降为 $O(T)$）。'
        },
        {
          q: '为什么只缓存 K 和 V，而不需要把历史词的 Q（Query）也缓存下来？',
          options: [
            '因为 Q 矩阵太大放不下显存',
            '因为因果掩码规定只能由当前最新词去查询历史词，历史词的 Q 以后永远不会再被用到',
            '因为 Q 在推理阶段全部等于 0'
          ],
          answer: 1,
          explain: 'Decode 步只有最新 1 个词需要发问（Q），前面所有词只作为被查档案（K/V）存在。'
        },
        {
          q: '推理分为 Prefill（预填充）和 Decode（逐字解码）两个阶段，两者硬件瓶颈有什么区别？',
          options: [
            'Prefill 一次并行算整段输入是算力受限（GEMM），Decode 逐字吐出受限于显存带宽（GEMV）',
            '两者完全一样，都不受显存带宽影响',
            'Prefill 只能跑在 CPU 上，Decode 只能跑在 GPU 上'
          ],
          answer: 0,
          explain: '因此首字延迟 TTFT 主要吃显卡算力，而吐字速度 tok/s 主要吃显存带宽。'
        },
        {
          q: '同样是 7B 模型、4K 上下文，为什么 Qwen2.5-7B（GQA 4 KV 头）的 KV Cache 显存比传统 MHA（32 KV 头）小得多？',
          options: [
            '因为 Qwen2.5 不使用 KV Cache',
            'KV Cache 显存与 KV 头数 $N_{\\text{kv}}$ 成正比，32 头降到 4 头直接省下 87.5% KV 显存',
            '因为 Qwen2.5 的上下文长度上限只有 100 词'
          ],
          answer: 1,
          explain: '公式 $\\text{VRAM}_{\\text{KV}} = 2 N_L N_{\\text{kv}} d_h L \\cdot 2\\text{B}$，GQA 正是解决长文高并发 KV 显存墙的关键。'
        },
        {
          q: '调高采样温度 Temperature（例如从 0.2 调到 2.0）会发生什么变化？',
          options: [
            'Softmax 前分数被除以更大的 $T$，概率分布变平，原本低分的冷门词也更容易被抽中',
            '模型输出会变得绝对固定、每次一字不差',
            '模型的推理速度会加快一倍'
          ],
          answer: 0,
          explain: '低温尖锐聚焦第 1 名（适合代码/数学），高温平坦鼓励发散（过高就会胡言乱语）。'
        },
        {
          q: 'Top-P（核采样，如 $p = 0.9$）相比固定 Top-K（如 $K = 50$）有什么核心优势？',
          options: [
            'Top-P 不需要计算 Softmax',
            'Top-P 能按概率分布动态调整候选词数量：模型很笃定时只留 1~2 词，犹豫时自动多留几个词',
            'Top-P 永远只选第 1 个词'
          ],
          answer: 1,
          explain: '当第 1 名概率高达 98% 时，Top-K 仍硬塞 49 个乱码词进奖池，而 Top-P 会自动只留头部高概率词。'
        }
      ]
    });

    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'Prefill', 'Decode', 'KV Cache', 'TTFT', 'Temperature', 'Top-P', 'GQA', 'MHA', 'VRAM', 'GEMV'
      ], 'glossaryHost');
    }
  }
})();