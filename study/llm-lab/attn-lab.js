// ===== 大模型基础课 · 第 2 课（RMSNorm + RoPE + Causal GQA）交互引擎（3 步闭环版） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ==========================================================
  // 视图 ①：RMSNorm 稳幅器
  // ==========================================================
  const BASE_VEC = [1.4, -0.8, 2.2, 0.5, -1.6, 0.9];
  let normBase = BASE_VEC.slice();

  function renderNorm() {
    const scale = parseFloat($('normScale').value);
    const gamma = parseFloat($('normGamma').value);
    $('normScaleVal').textContent = scale.toFixed(1) + '×';
    $('normGammaVal').textContent = gamma.toFixed(1) + '×';

    const x = normBase.map(v => v * scale);
    const meanSq = x.reduce((s, v) => s + v * v, 0) / x.length;
    const rms = Math.sqrt(meanSq + 1e-6);
    const y = x.map(v => (v / rms) * gamma);
    const rmsOut = Math.sqrt(y.reduce((s, v) => s + v * v, 0) / y.length);

    const warn = rms > 6 ? '（偏大 · 连乘 24 层易爆炸）' : (rms < 0.25 ? '（过弱 · 易梯度消失）' : '（安全范围）');
    $('rmsInBadge').textContent = `RMS = ${rms.toFixed(2)}`;
    $('rmsInBadge').className = 'card-sub' + (rms > 6 ? ' badge-warn-txt' : '');
    $('rmsOutBadge').textContent = `RMS = ${rmsOut.toFixed(2)}`;
    $('normInNote').innerHTML = `当前输入均方根 <b>${rms.toFixed(2)}</b> ${warn}`;

    const renderBars = (vals, refMax, isOut) => vals.map((v, i) => {
      const pct = Math.min(100, Math.round((Math.abs(v) / refMax) * 100));
      const neg = v < 0;
      const danger = !isOut && Math.abs(v) > 8;
      const cls = danger ? 'vbar-fill danger' : (isOut ? 'vbar-fill ok' : (neg ? 'vbar-fill neg' : 'vbar-fill'));
      return `<div class="vbar-row">
        <span class="vbar-idx">x[${i}]</span>
        <div class="vbar-track"><div class="${cls}" style="width:${Math.max(4, pct)}%"></div></div>
        <span class="vbar-val">${v >= 0 ? '+' : ''}${v.toFixed(2)}</span>
      </div>`;
    }).join('');

    // 输入图固定量程 16 让放大暴涨肉眼震撼；输出图固定量程 4 让稳幅效果一眼锁死
    $('normInBars').innerHTML = renderBars(x, 16, false);
    $('normOutBars').innerHTML = renderBars(y, 4, true);

    $('normFormula').innerHTML =
      `<div class="f-step"><span>① 求均方根</span><code>RMS(x) = √(mean(x²) + ε) = √(${meanSq.toFixed(2)}) = <b>${rms.toFixed(2)}</b></code></div>` +
      `<div class="f-step"><span>② 逐维缩放</span><code>y[0] = ${x[0].toFixed(2)} / ${rms.toFixed(2)} × ${gamma.toFixed(1)} = <b>${y[0].toFixed(2)}</b></code></div>` +
      `<div class="f-step"><span>③ 为何弃用 LayerNorm</span><span>省去「算均值 + 减均值」与偏置项，GPU/NPU 实测提速 <b>15%~30%</b>，精度几乎无损。</span></div>`;
  }

  document.querySelectorAll('[data-nmode]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-nmode]').forEach(x => x.classList.toggle('on', x === btn));
      const m = btn.dataset.nmode;
      normBase = m === 'spike' ? [0.6, -0.4, 9.5, 0.3, -0.5, 0.4] : BASE_VEC.slice();
      $('normScale').value = m === 'explode' ? '12.0' : (m === 'tiny' ? '0.1' : '1.0');
      renderNorm();
    });
  });
  $('normScale').addEventListener('input', () => {
    document.querySelectorAll('[data-nmode]').forEach(x => x.classList.remove('on'));
    renderNorm();
  });
  $('normGamma').addEventListener('input', renderNorm);

  // ==========================================================
  // 视图 ②：RoPE 旋转位置编码
  // ==========================================================
  const Q_BASE = [0.92, 0.39]; // 单位向量，方便直观观察旋转
  const K_BASE = [0.68, 0.73];
  const STEP_RAD = 0.36;       // 第 0 维对每移动 1 个位置的旋转弧度 (~20.6°)

  function rot2d(v, ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
  }

  function renderRope() {
    const m = Number($('posM').value);
    const n = Number($('posN').value);
    $('posMVal').textContent = String(m);
    $('posNVal').textContent = String(n);

    const q = rot2d(Q_BASE, m * STEP_RAD);
    const k = rot2d(K_BASE, n * STEP_RAD);
    const dot = q[0] * k[0] + q[1] * k[1];
    const angQ = Math.atan2(q[1], q[0]);
    const angK = Math.atan2(k[1], k[0]);
    let diffDeg = ((angK - angQ) * 180) / Math.PI;
    while (diffDeg > 180) diffDeg -= 360;
    while (diffDeg < -180) diffDeg += 360;

    // 单位圆 SVG（四周留出充足标签安全边距，说明移出 SVG 避免 360° 任意角度撞字）
    const cx = 145, cy = 128, R = 84;
    const qx = cx + q[0] * R, qy = cy - q[1] * R;
    const kx = cx + k[0] * R, ky = cy - k[1] * R;

    // 夹角扇形路径
    const rArc = 32;
    const a1x = cx + Math.cos(angQ) * rArc, a1y = cy - Math.sin(angQ) * rArc;
    const a2x = cx + Math.cos(angK) * rArc, a2y = cy - Math.sin(angK) * rArc;
    const sweep = diffDeg >= 0 ? 0 : 1;

    $('ropeSvgWrap').innerHTML = `<svg viewBox="0 0 290 256" role="img" aria-label="RoPE 二维旋转单位圆">
      <defs>
        <marker id="arrQ" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,1 L8,5 L0,9 z" fill="#2997ff"/>
        </marker>
        <marker id="arrK" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,1 L8,5 L0,9 z" fill="#ffd60a"/>
        </marker>
      </defs>
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="rgba(255,255,255,0.02)" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
      <line x1="${cx - R - 10}" y1="${cy}" x2="${cx + R + 10}" y2="${cy}" stroke="rgba(255,255,255,0.09)"/>
      <line x1="${cx}" y1="${cy - R - 10}" x2="${cx}" y2="${cy + R + 10}" stroke="rgba(255,255,255,0.09)"/>
      <path d="M ${a1x.toFixed(1)} ${a1y.toFixed(1)} A ${rArc} ${rArc} 0 0 ${sweep} ${a2x.toFixed(1)} ${a2y.toFixed(1)}" fill="none" stroke="#30d158" stroke-width="2.5"/>
      <line x1="${cx}" y1="${cy}" x2="${qx.toFixed(1)}" y2="${qy.toFixed(1)}" stroke="#2997ff" stroke-width="3" marker-end="url(#arrQ)"/>
      <line x1="${cx}" y1="${cy}" x2="${kx.toFixed(1)}" y2="${ky.toFixed(1)}" stroke="#ffd60a" stroke-width="3" marker-end="url(#arrK)"/>
      <circle cx="${cx}" cy="${cy}" r="3.5" fill="#f5f5f7"/>
      <text x="${(cx + q[0] * (R + 21)).toFixed(1)}" y="${(cy - q[1] * (R + 21) + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#64d2ff">Q@${m}</text>
      <text x="${(cx + k[0] * (R + 21)).toFixed(1)}" y="${(cy - k[1] * (R + 21) + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#ffd60a">K@${n}</text>
    </svg>`;
    $('ropeAngleCap').textContent = `绿弧夹角 = ${Math.abs(diffDeg).toFixed(1)}°（随 Δ = ${n - m} 唯一确定）`;

    $('ropeKpis').innerHTML = `
      <div class="kpi-card"><span>相对距离 Δ = n − m</span><b>${n - m >= 0 ? '+' : ''}${n - m}</b><small>同步平移时保持锁定</small></div>
      <div class="kpi-card"><span>向量点积 (Rₘq)·(Rₙk)</span><b class="kpi-green">${dot.toFixed(4)}</b><small>点上方「同步右移 +1」看它纹丝不动</small></div>`;

    // 4 组不同频率表盘（高频看近邻、低频看远距）
    const freqs = [
      { dim: '维度 0–1', note: '极快 · 抓相邻', rate: 0.45 },
      { dim: '维度 16–17', note: '中速 · 抓短语', rate: 0.16 },
      { dim: '维度 32–33', note: '慢速 · 抓句子', rate: 0.055 },
      { dim: '维度 62–63', note: '极慢 · 抓全文', rate: 0.015 }
    ];
    $('ropeClocks').innerHTML = freqs.map(f => {
      const cq = rot2d([1, 0], m * f.rate);
      const ck = rot2d([1, 0], n * f.rate);
      return `<div class="clock-item">
        <svg viewBox="0 0 72 72" aria-hidden="true">
          <circle cx="36" cy="36" r="28" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.5"/>
          <line x1="36" y1="36" x2="${(36 + cq[0] * 24).toFixed(1)}" y2="${(36 - cq[1] * 24).toFixed(1)}" stroke="#2997ff" stroke-width="2.5" stroke-linecap="round"/>
          <line x1="36" y1="36" x2="${(36 + ck[0] * 24).toFixed(1)}" y2="${(36 - ck[1] * 24).toFixed(1)}" stroke="#ffd60a" stroke-width="2.5" stroke-linecap="round"/>
          <circle cx="36" cy="36" r="2.5" fill="#f5f5f7"/>
        </svg>
        <b>${esc(f.dim)}</b>
        <span>${esc(f.note)}</span>
      </div>`;
    }).join('');
  }

  $('posM').addEventListener('input', renderRope);
  $('posN').addEventListener('input', renderRope);
  $('ropeShiftBtn').addEventListener('click', () => {
    const m = Number($('posM').value);
    const n = Number($('posN').value);
    if (m < 20 && n < 20) {
      $('posM').value = String(m + 1);
      $('posN').value = String(n + 1);
    } else {
      const d = n - m;
      const nm = d >= 0 ? 0 : -d;
      $('posM').value = String(nm);
      $('posN').value = String(nm + d);
    }
    renderRope();
  });
  $('ropeResetBtn').addEventListener('click', () => {
    $('posM').value = '3';
    $('posN').value = '8';
    renderRope();
  });

  // ==========================================================
  // 视图 ③：因果 GQA 注意力与显存对比
  // ==========================================================
  const SENTS = {
    cat: {
      tokens: ['小猫', '跳上', '桌子', '因为', '它', '饿', '了'],
      defaultQ: 4,
      // 下三角教学注意力权重矩阵（每行前 i+1 项和为 1.0）
      weights: [
        [1.00],
        [0.42, 0.58],
        [0.18, 0.46, 0.36],
        [0.15, 0.28, 0.32, 0.25],
        [0.64, 0.11, 0.08, 0.10, 0.07], // “它”强烈回指“小猫”！
        [0.24, 0.05, 0.04, 0.09, 0.44, 0.14],
        [0.10, 0.06, 0.05, 0.08, 0.22, 0.39, 0.10]
      ]
    },
    phone: {
      tokens: ['手机', '芯片', '发烫', '于是', '主动', '降频'],
      defaultQ: 5,
      weights: [
        [1.00],
        [0.48, 0.52],
        [0.18, 0.54, 0.28],
        [0.12, 0.22, 0.46, 0.20],
        [0.14, 0.26, 0.34, 0.16, 0.10],
        [0.08, 0.35, 0.36, 0.06, 0.09, 0.06] // “降频”聚焦“发烫”和“芯片”
      ]
    }
  };

  let curSentKey = 'cat';
  let curQ = SENTS.cat.defaultQ;
  let curArch = 'gqa';

  function renderGqaAttn() {
    const s = SENTS[curSentKey];
    const T = s.tokens.length;
    const row = s.weights[curQ];
    $('gqaQueryInfo').textContent = `Query：${s.tokens[curQ]}（遮罩右侧 ${T - 1 - curQ} 词）`;

    // 上方弧线 SVG（锚定每个 token 槽中心）
    const W = 560, H = 96;
    const stepX = W / T;
    const qx = (curQ + 0.5) * stepX;
    const arcs = row.map((w, j) => {
      const kx = (j + 0.5) * stepX;
      if (j === curQ) {
        return `<circle cx="${qx.toFixed(1)}" cy="${H - 8}" r="4.5" fill="#2997ff"/>`;
      }
      const dist = Math.abs(qx - kx);
      const ctrlY = Math.max(10, H - 14 - dist * 0.26);
      const sw = (1 + w * 7).toFixed(1);
      const op = (0.18 + w * 0.82).toFixed(2);
      const col = w >= 0.35 ? '#ffd60a' : '#64d2ff';
      return `<path d="M ${qx.toFixed(1)} ${H - 8} Q ${((qx + kx) / 2).toFixed(1)} ${ctrlY.toFixed(1)} ${kx.toFixed(1)} ${H - 8}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-opacity="${op}" stroke-linecap="round"/>`;
    }).join('');
    $('gqaArcs').innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-label="因果注意力连线图">${arcs}</svg>`;

    // 下方词块按钮排
    $('gqaTokens').innerHTML = s.tokens.map((tok, i) => {
      const isQ = i === curQ;
      const isFuture = i > curQ;
      const w = i <= curQ ? row[i] : 0;
      const cls = ['gqa-tok'];
      if (isQ) cls.push('is-q');
      else if (isFuture) cls.push('is-future');
      else if (w >= 0.35) cls.push('is-strong');
      const sub = isQ ? 'Q' : (isFuture ? '−∞' : Math.round(w * 100) + '%');
      return `<button type="button" class="${cls.join(' ')}" data-qi="${i}"><b>${esc(tok)}</b><span>${sub}</span></button>`;
    }).join('');

    // 右侧 T × T 下三角因果矩阵
    const colsStyle = `grid-template-columns: 36px repeat(${T}, minmax(0, 1fr))`;
    let html = `<div class="mat-grid" style="${colsStyle}">`;
    html += `<div class="mat-corner">Q\\K</div>` + s.tokens.map(t => `<div class="mat-hdr">${esc(t)}</div>`).join('');
    for (let r = 0; r < T; r++) {
      const activeRow = r === curQ ? ' is-cur-row' : '';
      html += `<div class="mat-hdr${activeRow}">${esc(s.tokens[r])}</div>`;
      for (let c = 0; c < T; c++) {
        if (c > r) {
          html += `<div class="mat-cell is-mask${activeRow}" title="未来遮罩 −∞">−∞</div>`;
        } else {
          const v = s.weights[r][c];
          const alpha = (0.1 + v * 0.82).toFixed(2);
          html += `<div class="mat-cell${activeRow}" style="background:rgba(41,151,255,${alpha})">${Math.round(v * 100)}</div>`;
        }
      }
    }
    html += '</div>';
    $('gqaMatrix').innerHTML = html;
  }

  $('gqaTokens').addEventListener('click', e => {
    const btn = e.target.closest('[data-qi]');
    if (!btn) return;
    curQ = Number(btn.dataset.qi);
    renderGqaAttn();
  });

  document.querySelectorAll('[data-sent]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-sent]').forEach(x => x.classList.toggle('on', x === btn));
      curSentKey = btn.dataset.sent;
      curQ = SENTS[curSentKey].defaultQ;
      renderGqaAttn();
    });
  });

  // 下半：MHA vs GQA vs MQA 显存与连线对比
  const ARCHS = {
    mha: { name: 'MHA 多头注意力', q: 14, kv: 14, note: '每个 Q 头配专属 KV 头，效果上限高但 KV 显存最重。' },
    gqa: { name: 'GQA 分组查询（Qwen2.5-0.5B）', q: 14, kv: 2, note: '每 7 个 Q 头共享 1 组 KV，显存直降 85.7%，效果几乎持平 MHA。' },
    mqa: { name: 'MQA 多查询注意力', q: 14, kv: 1, note: '全部 14 个 Q 头共用 1 组 KV，显存最省但长文精度略有折损。' }
  };

  function renderGqaArch() {
    const a = ARCHS[curArch];
    document.querySelectorAll('[data-arch]').forEach(x => x.classList.toggle('on', x.dataset.arch === curArch));

    // 原生 SVG 画出 14 个 Q 头与 KV 头的连线（连线在底层，胶囊在顶层）
    const W = 560, H = 96;
    const qStep = W / a.q;
    const kvStep = W / a.kv;
    const perGroup = a.q / a.kv;
    const colors = ['#2997ff', '#30d158', '#ffd60a', '#bf5af2', '#64d2ff', '#ff9f0a', '#ff375f'];

    let lines = '';
    for (let i = 0; i < a.q; i++) {
      const g = Math.floor(i / perGroup);
      const qx = (i + 0.5) * qStep;
      const kx = (g + 0.5) * kvStep;
      const col = colors[g % colors.length];
      lines += `<line x1="${qx.toFixed(1)}" y1="26" x2="${kx.toFixed(1)}" y2="70" stroke="${col}" stroke-opacity="0.55" stroke-width="1.6"/>`;
    }
    let qBoxes = '';
    for (let i = 0; i < a.q; i++) {
      const g = Math.floor(i / perGroup);
      const x = i * qStep + 3;
      const w = qStep - 6;
      const col = colors[g % colors.length];
      qBoxes += `<rect x="${x.toFixed(1)}" y="4" width="${w.toFixed(1)}" height="22" rx="5" fill="#161618" stroke="${col}" stroke-width="1.4"/>` +
        `<text x="${(x + w / 2).toFixed(1)}" y="19" text-anchor="middle" font-size="11" fill="#f5f5f7" font-family="ui-monospace,monospace">Q${i}</text>`;
    }
    let kvBoxes = '';
    for (let g = 0; g < a.kv; g++) {
      const col = colors[g % colors.length];
      const bw = Math.min(110, kvStep - 8);
      const x = (g + 0.5) * kvStep - bw / 2;
      kvBoxes += `<rect x="${x.toFixed(1)}" y="70" width="${bw.toFixed(1)}" height="22" rx="6" fill="rgba(48,209,88,0.14)" stroke="${col}" stroke-width="1.6"/>` +
        `<text x="${(x + bw / 2).toFixed(1)}" y="85" text-anchor="middle" font-size="11" font-weight="700" fill="#f5f5f7" font-family="ui-monospace,monospace">KV${g}</text>`;
    }
    $('gqaHeadSvg').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(a.name)} 头分组连接图">${lines}${qBoxes}${kvBoxes}</svg>`;

    // 精确计算 Qwen2.5-0.5B 24 层, head_dim=64, seq=4096, BF16 (2 bytes), K+V (×2)
    const kvMB = (24 * 2 * a.kv * 64 * 4096 * 2) / (1024 * 1024);
    const savePct = ((14 - a.kv) / 14) * 100;
    $('gqaMemStats').innerHTML = `
      <div class="gqa-stat-num"><b>${kvMB.toFixed(0)} MB</b><span>4K 上下文 KV 显存（省 ${savePct.toFixed(1)}%）</span></div>
      <p>${esc(a.note)}</p>`;
  }

  document.querySelectorAll('[data-arch]').forEach(btn => {
    btn.addEventListener('click', () => { curArch = btn.dataset.arch; renderGqaArch(); });
  });

  // 初始化第 1 步直觉视图
  renderNorm();
  renderRope();
  renderGqaAttn();
  renderGqaArch();

  // 接入统一 3 步闭环引擎（① 直觉演示 → ② 类 Notebook 实验台 → ③ 自测打卡）
  if (window.LLM_KIT) {
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'attention',
      subTabs: ['norm', 'rope', 'gqa'],
      colabUrl: colabBase + '02_attention_rope.ipynb',
      nextLesson: null,
      cells: [
        {
          title: '实验 1 · RMSNorm 除零保护（eps=1e-6 vs eps=0）',
          hint: '遇到全零 padding 或极小激活向量时，切换 eps 看数值会不会直接变成 NaN',
          modes: [
            {
              label: 'eps = 1e-6（安全）',
              codeHtml:
                'def rms_norm(x, eps=<mark class="hl-ok">1e-6</mark>):\n' +
                '    rms = sqrt(mean(x ** 2) + eps)\n' +
                '    return x / rms\n' +
                'y1 = rms_norm([10.0, -20.0, 30.0])  # 稳幅到 RMS=1\n' +
                'y2 = rms_norm([0.0, 0.0, 0.0])      # 全零边界',
              run: () => {
                const runVec = (arr, eps) => {
                  const ms = arr.reduce((s, v) => s + v * v, 0) / arr.length;
                  const r = Math.sqrt(ms + eps);
                  return arr.map(v => v / r);
                };
                const y1 = runVec([10, -20, 30], 1e-6);
                const y2 = runVec([0, 0, 0], 1e-6);
                const rms1 = Math.sqrt(y1.reduce((s, v) => s + v * v, 0) / y1.length);
                return {
                  pass: y2.every(Number.isFinite) && Math.abs(rms1 - 1) < 1e-4,
                  stdout: `y1 = [${y1.map(v => v.toFixed(3)).join(', ')}] (RMS = ${rms1.toFixed(5)})\ny2 = [${y2.map(v => v.toFixed(3)).join(', ')}] (无 NaN 正常通过)`,
                  explain: '加上极小正数 eps=1e-6 后，正常向量精度几乎零影响，遇到全零输入也能稳稳返回 0 而不崩溃。'
                };
              }
            },
            {
              label: 'eps = 0（故意改坏）',
              codeHtml:
                'def rms_norm(x, eps=<mark class="hl-err">0.0</mark>):\n' +
                '    rms = sqrt(mean(x ** 2) + eps)\n' +
                '    return x / rms\n' +
                'y2 = rms_norm([0.0, 0.0, 0.0])  # 0.0 / 0.0 -> NaN!',
              run: () => {
                const y2 = [0, 0, 0].map(v => v / Math.sqrt(0));
                return {
                  pass: false,
                  stdout: `y2 = [${y2.join(', ')}]\nAssertionError: 检测到 NaN！一旦出现 NaN，后续所有 24 层都会瞬间传染成 NaN`,
                  explain: '分母缺少 eps 保护时，全零向量触发 0/0 = NaN，深层网络反向传播会直接整批训练崩盘。'
                };
              }
            }
          ]
        },
        {
          title: '实验 2 · RoPE 相对距离不变性验证',
          hint: '对比「旋转注入位置」与「直接把位置加到向量上」，同步平移 +12 后看内积是否保持恒等',
          modes: [
            {
              label: 'RoPE 旋转（正确）',
              codeHtml:
                'q_m, k_n   = apply_rope(q, pos=3),  apply_rope(k, pos=10)\n' +
                '<mark class="hl-ok">q_m2, k_n2 = apply_rope(q, pos=15), apply_rope(k, pos=22)</mark>\n' +
                'assert abs(dot(q_m, k_n) - dot(q_m2, k_n2)) &lt; 1e-6',
              run: () => {
                const q1 = rot2d(Q_BASE, 3 * STEP_RAD), k1 = rot2d(K_BASE, 10 * STEP_RAD);
                const q2 = rot2d(Q_BASE, 15 * STEP_RAD), k2 = rot2d(K_BASE, 22 * STEP_RAD);
                const d1 = q1[0] * k1[0] + q1[1] * k1[1];
                const d2 = q2[0] * k2[0] + q2[1] * k2[1];
                const diff = Math.abs(d1 - d2);
                return {
                  pass: diff < 1e-6,
                  stdout: `位置 (3, 10)  间距 Δ=7  点积 = ${d1.toFixed(6)}\n位置 (15, 22) 间距 Δ=7  点积 = ${d2.toFixed(6)}\n绝对误差 = ${diff.toExponential(2)} < 1e-6`,
                  explain: '正交旋转矩阵满足 (R_m q)^T (R_n k) = q^T R_(n-m) k，因此只要两词相距 7 格，不管出现在句首还是第 2000 词，点积完全相同。'
                };
              }
            },
            {
              label: '绝对位置直接相加（对比）',
              codeHtml:
                'q_m, k_n   = q + 0.1 * 3,  k + 0.1 * 10\n' +
                '<mark class="hl-err">q_m2, k_n2 = q + 0.1 * 15, k + 0.1 * 22</mark>\n' +
                'assert abs(dot(q_m, k_n) - dot(q_m2, k_n2)) &lt; 1e-6',
              run: () => {
                const add = (v, p) => [v[0] + 0.1 * p, v[1] + 0.1 * p];
                const q1 = add(Q_BASE, 3), k1 = add(K_BASE, 10);
                const q2 = add(Q_BASE, 15), k2 = add(K_BASE, 22);
                const d1 = q1[0] * k1[0] + q1[1] * k1[1];
                const d2 = q2[0] * k2[0] + q2[1] * k2[1];
                const diff = Math.abs(d1 - d2);
                return {
                  pass: false,
                  stdout: `位置 (3, 10)  点积 = ${d1.toFixed(6)}\n位置 (15, 22) 点积 = ${d2.toFixed(6)}\nAssertionError: 误差高达 ${diff.toFixed(4)}，平移后注意力分数彻底走样！`,
                  explain: '直接把位置加到向量上会破坏相对位置不变性，导致模型一碰到超出训练长度的长文本就泛化崩盘。'
                };
              }
            }
          ]
        },
        {
          title: '实验 3 · 因果掩码零泄露检测（篡改未来 Token）',
          hint: '将句尾第 5 个词的值暴力 +100，对比「有掩码」与「删掉掩码」时前面第 2 个词的输出变化',
          modes: [
            {
              label: '加上三角 −∞ 掩码（正确）',
              codeHtml:
                'scores = (Q @ K.T) / sqrt(d_h)\n' +
                '<mark class="hl-ok">scores = scores.masked_fill(triu_mask, -inf)</mark>\n' +
                'out = softmax(scores) @ V\n' +
                'assert max_abs(out[:4] - out_perturbed[:4]) &lt; 1e-6',
              run: () => {
                const runAttn = (vSeq, causal) => {
                  const T = vSeq.length;
                  const out = [];
                  for (let i = 0; i < T; i++) {
                    const logits = [];
                    for (let j = 0; j < T; j++) logits.push(causal && j > i ? -1e9 : 0.5);
                    const mx = Math.max(...logits);
                    const exps = logits.map(z => Math.exp(z - mx));
                    const sum = exps.reduce((a, b) => a + b, 0);
                    let acc = 0;
                    for (let j = 0; j < T; j++) acc += (exps[j] / sum) * vSeq[j];
                    out.push(acc);
                  }
                  return out;
                };
                const base = [1.0, 2.0, 1.5, 0.5, 1.2, 0.8];
                const pert = [1.0, 2.0, 1.5, 0.5, 101.2, 100.8];
                const o1 = runAttn(base, true), o2 = runAttn(pert, true);
                const leak = Math.max(...o1.slice(0, 4).map((v, i) => Math.abs(v - o2[i])));
                return {
                  pass: leak < 1e-6,
                  stdout: `修改位置 4~5 (+100.0) 后，前 4 个词输出最大变化:\nleak = ${leak.toExponential(2)} (严格零泄露)`,
                  explain: 'softmax(-∞) = 0，未来词的权重被严格压成 0，保证自回归训练和推理完全一致。'
                };
              }
            },
            {
              label: '删掉因果掩码（故意改坏）',
              codeHtml:
                'scores = (Q @ K.T) / sqrt(d_h)\n' +
                '<mark class="hl-err"># 已注释 masked_fill，每个词都能偷看后面的答案！</mark>\n' +
                'out = softmax(scores) @ V\n' +
                'assert max_abs(out[:4] - out_perturbed[:4]) &lt; 1e-6',
              run: () => {
                const runAttn = vSeq => {
                  const avg = vSeq.reduce((a, b) => a + b, 0) / vSeq.length;
                  return vSeq.map(() => avg);
                };
                const base = [1.0, 2.0, 1.5, 0.5, 1.2, 0.8];
                const pert = [1.0, 2.0, 1.5, 0.5, 101.2, 100.8];
                const o1 = runAttn(base), o2 = runAttn(pert);
                const leak = Math.max(...o1.slice(0, 4).map((v, i) => Math.abs(v - o2[i])));
                return {
                  pass: false,
                  stdout: `修改位置 4~5 (+100.0) 后，前 4 个词输出最大变化:\nAssertionError: 检测到未来信息泄露！前序输出偏移高达 ${leak.toFixed(4)}`,
                  explain: '去掉因果掩码后，模型训练时直接偷看标准答案导致 Loss 虚低到 0，但真正生成时因为没有未来词会立刻胡言乱语。'
                };
              }
            }
          ]
        }
      ],
      quizzes: [
        {
          q: '为什么 RoPE 旋转位置编码只作用在 Q 和 K 上，而不作用在 V 上？',
          options: [
            '因为 V 向量维度不是偶数，没法旋转',
            'Q 和 K 做点积负责算「相对位置相关性」，旋转后刚好把位置差 (n−m) 融进注意力分数；而 V 承载的是词的语义内容，不应被绝对位置扭曲',
            '因为对 V 旋转会增加 KV Cache 显存占用'
          ],
          answer: 1,
          explain: '位置信息的作用是决定「该看距离多远的哪个词」（由 Q·K 计算），而真正被加权汇总进隐藏状态的是语义内容 V。'
        },
        {
          q: 'Qwen2.5-0.5B 采用 14 个 Q 头配 2 个 KV 头（7:1 分组 GQA），它最直接的工程收益是什么？',
          options: [
            '把推理阶段的 KV Cache 显存占用与访存带宽直接降为原来的 1/7（节省 85.7%），同时几乎保持多头表达能力',
            '把词表大小缩小为原来的 1/7',
            '让模型不再需要 RMSNorm 归一化'
          ],
          answer: 0,
          explain: '推理 Decode 阶段极度受限于 KV Cache 显存与带宽，GQA 让每 7 个 Q 头复用同一份 K/V 缓存，是现代长上下文与端侧模型标配。'
        }
      ]
    });
  }
})();
