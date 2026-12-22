// ===== 地铁 · 车站结构示意（3D）：出入口、各线站台的上下层次 =====
// 数据由 tools/station3d.py 从 OpenStreetMap 生成（research/subway/data/station3d/<城市>.json）。
// 平面位置是真实坐标（米）；上下只表示 OSM 标注的层次顺序，不是实际深度。站厅、通道没有公开数据，不画。
// 地面铺 OSM 地图瓦片：俯仰、旋转都是线性变换，整组瓦片用一个 matrix() 摆到地面上，转动时只改矩阵。
window.STATION3D = (function () {
  // 上下方向是示意：最深的一层画在地面圆盘半径的一半处，其他层按 OSM layer 等比例排开
  // 画布按面板的实际像素宽度建（文字不会被缩小），窄屏用更高的比例
  let W = 1000, H = 640;
  const lineName = l => (window.ST && ST.short ? ST.short(l) : String(l).replace(/^[\u4e00-\u9fff]{2,3}(地铁|轨道交通)\s*/, ''));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function render(box, M, LM, colour) {
    // 画面范围：出入口和站台的最远点
    const pts = [...M.entrances.map(e => e.xy), ...M.platforms.flatMap(p => p.pts)];
    const R = M.simple ? 270 : Math.max(150, ...pts.map(([x, y]) => Math.hypot(x, y))) * 1.18;
    const deep = Math.max(1, ...M.platforms.map(p => Math.abs(p.layer || 0)));
    const ZS = R * 0.5 / deep, PILLAR = R * 0.07;
    const zOf = p => (p.layer == null ? 0 : p.layer * ZS);
    // 按「线 + 层」分组，一组一块示意楼板
    const groups = {};
    M.platforms.forEach(p => {
      const k = p.line + '|' + p.layer;
      (groups[k] = groups[k] || { line: p.line, layer: p.layer, z: zOf(p), plats: [] }).plats.push(p);
    });
    const G = Object.values(groups).sort((a, b) => a.z - b.z);
    const zMin = Math.min(0, ...G.map(g => g.z)), zMax = Math.max(0, ...G.map(g => g.z));
    const view = { yaw: -25, el: 32 };

    const size = () => {
      W = Math.max(300, Math.round(box.clientWidth - 28));
      // 车站页左侧面板里用更扁的比例，让右侧卡片和它一屏放下
      H = box.closest('.st-vis') ? Math.round(W < 640 ? W * 0.8 : Math.min(W * 0.56, 440)) : Math.round(W < 640 ? W * 0.95 : Math.min(W * 0.62, 680));
    };
    size();
    box.innerHTML = `<div class="s3-tools">
        <button type="button" data-v="tilt" class="on">斜视</button><button type="button" data-v="top">俯视</button><button type="button" data-v="side">侧视</button>
        <span class="s3-hint">拖动画面可以旋转</span></div>
      <svg class="s3-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(M.n)}站结构示意：${M.entrances.length} 个出入口，${G.length} 层站台">
        <defs><clipPath id="s3clip"><path/></clipPath></defs><g class="s3-under"></g><g clip-path="url(#s3clip)"><g class="s3-tiles"></g></g><g class="s3-over"></g>
      </svg>`;
    const svg = box.querySelector('svg'), gUnder = svg.querySelector('.s3-under'), gOver = svg.querySelector('.s3-over'), gTiles = svg.querySelector('.s3-tiles');
    const clip = svg.querySelector('#s3clip path');

    // OSM 瓦片：覆盖地面圆盘的那几张，坐标换算成以车站为原点的米（和 tools/station3d.py 的 local() 一样）
    (function tiles() {
      const [lat0, lon0] = M.ll, z = R > 420 ? 16 : 17, n = 2 ** z, kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
      const tx = lon => Math.floor((lon + 180) / 360 * n);
      const ty = lat => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
      const lonOf = x => x / n * 360 - 180, latOf = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
      const x0 = tx(lon0 - R / kx), x1 = tx(lon0 + R / kx), y0 = ty(lat0 + R / ky), y1 = ty(lat0 - R / ky);
      let h = '';
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
        const u0 = (lonOf(x) - lon0) * kx, u1 = (lonOf(x + 1) - lon0) * kx, v0 = -(latOf(y) - lat0) * ky, v1 = -(latOf(y + 1) - lat0) * ky;
        h += `<image href="https://tile.openstreetmap.org/${z}/${x}/${y}.png" x="${u0.toFixed(1)}" y="${v0.toFixed(1)}" width="${(u1 - u0 + 0.6).toFixed(1)}" height="${(v1 - v0 + 0.6).toFixed(1)}" preserveAspectRatio="none"/>`;
      }
      gTiles.innerHTML = h;
    })();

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
      const top = -R * Math.sin(e) - Math.max(PILLAR, zMax + PILLAR * 0.5) * Math.cos(e) - R * 0.06, bottom = R * Math.sin(e) - zMin * Math.cos(e) + R * 0.04;
      const s = Math.min((W - (W < 640 ? 24 : 80)) / (2 * R), (H - 40) / (bottom - top));
      const oy = H / 2 - (top + bottom) / 2 * s;
      const P = (xy, z) => { const [a, b] = proj(xy, z); return [W / 2 + a * s, oy + b * s]; };
      const path = (arr, z, close) => arr.map((p, i) => (i ? 'L' : 'M') + P(p, z).map(v => v.toFixed(1)).join(',')).join('') + (close ? 'Z' : '');
      const circle = (r, z) => Array.from({ length: 73 }, (_, i) => [r * Math.cos(i * Math.PI / 36), r * Math.sin(i * Math.PI / 36)]);
      clip.setAttribute('d', path(circle(R), 0, true));
      const t = view.yaw * Math.PI / 180, se = Math.sin(e);
      gTiles.setAttribute('transform', `matrix(${s * Math.cos(t)} ${-s * se * Math.sin(t)} ${s * Math.sin(t)} ${s * se * Math.cos(t)} ${W / 2} ${oy})`);
      let out = '', over = '', labels = '';
      const lvlBoxes = [];

      // 1. 站台：每组一块楼板（站台外扩 25 米的矩形）。地下的画在地图下面，地面和高架的画在上面
      G.forEach(g => {
        let o = '';
        const col = colour(LM[g.line].colour);
        const xs = g.plats.flatMap(p => p.pts.map(q => q[0])), ys = g.plats.flatMap(p => p.pts.map(q => q[1]));
        const pad = 25, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        // 竖线：从地面到这一层
        if (g.z) o += `<path d="M${P([cx, cy], 0).map(v => v.toFixed(1)).join(',')}L${P([cx, cy], g.z).map(v => v.toFixed(1)).join(',')}" class="s3-drop" stroke="${col}"/>`;
        const rect = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        if (g.z) o += rect.map(q => `<path d="M${P(q, 0).map(v => v.toFixed(1)).join(',')}L${P(q, g.z).map(v => v.toFixed(1)).join(',')}" class="s3-edge" stroke="${col}"/>`).join('');
        o += `<path d="${path(rect, g.z, true)}" class="s3-slab" fill="${col}" stroke="${col}"/>`;
        g.plats.forEach(p => {
          o += p.area
            ? `<path d="${path(p.pts, g.z, true)}" class="s3-plat-a" fill="${col}"><title>${esc(LM[g.line].label)} 站台</title></path>`
            : `<path d="${path(p.pts, g.z)}" class="s3-plat" stroke="${col}" stroke-width="${Math.max(3, 9 * s).toFixed(1)}"><title>${esc(LM[g.line].label)} 站台</title></path>`;
        });
        const [lx, ly] = P([x1, y0], g.z), narrow = W < 640;
        const lt = `${lineName(LM[g.line].label)} · ${g.layer == null ? (narrow ? '没标层次' : 'OSM 没标层次（按地面画）') : (narrow ? 'layer ' : 'OSM layer ') + g.layer}${g.layer > 0 ? '（高架）' : ''}`;
        const tw = [...lt].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 15 : 8.5), 0);
        // 层次标签一律画在地图上面，地下的也看得清；和已经放好的标签重叠就往下挪一行
        //（广州南站 2、7 号线在同一层、站台几乎重合，两个标签原来叠在一起）
        const lxx = Math.max(6, Math.min(lx + 8, W - 6 - tw));
        let lyy = ly + 4;
        const over1 = y => lvlBoxes.some(q => lxx < q.x1 + 4 && q.x0 < lxx + tw + 4 && y - 15 < q.y1 && q.y0 < y + 4);
        for (let k = 0; k < 8 && over1(lyy); k++) lyy += 20;
        lvlBoxes.push({ x0: lxx, x1: lxx + tw, y0: lyy - 15, y1: lyy + 4 });
        labels += `<text x="${lxx.toFixed(1)}" y="${lyy.toFixed(1)}" class="s3-lvl" fill="${col}">${esc(lt)}</text>`;
        if (g.z < 0) out += o; else over += o;
      });
      // 简化示意：穿过车站的线路走向，画在地面上（裁到地面圆盘里）；每条线标一次
      if (M.tracks && M.tracks.length) {
        over += `<g clip-path="url(#s3clip)">${M.tracks.map(t => `<path d="${path(t.pts, 0)}" class="s3-track" stroke="${colour(LM[t.line].colour)}"/>`).join('')}</g>`;
        [...new Set(M.tracks.map(t => t.line))].forEach(k => {
          const col = colour(LM[k].colour), lt = `${lineName(LM[k].label)} · 线路走向`;
          const tw = [...lt].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 15 : 8.5), 0);
          const [x0, y0] = P([0, 0], 0);
          const lxx = Math.max(6, Math.min(x0 + 14, W - 6 - tw));
          let lyy = y0 + 24;
          const over1 = y => lvlBoxes.some(q => lxx < q.x1 + 4 && q.x0 < lxx + tw + 4 && y - 15 < q.y1 && q.y0 < y + 4);
          for (let k2 = 0; k2 < 8 && over1(lyy); k2++) lyy += 20;
          lvlBoxes.push({ x0: lxx, x1: lxx + tw, y0: lyy - 15, y1: lyy + 4 });
          labels += `<text x="${lxx.toFixed(1)}" y="${lyy.toFixed(1)}" class="s3-lvl" fill="${col}">${esc(lt)}</text>`;
        });
      }
      gUnder.innerHTML = out;
      out = over + labels;

      // 2. 地面：圆盘描边（地图瓦片在 .s3-tiles 里）
      out = `<path d="${path(circle(R), 0, true)}" class="s3-ground"/>` + out;
      // 北
      const [nx, ny] = P([0, R * 1.04], 0), [nx0, ny0] = P([0, R * 0.9], 0);
      out += `<path d="M${nx0.toFixed(1)},${ny0.toFixed(1)}L${nx.toFixed(1)},${ny.toFixed(1)}" class="s3-north"/><text x="${nx.toFixed(1)}" y="${(ny - 6).toFixed(1)}" class="s3-n">北</text>`;
      // 车站中心
      const [sx, sy] = P([0, 0], 0);
      out += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="3" class="s3-center"><title>OSM 车站点</title></circle>`;

      // 3. 出入口：立柱 + 编号。先排标签：有编号的优先；和已排好的标签重叠就把立柱加高一点再试，
      //    三次都放不下就只画一个点（标签省略，列表里都有），最后按离镜头远近从后往前画
      // 没写编号的出入口超过 6 个（纽约的口本来就不编号）就不逐个写「出入口」，画成小方块，图上注明
      const manyNo = M.entrances.filter(e => !e.ref && !e.lift).length > 6;
      const label = en => en.ref || (en.lift ? '电梯' : manyNo ? '' : '出入口');
      const tw = t => (t ? Math.max(30, [...t].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 14 : 8.5), 0) + 14) : 12);
      // 层次标签也算已占的位置，出入口标签不压在上面
      const placed = lvlBoxes.map(q => ({ ...q })), pins = M.entrances.map(en => ({ en, d: proj(en.xy, 0)[1], b: P(en.xy, 0), t: P(en.xy, PILLAR), lab: label(en) }));
      const hit = r => placed.some(q => r.x0 < q.x1 + 3 && q.x0 < r.x1 + 3 && r.y0 < q.y1 + 2 && q.y0 < r.y1 + 2);
      pins.slice().sort((a, b) => (!a.en.ref - !b.en.ref) || (b.d - a.d)).forEach(p => {
        const w = tw(p.lab);
        for (let k = 0; k < 4; k++) {
          const ty = p.t[1] - k * 22, r = { x0: p.t[0] - w / 2, x1: p.t[0] + w / 2, y0: ty - 21, y1: ty - 1 };
          if (!hit(r)) { placed.push(r); p.ty = ty; p.w = w; return; }
        }
        p.hidden = true;
      });
      let nHidden = 0;
      pins.sort((a, b) => a.d - b.d).forEach(p => {
        const { en } = p, [bx, by] = p.b, tx = p.t[0];
        const cls = ['s3-ent', en.ref ? '' : 'none', en.lift ? 'lift' : '', en.note ? 'off' : '', p.hidden ? 'hid' : ''].filter(Boolean).join(' ');
        const tip = `${en.ref ? en.ref + ' 口' : en.lift ? '垂直电梯' : '没写编号的出入口'}${en.ref && en.lift ? '（垂直电梯）' : ''} · ${en.where}${en.note ? ' · ' + en.note : ''}${en.wheelchair === 'yes' ? ' · 无障碍' : ''}`;
        if (p.hidden) {
          nHidden++;
          out += `<g class="${cls}"><title>${esc(tip)}</title><circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="3.5"/></g>`;
          return;
        }
        out += `<g class="${cls}"><title>${esc(tip)}</title>
          <path d="M${bx.toFixed(1)},${by.toFixed(1)}L${tx.toFixed(1)},${p.ty.toFixed(1)}"/><circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="3"/>
          ${p.lab ? `<rect x="${(tx - p.w / 2).toFixed(1)}" y="${(p.ty - 21).toFixed(1)}" width="${p.w.toFixed(1)}" height="20" rx="6"/><text x="${tx.toFixed(1)}" y="${(p.ty - 7).toFixed(1)}">${esc(p.lab)}</text>`
            : `<rect x="${(tx - 6).toFixed(1)}" y="${(p.ty - 13).toFixed(1)}" width="12" height="12" rx="3"/>`}</g>`;
      });
      const nw = W < 640;  // 窄屏用短说明，免得超出画布
      const notes = [manyNo && (nw ? '小方块 = 无编号的口' : '白色小方块是没写编号的出入口'), nHidden && (nw ? `${nHidden} 个口只画了点` : `${nHidden} 个出入口太挤，只画了点`)].filter(Boolean);
      if (notes.length) out += `<text x="${nw ? 12 : 24}" y="${H - 52}" class="s3-bartx s3-hidnote">${notes.join('；')}${nw ? '' : '；完整列表在出入口卡片里'}</text>`;
      // 比例尺（地面上的 100 米）
      const bar = 100 * s;
      out += `<path d="M24,${H - 22}h${bar.toFixed(1)}" class="s3-bar"/><text x="${(24 + bar / 2).toFixed(1)}" y="${H - 30}" class="s3-bartx">100 米（地面）</text>`;
      out += `<text x="${W - 10}" y="${H - 10}" class="s3-attr">地图 © OpenStreetMap 贡献者</text>`;
      gOver.innerHTML = out;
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
    if (M.simple) {
      return {
        list: '<p class="mute">OSM 里还没有这个站的出入口，出现后会自动补上。</p>',
        note: `<p><b>简化示意：</b>OpenStreetMap 里还没有这个站的出入口和站台，这里只画车站位置（白点）和穿过车站的线路走向（取自 OSM 线路数据）。线路画在地面上，不代表它实际在地上还是地下。有人在 OSM 补上出入口和站台后，重新运行 <code>tools/station3d.py</code> 就会换成完整的示意。</p>`
      };
    }
    const wc = { yes: '有', no: '没有', limited: '部分' };
    // 一行一个出入口：编号 · 方位距离 · 电梯 / 状态 / 无障碍 · OSM 链接
    const rows = M.entrances.map(e => `<li${e.note ? ' class="off"' : ''}><b>${e.ref ? esc(e.ref) : `<span class="mute">${e.lift ? '电梯' : '无编号'}</span>`}</b><span>${esc(e.where)}${e.lift && e.ref ? ' · 电梯' : ''}${e.note ? ` · <em class="s3-note-tag">${esc(e.note)}</em>` : ''}${e.wheelchair === 'yes' ? ' · 无障碍' : ''}</span><a class="osm" href="https://www.openstreetmap.org/node/${e.osm}" target="_blank" rel="noopener noreferrer" title="在 OpenStreetMap 查看">↗</a></li>`).join('');
    const nNo = M.entrances.filter(e => !e.ref && !e.lift).length;
    const lv = {};
    M.platforms.forEach(p => { lv[p.line] = p.layer; });
    const order = Object.entries(lv).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
    return {
      list: !M.entrances.length ? '<p class="mute">OSM 里这个站还没有收录出入口。</p>' : `<ul class="s3-elist">${rows}</ul>`,
      note: `<p>${M.match === 'near' ? '<b>按距离匹配：</b>OSM 里这个站的出入口、站台没有和车站关联，这里取 250 米内、离这个站最近的出入口和 200 米内的站台，可能有出入。' : ''}${M.entrances.length ? `OSM 里这个站收录了 <b>${M.entrances.length}</b> 个出入口${nNo ? `，其中 ${nNo} 个没写编号` : ''}；OSM 是志愿者绘制的，实际出入口可能更多。` : 'OSM 里这个站还没有收录出入口。'}
        ${order.length ? '站台从上到下：' : 'OSM 里这个站的站台还没有标出来。'}${order.map(([k, l]) => `<span class="s3-chip" style="--lc:${colour(LM[k].colour)}">${esc(lineName(LM[k].label))} ${l == null ? '（没标层次）' : `（layer ${l}${l > 0 ? '，高架' : ''}）`}</span>`).join(' ')}${order.length ? '。' : ''}
        上下顺序取自 OSM 的 layer 标注，只表示谁在上、谁在下，<b>不是实际深度</b>；站厅、换乘通道和出入口通道的形状没有公开数据，不画。</p>`
    };
  }

  return { render, table };
})();
