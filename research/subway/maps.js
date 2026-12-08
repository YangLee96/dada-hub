// ===== 案例地图：OSM 线路几何 + Leaflet；可切换到 Google 地图 =====
window.SUBWAY_MAP = (function () {
  const cache = {};
  const geo = key => cache[key] || (cache[key] = fetch(`geo/${key}.json`).then(r => r.ok ? r.json() : null).catch(() => null));

  // 太暗的线路色（如北线的黑色）在深色底图上看不见：提亮
  function visible(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#c7c7cc';
    const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return L < 0.22 ? '#d1d1d6' : '#' + m[1];
  }
  const norm = s => String(s || '').replace(/\s+/g, '').replace(/[‐-―−–—]/g, '-').replace(/[’']/g, "'").replace(/\.$/, '').toLowerCase();
  const sameName = (a, b) => { const x = norm(a), y = norm(b); return x === y || x.replace(/站$/, '') === y.replace(/站$/, ''); };

  function centerOf(pts) {
    const la = pts.reduce((s, p) => s + p[0], 0) / pts.length, lo = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    return [la, lo];
  }

  // 返回 { lines:[...geo], focusPts:[[lat,lon]], center, zoom }
  async function load(c) {
    const lines = (await Promise.all((c.lines || []).map(geo))).filter(Boolean);
    const want = c.focus || [];
    const hits = [];
    lines.forEach(g => g.stations.forEach(s => { if (want.some(w => sameName(w, s.n))) hits.push(s); }));
    return { lines, hits };
  }

  function googleUrl(ll, z, embed) {
    if (embed) return `https://maps.google.com/maps?q=${ll[0].toFixed(5)},${ll[1].toFixed(5)}&z=${z}&hl=zh-CN&output=embed`;
    return `https://www.google.com/maps/@${ll[0].toFixed(5)},${ll[1].toFixed(5)},${z}z/data=!5m1!1e2`;
  }

  async function mount(box, c, onInfo) {
    const view = box.querySelector('.mapview');
    const { lines, hits } = await load(c);
    box.querySelector('.maploading')?.remove();
    if (!lines.length) { view.innerHTML = '<div class="maploading">线路数据缺失</div>'; return; }

    const map = L.map(view, { zoomControl: false, scrollWheelZoom: false, attributionControl: true });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    // OpenStreetMap 官方瓦片，用 CSS 滤镜转成深色（见 subway.css .tiles-dark）
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, className: 'tiles-dark',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    }).addTo(map);

    const all = [];
    lines.forEach(g => {
      const col = visible(g.colour);
      g.lines.forEach(pts => {
        L.polyline(pts, { color: col, weight: 9, opacity: 0.18, interactive: false }).addTo(map);
        L.polyline(pts, { color: col, weight: 3.6, opacity: 0.95, interactive: false }).addTo(map);
        pts.forEach(p => all.push(p));
      });
    });
    const marked = c.mark || [];
    const labelled = new Set();
    lines.forEach(g => g.stations.forEach(s => {
      const isFocus = (c.focus || []).some(w => sameName(w, s.n));
      const isMark = marked.some(w => sameName(w, s.n));
      const m = L.circleMarker(s.ll, {
        radius: isMark ? 7 : isFocus ? 5.5 : 3.6, color: isMark ? '#fff' : '#e5e5ea', weight: isMark ? 3 : 2,
        fillColor: isMark ? visible(g.colour) : '#000', fillOpacity: 1
      }).addTo(map);
      // 同名站（多条线经过）只标一次；但相距 > 120 m 的同名站（如两个「浅草」）分别标注
      const near = [...labelled].some(l => l.n === norm(s.n) && map.distance(l.ll, s.ll) < 120);
      const perm = (isFocus || isMark) && !near;
      if (perm) labelled.add({ n: norm(s.n), ll: s.ll });
      // 常驻标签上下交替，减少相邻站名重叠
      const up = !perm || labelled.size % 2 === 1;
      m.bindTooltip(s.n, { permanent: perm, direction: up ? 'top' : 'bottom', offset: [0, up ? -8 : 8], className: 'st-label' + (isMark ? ' k' : '') });
    }));

    let center, zoom;
    if (hits.length >= 2) {
      const b = L.latLngBounds(hits.map(h => h.ll));
      map.fitBounds(b.pad(hits.length > 2 ? 0.35 : 0.6), { maxZoom: 15 });
    } else if (hits.length === 1) {
      map.setView(hits[0].ll, 15);
    } else {
      map.fitBounds(L.latLngBounds(all).pad(0.05));
    }
    center = map.getCenter(); zoom = map.getZoom();
    const ll = [center.lat, center.lng];

    // 点一下地图才启用滚轮缩放，避免滚动页面时被地图「吸住」
    map.on('click', () => map.scrollWheelZoom.enable());
    map.on('mouseout', () => map.scrollWheelZoom.disable());

    // Google 地图切换（懒加载 iframe）
    const tabs = box.querySelectorAll('.maptabs button');
    const gm = box.querySelector('.mapview.gm');
    tabs.forEach(b => b.addEventListener('click', () => {
      tabs.forEach(x => x.classList.toggle('on', x === b));
      const useG = b.dataset.v === 'google';
      view.style.display = useG ? 'none' : '';
      gm.style.display = useG ? '' : 'none';
      box.querySelector('.maphint').style.display = useG ? 'none' : '';
      if (useG && !gm.firstChild) {
        gm.innerHTML = `<iframe title="Google 地图" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${googleUrl(ll, Math.min(zoom, 16), true)}"></iframe>`;
      }
      if (!useG) map.invalidateSize();
    }));
    onInfo && onInfo({ google: googleUrl(ll, Math.min(zoom, 16), false), osm: `https://www.openstreetmap.org/#map=${zoom}/${ll[0].toFixed(5)}/${ll[1].toFixed(5)}&layers=T`, lines, hits });
  }

  // 进入视口才加载地图
  function lazy(box, c, onInfo) {
    if (!('IntersectionObserver' in window)) return mount(box, c, onInfo);
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { io.disconnect(); mount(box, c, onInfo); }
    }), { rootMargin: '300px 0px' });
    io.observe(box);
  }

  return { lazy, geo, visible, sameName };
})();
