// ===== 地铁 · 车站结构示意（3D）：出入口、各线站台的上下层次 =====
// 数据由 tools/station3d.py 从 OpenStreetMap 生成（research/subway/data/station3d/<城市>.json）。
// 平面位置是真实坐标（米）；上下只表示 OSM 标注的层次顺序，不是实际深度。站厅、通道没有公开数据，不画。
window.STATION3D = (function () {
  // 上下方向是示意：最深的一层画在地面圆盘半径的一半处，其他层按 OSM layer 等比例排开
  // 画布按面板的实际像素宽度建（文字不会被缩小），窄屏用更高的比例
  let W = 1000, H = 640;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function render(box, M, LM, colour) {
    // 画面范围：出入口和站台的最远点
    const pts = [...M.entrances.map(e => e.xy), ...M.platforms.flatMap(p => p.pts)];
    const R = Math.max(150, ...pts.map(([x, y]) => Math.hypot(x, y))) * 1.18;
    const deep = Math.max(1, ...M.platforms.map(p => -(p.layer || 0)));
    const ZS = R * 0.5 / deep, PILLAR = R * 0.07;
    const zOf = p => (p.layer == null ? 0 : p.layer * ZS);
    // 按「线 + 层」分组，一组一块示意楼板
    const groups = {};
    M.platforms.forEach(p => {
      const k = p.line + '|' + p.layer;
      (groups[k] = groups[k] || { line: p.line, layer: p.layer, z: zOf(p), plats: [] }).plats.push(p);
    });
    const G = Object.values(groups).sort((a, b) => a.z - b.z);
    const zMin = Math.min(0, ...G.map(g => g.z));
    const view = { yaw: -25, el: 32 };

    const size = () => {
      W = Math.max(300, Math.round(box.clientWidth - 28));
      H = Math.round(W < 640 ? W * 0.95 : Math.min(W * 0.62, 680));
    };
    size();
    box.innerHTML = `<div class="s3-tools">
        <button type="button" data-v="tilt" class="on">斜视</button><button type="button" data-v="top">俯视</button><button type="button" data-v="side">侧视</button>
        <span class="s3-hint">拖动画面可以旋转</span></div>
      <svg class="s3-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(M.n)}站结构示意：${M.entrances.length} 个出入口，${G.length} 层站台"></svg>`;
    const svg = box.querySelector('svg');

    function proj([x, y], z) {
      const t = view.yaw * Math.PI / 180, e = view.el * Math.PI / 180;
      const xr = x * Math.cos(t) - y * Math.sin(t), yr = x * Math.sin(t) + y * Math.cos(t);
      return [xr, -yr * Math.sin(e) - z * Math.cos(e)];
    }
    function draw() {
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      // 缩放：让地面圆盘和最深一层都放得下
      const e = view.el * Math.PI / 180;
      // 地面圆盘绕竖轴转不变，所以只要放下「圆盘上沿 + 立柱」到「圆盘下沿或最深一层」这段高度
      const top = -R * Math.sin(e) - PILLAR * Math.cos(e) - R * 0.06, bottom = R * Math.sin(e) - zMin * Math.cos(e) + R * 0.04;
      const s = Math.min((W - (W < 640 ? 24 : 80)) / (2 * R), (H - 40) / (bottom - top));
      const oy = H / 2 - (top + bottom) / 2 * s;
      const P = (xy, z) => { const [a, b] = proj(xy, z); return [W / 2 + a * s, oy + b * s]; };
      const path = (arr, z, close) => arr.map((p, i) => (i ? 'L' : 'M') + P(p, z).map(v => v.toFixed(1)).join(',')).join('') + (close ? 'Z' : '');
      const circle = (r, z) => Array.from({ length: 73 }, (_, i) => [r * Math.cos(i * Math.PI / 36), r * Math.sin(i * Math.PI / 36)]);
      let out = `<defs><clipPath id="s3clip"><path d="${path(circle(R), 0, true)}"/></clipPath></defs>`;

      // 1. 地下：每组站台一块楼板（站台外扩 25 米的矩形），从深到浅
      G.forEach(g => {
        const col = colour(LM[g.line].colour);
        const xs = g.plats.flatMap(p => p.pts.map(q => q[0])), ys = g.plats.flatMap(p => p.pts.map(q => q[1]));
        const pad = 25, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        // 竖线：从地面到这一层
        out += `<path d="${path([[cx, cy], [cx, cy]], 0).split('L')[0]}L${P([cx, cy], g.z).map(v => v.toFixed(1)).join(',')}" class="s3-drop" stroke="${col}"/>`;
        const rect = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        if (g.z < 0) out += rect.map(q => `<path d="M${P(q, 0).map(v => v.toFixed(1)).join(',')}L${P(q, g.z).map(v => v.toFixed(1)).join(',')}" class="s3-edge" stroke="${col}"/>`).join('');
        out += `<path d="${path(rect, g.z, true)}" class="s3-slab" fill="${col}" stroke="${col}"/>`;
        g.plats.forEach(p => {
          out += p.area
            ? `<path d="${path(p.pts, g.z, true)}" class="s3-plat-a" fill="${col}"><title>${esc(LM[g.line].label)} 站台</title></path>`
            : `<path d="${path(p.pts, g.z)}" class="s3-plat" stroke="${col}" stroke-width="${Math.max(3, 9 * s).toFixed(1)}"><title>${esc(LM[g.line].label)} 站台</title></path>`;
        });
        const [lx, ly] = P([x1, y0], g.z), narrow = W < 640;
        const lt = `${LM[g.line].label.replace(/^北京地铁\s*/, '')} · ${g.layer == null ? (narrow ? '没标层次' : 'OSM 没标层次（按地面画）') : (narrow ? 'layer ' : 'OSM layer ') + g.layer}`;
        const tw = [...lt].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 15 : 8.5), 0);
        out += `<text x="${Math.max(6, Math.min(lx + 8, W - 6 - tw)).toFixed(1)}" y="${(ly + 4).toFixed(1)}" class="s3-lvl" fill="${col}">${esc(lt)}</text>`;
      });

      // 2. 地面：半透明圆盘 + 道路
      out += `<path d="${path(circle(R), 0, true)}" class="s3-ground"/>`;
      out += `<g clip-path="url(#s3clip)">${M.roads.map(r => `<path d="${path(r.pts, 0)}" class="s3-road ${r.kind}"/>`).join('')}</g>`;
      // 路名：每个名字标一次，取圆盘内最长那段的中点
      const named = {};
      M.roads.forEach(r => {
        if (!r.name) return;
        const inside = r.pts.filter(([x, y]) => Math.hypot(x, y) < R * 0.85);
        if (inside.length < 2) return;
        const len = inside.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - inside[i][0], q[1] - inside[i][1]), 0);
        if (!named[r.name] || named[r.name].len < len) named[r.name] = { len, at: inside[Math.floor(inside.length / 2)] };
      });
      Object.entries(named).filter(([, v]) => v.len > R * 0.5).forEach(([n, v]) => {
        const [x, y] = P(v.at, 0);
        out += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="s3-rname">${esc(n)}</text>`;
      });
      // 北
      const [nx, ny] = P([0, R * 1.04], 0), [nx0, ny0] = P([0, R * 0.9], 0);
      out += `<path d="M${nx0.toFixed(1)},${ny0.toFixed(1)}L${nx.toFixed(1)},${ny.toFixed(1)}" class="s3-north"/><text x="${nx.toFixed(1)}" y="${(ny - 6).toFixed(1)}" class="s3-n">北</text>`;
      // 车站中心
      const [sx, sy] = P([0, 0], 0);
      out += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="3" class="s3-center"><title>OSM 车站点</title></circle>`;

      // 3. 出入口：立柱 + 编号，按离镜头远近排序
      const ents = M.entrances.map(en => ({ en, d: proj(en.xy, 0)[1] })).sort((a, b) => a.d - b.d);
      ents.forEach(({ en }) => {
        const [bx, by] = P(en.xy, 0), [tx, ty] = P(en.xy, PILLAR);
        const cls = en.ref ? 's3-ent' : 's3-ent none';
        out += `<g class="${cls}"><title>${esc(en.ref ? en.ref + ' 口' : '没写编号的出入口')} · ${esc(en.where)}${en.wheelchair === 'yes' ? ' · 无障碍' : ''}</title>
          <path d="M${bx.toFixed(1)},${by.toFixed(1)}L${tx.toFixed(1)},${ty.toFixed(1)}"/><circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="3"/>
          <rect x="${(tx - 15).toFixed(1)}" y="${(ty - 21).toFixed(1)}" width="30" height="20" rx="6"/><text x="${tx.toFixed(1)}" y="${(ty - 7).toFixed(1)}">${esc(en.ref || '?')}</text></g>`;
      });
      // 比例尺（地面上的 100 米）
      const bar = 100 * s;
      out += `<path d="M24,${H - 22}h${bar.toFixed(1)}" class="s3-bar"/><text x="${(24 + bar / 2).toFixed(1)}" y="${H - 30}" class="s3-bartx">100 米（地面）</text>`;
      svg.innerHTML = out;
    }

    // 交互：拖动旋转（左右转方向，上下改俯仰）
    let drag = null;
    svg.addEventListener('pointerdown', ev => { drag = { x: ev.clientX, y: ev.clientY, yaw: view.yaw, el: view.el }; svg.setPointerCapture(ev.pointerId); });
    svg.addEventListener('pointermove', ev => {
      if (!drag) return;
      view.yaw = drag.yaw + (ev.clientX - drag.x) * 0.4;
      view.el = Math.max(8, Math.min(90, drag.el + (ev.clientY - drag.y) * 0.3));
      box.querySelectorAll('.s3-tools button').forEach(b => b.classList.remove('on'));
      draw();
    });
    const end = () => { drag = null; };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    const VIEWS = { tilt: { yaw: -25, el: 32 }, top: { yaw: 0, el: 90 }, side: { yaw: 0, el: 8 } };
    box.querySelector('.s3-tools').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-v]');
      if (!b) return;
      Object.assign(view, VIEWS[b.dataset.v]);
      box.querySelectorAll('.s3-tools button').forEach(x => x.classList.toggle('on', x === b));
      draw();
    });
    draw();
    let rt;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { const w = W; size(); if (W !== w) draw(); }, 150); });
  }

  // 出入口表 + 说明
  function table(M, LM, colour) {
    const wc = { yes: '有', no: '没有', limited: '部分' };
    const rows = M.entrances.map(e => `<tr><td>${e.ref ? `<b>${esc(e.ref)}</b>` : '<span class="mute">没写编号</span>'}</td><td>${esc(e.where)}</td>
      <td>${e.wheelchair ? esc(wc[e.wheelchair] || e.wheelchair) : '<span class="mute">没标</span>'}</td>
      <td><a class="inline" href="https://www.openstreetmap.org/node/${e.osm}" target="_blank" rel="noopener noreferrer">${e.osm} ↗</a></td></tr>`).join('');
    const nNo = M.entrances.filter(e => !e.ref).length;
    const lv = {};
    M.platforms.forEach(p => { lv[p.line] = p.layer; });
    const order = Object.entries(lv).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
    return {
      list: `<table class="sp-table s3-table"><thead><tr><th>出入口</th><th>位置（相对 OSM 车站点）</th><th>无障碍</th><th>OSM</th></tr></thead><tbody>${rows}</tbody></table>`,
      note: `<p>OSM 里这个站收录了 <b>${M.entrances.length}</b> 个出入口${nNo ? `，其中 ${nNo} 个没写编号` : ''}；OSM 是志愿者绘制的，实际出入口可能更多。
        站台从上到下：${order.map(([k, l]) => `<span class="s3-chip" style="--lc:${colour(LM[k].colour)}">${esc(LM[k].label.replace(/^北京地铁\s*/, ''))} ${l == null ? '（没标层次）' : `（layer ${l}）`}</span>`).join(' ')}。
        上下顺序取自 OSM 的 layer 标注，只表示谁在上、谁在下，<b>不是实际深度</b>；站厅、换乘通道和出入口通道的形状没有公开数据，不画。</p>`
    };
  }

  return { render, table };
})();
