// ===== 磁力波纹背景 =====
// 点阵被鼠标「吸」过去；快速移动或点击会从鼠标处荡开一圈波纹；静止时整片点阵缓慢起伏。
// 关闭动画偏好（prefers-reduced-motion）时只画静态点阵；页面隐藏时暂停。
(function () {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = document.createElement('canvas');
  cv.id = 'field';
  cv.setAttribute('aria-hidden', 'true');
  document.body.prepend(cv);
  const ctx = cv.getContext('2d');

  const R = 300;          // 磁力作用半径
  const PULL = 40;        // 最大吸附位移
  const SPEED = 560;      // 波纹扩散速度 px/s
  const LIFE = 1.6;       // 波纹寿命 s
  let W = 0, H = 0, N = 0, GAP = 30;
  let hx, hy, ox, oy, vx, vy;            // 原位、偏移、速度
  const P = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, lx: 0, ly: 0, lt: 0, on: false };
  const ripples = [];
  let lastRipple = 0, t0 = performance.now();

  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    GAP = W < 700 ? 26 : 30;
    const cols = Math.ceil(W / GAP) + 1, rows = Math.ceil(H / GAP) + 1;
    const x0 = (W - (cols - 1) * GAP) / 2, y0 = (H - (rows - 1) * GAP) / 2;
    N = cols * rows;
    hx = new Float32Array(N); hy = new Float32Array(N);
    ox = new Float32Array(N); oy = new Float32Array(N);
    vx = new Float32Array(N); vy = new Float32Array(N);
    let i = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) { hx[i] = x0 + c * GAP; hy[i] = y0 + r * GAP; }
  }

  function ripple(x, y, amp) {
    ripples.push({ x, y, amp, t: performance.now() });
    if (ripples.length > 8) ripples.shift();
  }

  // 颜色：蓝 → 紫 → 粉，随角度和时间流动
  function tint(a, e, t) {
    const k = 0.5 + 0.5 * Math.sin(a + t * 0.9);
    const h = 212 + 118 * k;
    return `hsla(${h.toFixed(0)}, 100%, ${(66 + 12 * e).toFixed(0)}%, ${(0.35 + e * 0.65).toFixed(3)})`;
  }

  function frame(now) {
    const t = (now - t0) / 1000;
    P.x += (P.tx - P.x) * 0.2; P.y += (P.ty - P.y) * 0.2;
    for (let j = ripples.length - 1; j >= 0; j--) if ((now - ripples[j].t) / 1000 > LIFE) ripples.splice(j, 1);

    ctx.clearRect(0, 0, W, H);
    // 底层：不受影响的点一次性画完
    ctx.fillStyle = 'rgba(255,255,255,0.17)';
    ctx.beginPath();
    const hot = [];
    for (let i = 0; i < N; i++) {
      const bx = hx[i], by = hy[i];
      let tx = 0, ty = 0, e = 0;
      // 磁力吸附
      const dx = P.x - bx, dy = P.y - by, d = Math.hypot(dx, dy);
      if (d < R && d > 0.01) {
        const f = 1 - d / R, amt = Math.min(f * f * PULL, d * 0.55);
        tx += dx / d * amt; ty += dy / d * amt; e = Math.max(e, f * f);
      }
      // 波纹：一圈向外推的高斯波
      for (let j = 0; j < ripples.length; j++) {
        const rp = ripples[j], age = (now - rp.t) / 1000;
        const rx = bx - rp.x, ry = by - rp.y, rd = Math.hypot(rx, ry) || 1;
        const band = (rd - age * SPEED) / 70;
        if (band > -3 && band < 3) {
          const w = Math.exp(-band * band) * rp.amp * (1 - age / LIFE);
          tx += rx / rd * w * 16; ty += ry / rd * w * 16; e = Math.max(e, w * 0.8);
        }
      }
      // 呼吸：整片缓慢起伏
      ty += Math.sin(bx * 0.011 + t * 1.1) * Math.cos(by * 0.009 - t * 0.8) * 1.8;
      // 弹簧：带回弹，形成波浪感
      vx[i] = (vx[i] + (tx - ox[i]) * 0.085) * 0.83;
      vy[i] = (vy[i] + (ty - oy[i]) * 0.085) * 0.83;
      ox[i] += vx[i]; oy[i] += vy[i];
      const x = bx + ox[i], y = by + oy[i];
      if (e < 0.02) { ctx.moveTo(x + 1.2, y); ctx.arc(x, y, 1.2, 0, 6.2832); }
      else hot.push(x, y, e, Math.atan2(dy, dx));
    }
    ctx.fill();
    // 上层：被吸住或被波纹扫过的点，拉成指向鼠标的短线（像磁场里的铁屑）并着色
    ctx.lineCap = 'round';
    for (let k = 0; k < hot.length; k += 4) {
      const e = Math.min(1, hot[k + 2]), a = hot[k + 3];
      const L = 1 + e * 7, c = Math.cos(a) * L, s = Math.sin(a) * L;
      ctx.strokeStyle = tint(a, e, t);
      ctx.lineWidth = 2.2 + e * 1.6;
      ctx.beginPath(); ctx.moveTo(hot[k] - c, hot[k + 1] - s); ctx.lineTo(hot[k] + c, hot[k + 1] + s); ctx.stroke();
    }
    if (!document.hidden) requestAnimationFrame(frame);
  }

  function drawStatic() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.17)';
    ctx.beginPath();
    for (let i = 0; i < N; i++) { ctx.moveTo(hx[i] + 1.2, hy[i]); ctx.arc(hx[i], hy[i], 1.2, 0, 6.2832); }
    ctx.fill();
  }

  build();
  addEventListener('resize', () => { build(); if (reduced) drawStatic(); });
  if (reduced) { drawStatic(); return; }

  addEventListener('pointermove', e => {
    const now = performance.now();
    P.tx = e.clientX; P.ty = e.clientY;
    if (!P.on) { P.x = P.tx; P.y = P.ty; P.on = true; }
    const dt = Math.max(1, now - P.lt), sp = Math.hypot(e.clientX - P.lx, e.clientY - P.ly) / dt;
    if (sp > 1.1 && now - lastRipple > 160) { ripple(e.clientX, e.clientY, Math.min(1, sp / 3)); lastRipple = now; }
    P.lx = e.clientX; P.ly = e.clientY; P.lt = now;
  }, { passive: true });
  addEventListener('pointerdown', e => ripple(e.clientX, e.clientY, 1.2), { passive: true });
  document.addEventListener('pointerleave', () => { P.tx = P.ty = -1e4; P.on = false; });
  addEventListener('blur', () => { P.tx = P.ty = -1e4; P.on = false; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestAnimationFrame(frame); });

  ripple(W / 2, H * 0.42, 0.9);   // 打开页面时从中间荡开一圈
  requestAnimationFrame(frame);
})();
