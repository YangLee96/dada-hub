// ===== 形态示意图：每种形态一张小 SVG（颜色跟随卡片的 --c） =====
window.SUBWAY_SCHEM = (function () {
  const st = (x, y, k) => `<circle cx="${x}" cy="${y}" r="${k ? 6 : 4.5}" class="${k ? 'stk' : 'st'}"/>`;
  const ln = (d, c) => `<path d="${d}" class="${c || 'a'}" fill="none"/>`;
  const tx = (x, y, s, a) => `<text x="${x}" y="${y}" class="t" text-anchor="${a || 'middle'}">${s}</text>`;
  const arr = (x, y, ang) => `<path d="M0,-4 L7,0 L0,4 Z" class="af" transform="translate(${x},${y}) rotate(${ang})"/>`;
  const D = {
    T1: () => ln('M20,55 H220') + [20, 70, 120, 170, 220].map((x, i) => st(x, 55, i === 0 || i === 4)).join('') + arr(150, 40, 0) + arr(90, 70, 180) + tx(150, 33, '上行') + tx(90, 86, '下行'),
    T2: () => `<circle cx="120" cy="55" r="38" class="a" fill="none"/><circle cx="120" cy="55" r="28" class="a2" fill="none"/>` +
      [0, 60, 120, 180, 240, 300].map(a => { const r = a * Math.PI / 180; return st(120 + 33 * Math.cos(r), 55 + 33 * Math.sin(r)); }).join('') + arr(158, 52, 90) + arr(92, 58, 270) + tx(195, 40, '外环', 'start') + tx(195, 76, '内环', 'start'),
    T3: () => ln('M20,55 H130') + `<path d="M130,55 C150,55 150,20 185,20 C220,20 220,90 185,90 C150,90 150,55 130,55" class="a" fill="none"/>` + st(20, 55, 1) + st(75, 55) + st(185, 20) + st(185, 90) + arr(214, 55, 90) + tx(185, 60, '单向'),
    T4: () => ln('M20,60 H110') + ln('M110,60 C140,60 150,25 210,25') + ln('M110,60 C140,60 150,92 210,92') + st(20, 60, 1) + st(65, 60) + st(110, 60, 1) + st(210, 25) + st(210, 92) + tx(110, 84, '分叉站'),
    T5: () => ln('M20,35 H220') + ln('M20,80 H220', 'a2') + [20, 100, 220].map(x => st(x, 35, 1)).join('') + [20, 60, 100, 140, 180, 220].map(x => st(x, 80)).join('') +
      `<path d="M100,35 C130,8 190,8 220,35" class="d" fill="none"/>` + tx(160, 16, '跨站') + tx(10, 38, '快', 'end') + tx(10, 83, '慢', 'end'),
    T6: () => ln('M20,45 H220') + ln('M20,72 H140', 'y') + `<path d="M140,72 C158,72 158,52 140,52" class="y" fill="none"/>` + [20, 70, 140, 220].map((x, i) => st(x, 45, i === 0 || i === 3)).join('') + tx(140, 95, '小交路折返'),
    J4: () => ln('M20,60 H110') + ln('M110,60 C140,60 150,25 210,25') + ln('M110,60 C140,60 150,92 210,92') +
      `<rect x="40" y="52" width="26" height="16" rx="8" class="tr"/><rect x="70" y="52" width="26" height="16" rx="8" class="tr2"/>` + st(110, 60, 1) + tx(170, 18, '前部车厢') + tx(170, 108, '后部车厢'),
    S1: () => ln('M30,85 H210', 'g') + `<path d="M30,85 L65,45 L100,85" class="a" fill="none"/>` + `<path d="M120,85 L140,55 H190 L210,85" class="g" fill="none"/>` + st(30, 85, 1) + st(100, 85, 1) + tx(65, 35, '< 800 m'),
    S2: () => ln('M20,85 H220', 'g') + `<path d="M20,85 L45,40 H195 L220,85" class="a" fill="none"/>` + st(20, 85, 1) + st(220, 85, 1) + tx(120, 30, '> 4 km · 中途无信号') + `<rect x="80" y="50" width="80" height="30" rx="6" class="dark"/>` + tx(120, 69, '隧道'),
    S3: () => ln('M20,55 H220') + `<circle cx="120" cy="55" r="7" class="dash"/>` + st(20, 55, 1) + st(220, 55, 1) + `<rect x="140" y="47" width="30" height="16" rx="8" class="tr"/>` + arr(178, 55, 0) + tx(120, 33, '经过 · 不停'),
    S4: () => ln('M20,55 H220') + st(20, 55, 1) + st(220, 55, 1) + `<rect x="105" y="47" width="30" height="16" rx="8" class="tr"/>` + `<rect x="112" y="25" width="5" height="12" class="af"/><rect x="123" y="25" width="5" height="12" class="af"/>` + tx(120, 85, '区间临停'),
    S5: () => [[30, 'a', 8], [60, 'a2', 2], [88, 'g', 5]].map(([y, c, A]) => `<path d="${Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${20 + i * 5},${(y + Math.sin(i * 1.7) * A * (i % 3 ? 1 : .4)).toFixed(1)}`).join(' ')}" class="${c}" fill="none"/>`).join('') + tx(225, 33, '钢轮', 'end') + tx(225, 63, '磁浮', 'end') + tx(225, 103, '胶轮', 'end'),
    C1: () => `<ellipse cx="120" cy="60" rx="100" ry="40" class="cov"/>` + ln('M15,60 H225') + [50, 120, 190].map(x => st(x, 60)).join('') + `<path d="M120,14 L114,34 M120,14 L126,34" class="w" fill="none"/>` + tx(120, 92, '一个小区 → 多个站'),
    C2: () => `<rect x="20" y="40" width="200" height="34" rx="17" class="dark"/>` + ln('M30,57 H210') + st(40, 57, 1) + st(200, 57, 1) + `<path d="M40,20 L190,52" class="d" fill="none"/>` + tx(40, 15, 'A 小区') + tx(200, 95, '已到 B，仍连 A'),
    C3: () => ln('M20,55 H220') + ln('M120,10 V100', 'a2') + ln('M40,95 L200,15', 'y') + `<rect x="106" y="41" width="28" height="28" rx="9" class="hub"/>` + tx(165, 100, '同一小区 · 多线'),
    C4: () => `<path d="M30,20 H210" class="g"/>` + ln('M40,55 H200') + ln('M40,88 H200', 'a2') + st(120, 55) + st(120, 88) + tx(25, 24, '地面', 'start') + tx(205, 58, '-1', 'start') + tx(205, 91, '-2', 'start'),
    C5: () => ln('M20,55 H220') + st(20, 55, 1) + st(220, 55, 1) + `<circle cx="120" cy="55" r="8" class="dash"/>` + tx(120, 35, '新站 ?') + `<path d="M120,70 C150,95 190,90 215,65" class="d" fill="none"/>` + tx(170, 104, '错归为下一站'),
    C6: () => ln('M20,40 H220') + ln('M20,80 H220', 'a2') + st(80, 40, 1) + st(160, 80, 1) + tx(80, 25, '「浅草」') + tx(160, 104, '「浅草」') + `<path d="M85,47 L155,73" class="d" fill="none"/>`
  };
  function svg(id, cls) {
    const f = D[id];
    return `<svg class="sch ${cls || ''}" viewBox="0 0 240 110" role="img" aria-label="${id} 示意图">${f ? f() : ''}</svg>`;
  }
  return { svg };
})();
