#!/usr/bin/env python3
"""从 OSM 省级 PBF 里取一座城市的公交线路，输出 Overpass 格式的 JSON，交给 build.py。

为什么不直接用 Overpass：overpass-api.de 从云端连不上，镜像也常挂；省级 PBF 是现成的离线快照。
这是本仓库里少数要装第三方库的脚本（和 tools/figures/make_gif.py 一样）：pip install osmium

  curl -O https://download.openstreetmap.fr/extracts/asia/china/guangdong-latest.osm.pbf
  python3 tools/bus/pbf_extract.py guangdong-latest.osm.pbf 深圳市 /tmp/sz-bus-osm.json

收录：type=route 且 route=bus / trolleybus 的线路关系，取样的站点有一半以上落在该市行政边界里；
附带 route_master、成员 way 的节点和所有用到的节点坐标，以及行政边界本身。
"""
import json
import sys

import osmium


def main(pbf, city, out):
    class Rel(osmium.SimpleHandler):
        def __init__(s):
            super().__init__(); s.routes = {}; s.masters = {}; s.bound = None

        def relation(s, r):
            t = dict(r.tags)
            mem = [(m.type, m.ref, m.role) for m in r.members]
            if t.get('type') == 'route' and t.get('route') in ('bus', 'trolleybus'):
                s.routes[r.id] = (t, mem)
            elif t.get('type') == 'route_master' and t.get('route_master') in ('bus', 'trolleybus'):
                s.masters[r.id] = (t, mem)
            elif t.get('boundary') == 'administrative' and t.get('name') == city:
                s.bound = (r.id, t, mem)

    rel = Rel(); rel.apply_file(pbf)
    if not rel.bound:
        sys.exit(f'PBF 里没有名为 {city} 的行政边界')
    need_w = {ref for _, mem in rel.routes.values() for t, ref, _ in mem if t == 'w'}
    need_w |= {ref for t, ref, _ in rel.bound[2] if t == 'w'}
    need_n = {ref for _, mem in rel.routes.values() for t, ref, _ in mem if t == 'n'}

    class Way(osmium.SimpleHandler):
        def __init__(s):
            super().__init__(); s.w = {}

        def way(s, w):
            if w.id in need_w:
                s.w[w.id] = [n.ref for n in w.nodes]

    way = Way(); way.apply_file(pbf)
    for ns in way.w.values():
        need_n.update(ns)
    KEEP = ('name', 'name:en', 'highway', 'public_transport', 'bus', 'ref')

    class Node(osmium.SimpleHandler):
        def __init__(s):
            super().__init__(); s.n = {}

        def node(s, n):
            if n.id in need_n:
                t = {k: v for k, v in n.tags if k in KEEP}
                s.n[n.id] = (n.location.lat, n.location.lon, t)

    node = Node(); node.apply_file(pbf)
    N, W = node.n, way.w

    # 行政边界：外环拼起来做点在多边形判断
    segs = [W[ref][:] for t, ref, role in rel.bound[2] if t == 'w' and role in ('outer', '') and ref in W]
    rings = []
    while segs:
        ring = segs.pop()
        while ring[0] != ring[-1]:
            for i, s in enumerate(segs):
                if s[0] == ring[-1]:
                    ring += s[1:]; segs.pop(i); break
                if s[-1] == ring[-1]:
                    ring += s[::-1][1:]; segs.pop(i); break
            else:
                break
        rings.append([(N[x][1], N[x][0]) for x in ring if x in N])

    def inside(lon, lat):
        c = False
        for R in rings:
            j = len(R) - 1
            for i in range(len(R)):
                xi, yi = R[i]; xj, yj = R[j]
                if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
                    c = not c
                j = i
        return c

    keep = {}
    for rid, (t, mem) in rel.routes.items():
        pts = [N[ref][:2] for ty, ref, _ in mem if ty == 'n' and ref in N]
        if not pts:
            pts = [N[x][:2] for ty, ref, _ in mem if ty == 'w' and ref in W for x in W[ref][::10] if x in N]
        if not pts:
            continue
        smp = pts[::max(1, len(pts) // 20)]
        if sum(inside(lo, la) for la, lo in smp) / len(smp) >= 0.5:
            keep[rid] = (t, mem)

    TY = {'n': 'node', 'w': 'way', 'r': 'relation'}
    els, used_w, used_n = [], set(), set()
    for rid, (t, mem) in keep.items():
        els.append({'type': 'relation', 'id': rid, 'tags': t, 'members': [{'type': TY[ty], 'ref': ref, 'role': role} for ty, ref, role in mem]})
        for ty, ref, _ in mem:
            if ty == 'w' and ref in W:
                used_w.add(ref); used_n.update(W[ref])
            elif ty == 'n':
                used_n.add(ref)
    for mid, (t, mem) in rel.masters.items():
        if any(ty == 'r' and ref in keep for ty, ref, _ in mem):
            els.append({'type': 'relation', 'id': mid, 'tags': t, 'members': [{'type': TY[ty], 'ref': ref, 'role': role} for ty, ref, role in mem]})
    els += [{'type': 'way', 'id': w, 'nodes': W[w]} for w in sorted(used_w)]
    els += [{'type': 'node', 'id': n, 'lat': round(N[n][0], 7), 'lon': round(N[n][1], 7), **({'tags': N[n][2]} if N[n][2] else {})} for n in sorted(used_n) if n in N]
    json.dump({'source': 'OSM PBF extract', 'city': city, 'boundary': [[[round(x, 5), round(y, 5)] for x, y in R] for R in rings],
               'elements': els}, open(out, 'w'), ensure_ascii=False)
    print(f'{city}: {len(keep)} 条线路关系，{len(used_w)} 条 way，{len(used_n)} 个节点 → {out}')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
