#!/usr/bin/env python3
"""从 OpenStreetMap 官方 API 拉取地铁线路的轨道走向与车站，写成 research/subway/geo/<key>.json。

用法：python3 tools/osm_fetch.py [key ...]      （不带参数 = 全部；已存在的文件会跳过，加 --force 重抓）
数据：© OpenStreetMap contributors，ODbL 1.0。请求间隔 ≥1 秒，遵守 OSM API 使用政策。
"""
import json, math, os, sys, time, urllib.request, urllib.error

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'research', 'subway', 'geo')
API = 'https://api.openstreetmap.org/api/0.6'
UA = {'User-Agent': 'dada-lab-subway-research/1.0 (https://lab.dada.you/research/subway/)'}
MAX_ROUTES = 12


def get(path):
    for k in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(API + path, headers=UA), timeout=120) as r:
                data = json.load(r)
            time.sleep(1.1)
            return data
        except urllib.error.HTTPError as e:
            if e.code in (429, 509, 502, 503, 504):
                time.sleep(10 * (k + 1)); continue
            raise
        except (urllib.error.URLError, TimeoutError):
            time.sleep(10 * (k + 1))
    raise RuntimeError('failed ' + path)


def dp(pts, eps):
    """Douglas–Peucker 简化（经纬度近似平面）。"""
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    dx, dy = b[1] - a[1], b[0] - a[0]
    L = math.hypot(dx, dy) or 1e-12
    imax, dmax = 0, 0
    for i in range(1, len(pts) - 1):
        p = pts[i]
        d = abs(dy * (p[1] - a[1]) - dx * (p[0] - a[0])) / L
        if d > dmax:
            imax, dmax = i, d
    if dmax <= eps:
        return [a, b]
    return dp(pts[:imax + 1], eps)[:-1] + dp(pts[imax:], eps)


def hav(a, b):
    R = 6371000
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp_, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp_ / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def is_station(t):
    return t.get('railway') in ('station', 'stop', 'halt') or t.get('public_transport') in ('station', 'stop_position')


def expand(rid, cut=None):
    """relation → 具体线路变体（route）的 id 列表，和最上层关系的标签。"""
    top = get(f'/relation/{rid}.json')['elements'][0]
    tags = top.get('tags', {})
    if tags.get('type') == 'route' and not cut:
        # Wikidata 有时指向单条线路变体：往上找 route_master，才能拿到全部支线
        for el in get(f'/relation/{rid}/relations.json')['elements']:
            if el.get('tags', {}).get('type') == 'route_master':
                top, tags = el, el['tags']
                break
    if tags.get('type') == 'route':
        route_ids = [top['id']]
    else:
        route_ids = [m['ref'] for m in top['members'] if m['type'] == 'relation']
    # 线网关系下面还有一层 route_master：展开到具体线路
    if route_ids and not cut:
        meta = get('/relations.json?relations=' + ','.join(map(str, route_ids[:40])))['elements']
        if any(el.get('tags', {}).get('type') == 'route_master' for el in meta):
            route_ids = [m['ref'] for el in meta if el.get('tags', {}).get('type') == 'route_master'
                         for m in el['members'] if m['type'] == 'relation']
    return route_ids, tags


def fetch_line(key, rid, label, city, country, opt=None):
    """opt（可选）：{"cut": [起站, 终站], "ref": 线路编号}——rid 是一条贯通运营的线路（如深圳 2、8 号线），
    只取其中 起站–终站 这一段作为本线。"""
    opt = opt or {}
    cut = opt.get('cut')
    # rid 也可以是列表：OSM 把一条线拆成了几个 route_master（如长沙 3 号线和 3 号线南延）
    route_ids, tags = [], None
    for r0 in (rid if isinstance(rid, list) else [rid]):
        ids, t0 = expand(r0, cut)
        route_ids += [x for x in ids if x not in route_ids]
        tags = tags or t0
    # 先批量读各线路变体的起终点，同一对起终点的反方向只抓一次
    if len(route_ids) > 1:
        meta = get('/relations.json?relations=' + ','.join(map(str, route_ids)))['elements']
        chosen, seen_pairs = [], set()
        for el in meta:
            t = el.get('tags', {})
            # 起终点相同但停站数不同的是快慢车（如广州 18 号线），两种都要
            n = sum(1 for m in el.get('members', []) if m.get('role', '').startswith('stop'))
            pr = (t.get('from') or t.get('name', '')[:40], t.get('to') or '', n)
            if (pr[1], pr[0], n) in seen_pairs or pr in seen_pairs:
                continue
            seen_pairs.add(pr); chosen.append(el['id'])
        route_ids = chosen or route_ids
    nodes, ways, routes = {}, {}, []
    colour = tags.get('colour')
    for r in route_ids:
        if len(routes) >= MAX_ROUTES:
            break
        try:
            full = get(f'/relation/{r}/full.json')['elements']
        except Exception as e:  # 某条线路变体失效时跳过
            print('  skip route', r, e); continue
        rel = None
        for el in full:
            if el['type'] == 'node':
                nodes[el['id']] = el
            elif el['type'] == 'way':
                ways.setdefault(el['id'], el)
            elif el['type'] == 'relation' and el['id'] == r:
                rel = el
        if not rel:
            continue
        rt = rel.get('tags', {})
        colour = colour or rt.get('colour')
        track, stops, plats = [], [], []
        for m in rel['members']:
            role = m.get('role', '')
            if m['type'] == 'way' and role in ('', 'route', 'forward', 'backward'):
                track.append(m['ref'])
            elif m['type'] == 'node' and role.startswith('stop'):
                stops.append(m['ref'])
            elif m['type'] == 'node' and role == '' and is_station(nodes.get(m['ref'], {}).get('tags', {})):
                stops.append(m['ref'])  # 有的线路把车站节点放进来却没写 role（如北京 18 号线）
            elif role.startswith('platform'):
                plats.append((m['type'], m['ref']))
        routes.append({'id': r, 'name': rt.get('name', ''), 'track': track, 'stops': stops, 'plats': plats})

    def node_ll(nid):
        n = nodes.get(nid)
        return (n['lat'], n['lon']) if n and 'lat' in n else None

    def way_ll(wid):
        w = ways.get(wid)
        if not w:
            return []
        return [ll for ll in (node_ll(n) for n in w.get('nodes', [])) if ll]

    def name_of(tags):
        # 中国的线路个别用了繁体站名（如武汉 3、16 号线），有简体名时用简体
        if country == 'cn' and tags.get('name:zh-Hans'):
            return tags['name:zh-Hans']
        return tags.get('name') or tags.get('name:zh') or tags.get('name:ja') or tags.get('name:en')

    # 车站：优先 stop_position 的名字，没有就用最近的站台名
    plat_pts = []
    for rt in routes:
        for t, ref in rt['plats']:
            if t == 'node' and ref in nodes:
                nm = name_of(nodes[ref].get('tags', {}))
                if nm: plat_pts.append((nm, node_ll(ref)))
            elif t == 'way' and ref in ways:
                pts = way_ll(ref)
                nm = name_of(ways[ref].get('tags', {}))
                if nm and pts:
                    plat_pts.append((nm, (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))))

    def stop_name(nid):
        n = nodes.get(nid, {})
        nm = name_of(n.get('tags', {}))
        if nm:
            return nm
        ll = node_ll(nid)
        if not ll or not plat_pts:
            return None
        best = min(plat_pts, key=lambda p: hav(ll, p[1]))
        return best[0] if hav(ll, best[1]) < 250 else None

    def plat_points(rt):
        out = []
        for t, ref in rt['plats']:
            if t == 'node' and ref in nodes:
                out.append((name_of(nodes[ref].get('tags', {})), node_ll(ref)))
            elif t == 'way' and ref in ways:
                pts = way_ll(ref)
                if pts:
                    out.append((name_of(ways[ref].get('tags', {})),
                                (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))))
        return [(n, ll) for n, ll in out if n and ll]

    stations, seq = {}, []
    for rt in routes:
        names = []
        pts = [(stop_name(nid), node_ll(nid)) for nid in rt['stops']]
        pts = [(n, ll) for n, ll in pts if n and ll]
        if not pts:  # 有的线路只登记了站台，没有停车点
            pts = plat_points(rt)
        for nm, ll in pts:
            # 同一条线上可能有两个同名的站（如纽约 R 线皇后区和布鲁克林各有一个 36th Street）：
            # 相距超过 1 km 就拆成两个站，第二个起加「（2）」
            same = [s for s in stations.values() if s['base'] == nm]
            s = next((s for s in same if hav(s['pts'][0], ll) < 1000), None)
            if s is None:
                sname = nm if not same else f'{nm}（{len(same) + 1}）'
                s = stations.setdefault(sname, {'n': sname, 'base': nm, 'pts': []})
            s['pts'].append(ll)
            if not names or names[-1] != s['n']:
                names.append(s['n'])
        if names:
            seq.append(names)
    if cut:
        cs = []
        for names in seq:
            if cut[0] in names and cut[1] in names:
                i, j = sorted((names.index(cut[0]), names.index(cut[1])))
                cs.append(names[i:j + 1])
        if not cs:
            raise RuntimeError(f'{key}: 找不到区段 {cut}')
        seq = cs
        keep = {n for names in seq for n in names}
        stations = {n: s for n, s in stations.items() if n in keep}
        stop_pts = [(s['n'], p) for s in stations.values() for p in s['pts']]
        all_pts = [(n, ll) for rt in routes for n, ll in ((stop_name(x), node_ll(x)) for x in rt['stops']) if n and ll]
    st_out = []
    for s in stations.values():
        lat = sum(p[0] for p in s['pts']) / len(s['pts'])
        lon = sum(p[1] for p in s['pts']) / len(s['pts'])
        st_out.append({'n': s['n'], 'll': [round(lat, 6), round(lon, 6)]})

    lines_out, used = [], set()
    for rt in routes:
        for wid in rt['track']:
            if wid in used:
                continue
            used.add(wid)
            pts = way_ll(wid)
            if cut:  # 只留最近车站在本段内的轨道点
                runs, run = [], []
                for q in pts:
                    if min(all_pts, key=lambda x: hav(q, x[1]))[0] in keep or min(hav(q, x[1]) for x in stop_pts) < 300:
                        run.append(q)
                    else:
                        runs.append(run); run = []
                runs.append(run)
            else:
                runs = [pts]
            for pts in runs:
                if len(pts) >= 2:
                    lines_out.append([[round(a, 5), round(b, 5)] for a, b in dp(pts, 0.00003)])

    data = {
        'key': key, 'label': label, 'city': city, 'country': country, 'osm': rid,
        'name': label if cut else tags.get('name', label), 'ref': opt.get('ref', tags.get('ref', '')), 'colour': colour or '#9aa0a6',
        'lines': lines_out, 'stations': sorted(st_out, key=lambda s: s['n']), 'seq': seq,
        'source': '© OpenStreetMap contributors (ODbL)', 'fetched': time.strftime('%Y-%m-%d'),
    }
    return data


def main():
    force = '--force' in sys.argv
    keys = [a for a in sys.argv[1:] if not a.startswith('--')]
    table = json.load(open(os.path.join(ROOT, 'tools', 'lines.json'), encoding='utf-8'))
    table = {k: v for k, v in table.items() if not k.startswith('_')}
    os.makedirs(OUT, exist_ok=True)
    for key, (rid, label, city, country, *opt) in table.items():
        if keys and key not in keys:
            continue
        path = os.path.join(OUT, key + '.json')
        if os.path.exists(path) and not force:
            continue
        try:
            d = fetch_line(key, rid, label, city, country, *opt)
        except Exception as e:
            print('FAIL', key, e, flush=True); continue
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
        print(f'{key}: {len(d["lines"])} ways, {len(d["stations"])} stations, {len(d["seq"])} routes, '
              f'{os.path.getsize(path)//1024} KB', flush=True)


if __name__ == '__main__':
    main()
