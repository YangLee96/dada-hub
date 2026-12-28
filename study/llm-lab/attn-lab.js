// ===== 大模型基础课 · 第 2 课（RMSNorm + RoPE + Causal GQA）交互引擎（3 步闭环版） =====
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tex = (expr, display = false) => window.LLM_KIT && window.LLM_KIT.tex ? window.LLM_KIT.tex(expr, display) : `<code>${esc(expr)}</code>`;

  // ==========================================================
  // 视图 ①：RMSNorm 归一化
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

    const warn = rms > 6 ? '偏大 · 易爆炸' : (rms < 0.25 ? '过弱 · 易衰减' : '正常范围');
    $('rmsInBadge').textContent = `RMS = ${rms.toFixed(2)}`;
    $('rmsInBadge').className = 'card-sub' + (rms > 6 ? ' badge-warn-txt' : '');
    $('rmsOutBadge').textContent = `RMS = ${rmsOut.toFixed(2)}`;
    $('normInNote').innerHTML = `输入均方根 <b>${rms.toFixed(2)}</b> · ${warn}`;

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
      `<div class="f-step">
        <span class="f-label">① 求均方根（Root Mean Square）</span>
        <div class="f-eq">${tex('\\operatorname{RMS}(\\mathbf{x}) = \\sqrt{\\frac{1}{D}\\sum_{i=1}^{D} x_i^2 + \\epsilon}', true)}</div>
        <div class="f-live">${tex(`= \\sqrt{${meanSq.toFixed(2)} + 10^{-6}} = \\textcolor{#30d158}{${rms.toFixed(2)}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">② 逐维缩放（RMSNorm）</span>
        <div class="f-eq">${tex('\\operatorname{RMSNorm}(\\mathbf{x}) = \\frac{\\mathbf{x}}{\\operatorname{RMS}(\\mathbf{x})} \\odot \\boldsymbol{\\gamma}', true)}</div>
        <div class="f-live">${tex(`y_0 = \\frac{${x[0].toFixed(2)}}{${rms.toFixed(2)}} \\times ${gamma.toFixed(1)} = \\textcolor{#30d158}{${y[0].toFixed(2)}}`, true)}</div>
      </div>` +
      `<div class="f-step">
        <span class="f-label">③ 对比 LayerNorm</span>
        <div class="f-desc">省去均值 ${tex('\\mu = \\frac{1}{D}\\sum x_i')} 与偏置 ${tex('\\boldsymbol{\\beta}')}，GPU / NPU 提速 <b>15%~30%</b>，精度几乎无损。</div>
      </div>` +
      `<div class="f-legend">
        <span class="f-leg-item">${tex('D')} 维度（本例 6 / Qwen2.5 为 896）</span>
        <span class="f-leg-item">${tex('\\epsilon')} <b>Epsilon（非自然常数 e）</b>：防全零输入 0/0=NaN 的 ${tex('10^{-6}')} 保护值</span>
        <span class="f-leg-item">${tex('\\boldsymbol{\\gamma}')} Gamma 缩放权重</span>
        <span class="f-leg-item">${tex('\\odot')} 逐元素相乘</span>
      </div>`;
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
    $('ropeAngleCap').textContent = `夹角 = ${Math.abs(diffDeg).toFixed(1)}°`;

    $('ropeKpis').innerHTML = `
      <div class="kpi-card"><span>相对距离 ${tex('\\Delta = n - m')}</span><b>${n - m >= 0 ? '+' : ''}${n - m}</b></div>
      <div class="kpi-card"><span>点积 ${tex('(\\mathbf{R}_m \\mathbf{q})^\\top (\\mathbf{R}_n \\mathbf{k})')}</span><b class="kpi-green">${dot.toFixed(4)}</b></div>`;

    if ($('ropeRotSub')) $('ropeRotSub').innerHTML = tex('\\mathbf{R}_m \\mathbf{x}');
    if ($('ropeFreqSub')) $('ropeFreqSub').innerHTML = tex('\\theta_k = 10000^{-2k/d}');
    if ($('ropeFormula')) {
      const delta = n - m;
      const dSign = delta >= 0 ? `+${delta}` : `${delta}`;
      $('ropeFormula').innerHTML =
        `<div class="f-step">
          <span class="f-label">① 2D 分组旋转矩阵</span>
          <div class="f-eq">${tex('\\begin{pmatrix} x\'_{2k} \\\\ x\'_{2k+1} \\end{pmatrix} = \\begin{pmatrix} \\cos m\\theta_k & -\\sin m\\theta_k \\\\ \\sin m\\theta_k & \\cos m\\theta_k \\end{pmatrix} \\begin{pmatrix} x_{2k} \\\\ x_{2k+1} \\end{pmatrix}', true)}</div>
          <div class="f-live">${tex(`\\theta_k = 10000^{-2k/d},\\quad m = ${m},\\; n = ${n}`, true)}</div>
        </div>` +
        `<div class="f-step">
          <span class="f-label">② 相对位置点积不变性</span>
          <div class="f-eq">${tex('(\\mathbf{R}_m \\mathbf{q})^\\top (\\mathbf{R}_n \\mathbf{k}) = \\mathbf{q}^\\top \\mathbf{R}_{n - m} \\mathbf{k}', true)}</div>
          <div class="f-live">${tex(`\\Delta = n - m = ${dSign} \\;\\Longrightarrow\\; \\text{dot} = \\textcolor{#30d158}{${dot.toFixed(4)}}`, true)}</div>
        </div>` +
        `<div class="f-legend">
          <span class="f-leg-item">${tex('m, n')} 位置下标</span>
          <span class="f-leg-item">${tex('\\theta_k')} Theta 角速度</span>
          <span class="f-leg-item">${tex('\\mathbf{R}_m')} 旋转矩阵</span>
          <span class="f-leg-item">${tex('\\mathbf{q}, \\mathbf{k}')} Query / Key（${tex('^\\top')} 转置）</span>
          <span class="f-leg-item">${tex('\\Delta')} Delta 相对距</span>
        </div>`;
    }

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
    mha: { name: 'MHA 多头注意力', q: 14, kv: 14, note: '每 Q 独享 1 组 KV，表达上限最高，显存最重。' },
    gqa: { name: 'GQA 分组查询', q: 14, kv: 2, note: '每 7 个 Q 复用 1 组 KV，省带宽且精度几乎持平 MHA。' },
    mqa: { name: 'MQA 多查询注意力', q: 14, kv: 1, note: '全部 Q 共用 1 组 KV，最省显存，长文精度略降。' }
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
      <div class="gqa-stat-num"><b>${kvMB.toFixed(0)} MB</b><span>省 ${savePct.toFixed(1)}%</span></div>
      <p>${esc(a.note)}</p>`;

    if ($('gqaFormula')) {
      $('gqaFormula').innerHTML =
        `<div class="f-step">
          <span class="f-label">① 因果缩放点积注意力</span>
          <div class="f-eq">${tex('\\operatorname{Attention}(\\mathbf{Q},\\mathbf{K},\\mathbf{V}) = \\operatorname{softmax}\\!\\left(\\frac{\\mathbf{Q}\\mathbf{K}^\\top}{\\sqrt{d_h}} + \\mathbf{M}\\right)\\mathbf{V}', true)}</div>
          <div class="f-live">${tex('M_{i,j} = \\begin{cases} 0 & j \\le i \\\\ -\\infty & j > i \\end{cases}', true)}</div>
        </div>` +
        `<div class="f-step">
          <span class="f-label">② KV Cache 显存公式</span>
          <div class="f-eq">${tex('\\text{VRAM}_{\\text{KV}} = 2 \\cdot L \\cdot H_{\\text{kv}} \\cdot d_h \\cdot S \\cdot 2\\,\\text{B}', true)}</div>
          <div class="f-live">${tex(`= 2 \\times 24 \\times \\textcolor{#ffd60a}{${a.kv}} \\times 64 \\times 4096 \\times 2\\,\\text{B} = \\textcolor{#30d158}{${kvMB.toFixed(0)}\\,\\text{MB}}`, true)}</div>
        </div>` +
        `<div class="f-legend">
          <span class="f-leg-item"><b>MHA / MQA</b>：Multi-Head / Multi-Query Attention</span>
          <span class="f-leg-item">${tex('\\mathbf{Q},\\mathbf{K},\\mathbf{V}')} Query / Key / Value</span>
          <span class="f-leg-item">${tex('d_h')} 单头维 64</span>
          <span class="f-leg-item">${tex('\\mathbf{M}')} Causal Mask 因果掩码</span>
          <span class="f-leg-item"><b>VRAM</b> 显存（${tex('L')}=24 层，${tex('H_{\\text{kv}}')}=KV 头数，${tex('S')}=4096，${tex('2\\,\\text{B}')}=BF16）</span>
        </div>`;
    }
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
    let attnLayerFlowCtrl = null;
    let curSubTab = 'norm';
    let curStage = 'demo';
    const syncLayerFlow = () => {
      const visible = curStage === 'demo' && curSubTab === 'flow';
      if (visible) {
        const host = $('attnLayerFlowHost');
        if (!attnLayerFlowCtrl && host && window.LLM_LAYER_FLOW) {
          attnLayerFlowCtrl = window.LLM_LAYER_FLOW.mount(host, { autoPlay: true });
        } else if (attnLayerFlowCtrl) {
          attnLayerFlowCtrl.resume();
        }
      } else if (attnLayerFlowCtrl) {
        attnLayerFlowCtrl.pause();
      }
    };
    const colabBase = 'https://colab.research.google.com/github/YangLee96/dada-hub/blob/main/study/llm-lab/notebooks/';
    window.LLM_KIT.initLesson({
      id: 'attention',
      subTabs: ['norm', 'rope', 'gqa', 'flow'],
      onSubChange(sub) { curSubTab = sub; syncLayerFlow(); },
      onStageChange(stage) { curStage = stage; syncLayerFlow(); },
      colabUrl: colabBase + '02_attention_rope.ipynb',
      nextLesson: { href: '03-pretrain.html', label: '下一课：03 SwiGLU 与预训练 →' },
      cells: [
        {
          title: '用例 1 · RMSNorm 除零保护（eps=1e-6 vs eps=0）',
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
          title: '用例 2 · RoPE 相对距离不变性验证',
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
          title: '用例 3 · 因果掩码零泄露检测（篡改未来 Token）',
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
          q: '为什么 RoPE 旋转位置编码只作用在 $\\mathbf{Q}$ 和 $\\mathbf{K}$ 上，而不作用在 $\\mathbf{V}$ 上？',
          options: [
            '因为 $\\mathbf{V}$ 向量的隐藏维度通常不是偶数，无法两两配对做二维旋转',
            '$\\mathbf{Q}\\cdot\\mathbf{K}$ 负责通过位置差 $(n-m)$ 算相关性；$\\mathbf{V}$ 承载语义内容，不应被绝对位置旋转扭曲',
            '因为对 $\\mathbf{V}$ 做旋转会让 KV Cache 的显存占用直接翻倍'
          ],
          answer: 1,
          explain: '位置编码的作用是决定「该看距离多远的哪个词」（由 $(\\mathbf{R}_m\\mathbf{q})^\\top(\\mathbf{R}_n\\mathbf{k})$ 计算），而加权汇总的 $\\mathbf{V}$ 应保持纯语义信息。'
        },
        {
          q: 'Qwen2.5-0.5B 采用 14 个 Q 头共享 2 个 KV 头（7:1 分组 GQA），最直接的工程收益是什么？',
          options: [
            '推理阶段 KV Cache 显存与访存带宽直降为原来的 $1/7$（省 85.7%），同时效果几乎持平 MHA',
            '把模型的输入词表矩阵显存直接压缩为原来的 $1/7$',
            '让模型在所有 24 层中都可以省略 RMSNorm 归一化步骤'
          ],
          answer: 0,
          explain: '自回归 Decode 阶段是典型的访存受限（Memory-Bound）任务，GQA 砍掉 85.7% 的 KV Cache 读取量，是长上下文与端侧部署标配。'
        },
        {
          q: 'RMSNorm 相比传统 LayerNorm，省掉了哪两项计算，且为什么精度几乎无损？',
          options: [
            '省掉了平方和开根号，改用绝对值求和直接代替均方根',
            '省掉了减均值 $\\mu$ 与可学习偏置 $\\boldsymbol{\\beta}$；稳幅的核心在于缩放不变性而非平移，GPU/NPU 提速 15%~30%',
            '省掉了可学习缩放参数 $\\boldsymbol{\\gamma}$，所有维度强制锁定相同方差'
          ],
          answer: 1,
          explain: 'RMSNorm 只需一次归约计算 $\\operatorname{RMS}(\\mathbf{x}) = \\sqrt{\\frac{1}{D}\\sum x_i^2 + \\epsilon}$，减少一遍均值读取和偏置写回，大幅降低访存开销。'
        },
        {
          q: 'RMSNorm 公式分母里的极小常数 $\\epsilon = 10^{-6}$ 起什么关键作用？',
          options: [
            '把输出向量的最终标准差强制平滑调整为 $10^{-6}$',
            '在输入为全零向量（如 padding）时防止分母为 0 触发 0/0 = NaN，避免经 24 层传染崩盘',
            '作为微弱随机噪声注入特征图，防止大模型过拟合训练集'
          ],
          answer: 1,
          explain: '没有 $\\epsilon$ 保护时，全零边界向量会产生 NaN，随后在残差连接与反向传播中瞬间污染整个网络的权重。'
        },
        {
          q: '缩放点积注意力为什么要除以 $\\sqrt{d_h}$（如 $d_h=64$ 时除以 8）？',
          options: [
            '点积 $\\mathbf{q}\\cdot\\mathbf{k}$ 方差随 $d_h$ 线性增长，不缩放会把 $\\operatorname{softmax}$ 推入饱和区导致梯度消失',
            '不除以 $\\sqrt{d_h}$ 会导致矩阵维度对不上，无法继续右乘 $\\mathbf{V}$ 矩阵',
            '只是为了让注意力矩阵每一行所有元素的算术平均值恰好等于 1'
          ],
          answer: 0,
          explain: '若各维独立且方差为 1，点积方差等于 $d_h$；除以 $\\sqrt{d_h}$ 可把方差拉回 1，避免 $\\operatorname{softmax}$ 退化为极端 one-hot 分布。'
        },
        {
          q: '因果掩码为什么必须在 $\\operatorname{softmax}$ 之前加 $-\\infty$，而不是在 $\\operatorname{softmax}$ 之后把右上角乘 0？',
          options: [
            '乘 0 会破坏浮点数精度，而硬件指令处理 $-\\infty$ 速度更快',
            '先加 $-\\infty$ 使 $e^{-\\infty}=0$ 且剩余历史词概率之和仍严格为 1；后乘 0 会让未来词偷走分母权重导致和小于 1',
            '两者在数学上完全等价，只是工程论文里习惯写成加 $-\\infty$'
          ],
          answer: 1,
          explain: '只有掩码前置，$\\operatorname{softmax}$ 的分母才只累加历史合法词，保证每行注意力权重构成合法的概率分布。'
        }
      ]
    });
    if (window.LLM_KIT.initGlossary) {
      window.LLM_KIT.initGlossary([
        'RMSNorm', 'RMS', 'LayerNorm', 'RoPE', 'GQA', 'MHA', 'MQA',
        'Query', 'Key', 'Value', 'KV Cache', 'Softmax', 'VRAM', 'BF16',
        'NaN', 'Padding', 'GPU', 'NPU', 'Transformer'
      ], 'glossaryHost');
    }
  }
})();
