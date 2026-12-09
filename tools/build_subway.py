#!/usr/bin/env python3
"""校验案例里的站名能在 OSM 数据中找到，并按已采集线路计算各国最短 / 最长站间距（S1 / S2 的数据案例）。

输出：research/subway/data/computed.json、spacing.json、meta.json
用法：python3 tools/build_subway.py
"""
import heapq, json, math, os, glob, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUB = os.path.join(ROOT, 'research', 'subway')
# 收录口径是严格意义的地铁：JR、私铁、新交通、独立运营的磁浮、机场捷运、DLR 不进 lines.json，这里不再单独排除
# OSM 线路缺了中间停车点造成的假「长区间」，人工排除
EXCLUDE_PAIRS = {('New Carrollton', 'Stadium–Armory'), ('Downtown Largo', 'Benning Road'),
                 ('Oxford Circus', 'Marble Arch')}  # Central line 有一个 OSM 变体漏了 Bond Street
# 看起来像跳站、其实是真实区间：Northern line 两条支线在 Euston—Camden Town 各走各的隧道，
# Bank 支线中间本来就没有站（OSM 线路数据里两条支线的轨道合在一起，脚本分不出来）
NOT_SKIP = {('Euston', 'Camden Town')}
CITY = {'cn': '中国', 'jp': '日本', 'us': '美国', 'uk': '英国'}


def hav(a, b):
    R = 6371000
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def norm(s):
    s = re.sub(r'\s+', '', str(s or ''))
    s = re.sub('[‐-―−–—]', '-', s).replace('’', "'").rstrip('.').lower()
    s = re.sub(r'station$', '', s)
    s = re.sub(r'（\d+）$', '', s)  # 同线同名站拆分时加的编号
    return s[:-1] if s.endswith('站') else s


def main():
    geos = {}
    for p in glob.glob(os.path.join(SUB, 'geo', '*.json')):
        g = json.load(open(p, encoding='utf-8'))
        geos[g['key']] = g
    forms = json.load(open(os.path.join(SUB, 'data', 'forms.json'), encoding='utf-8'))

    # 0a) 站名清洗：去掉「Platform 2」之类的站台后缀，同名合并
    for k, g in geos.items():
        clean = lambda n: re.sub(r'\s+(Platforms?|Plat\.?)\s*[\d&\s,-]*$', '', n).strip()
        if not any(clean(s['n']) != s['n'] for s in g['stations']):
            continue
        merged = {}
        for st in g['stations']:
            merged.setdefault(clean(st['n']), []).append(st['ll'])
        g['stations'] = sorted(({'n': n, 'll': [round(sum(p[0] for p in v) / len(v), 6), round(sum(p[1] for p in v) / len(v), 6)]}
                                for n, v in merged.items()), key=lambda s: s['n'])
        g['seq'] = [[clean(n) for n in seq] for seq in g['seq']]
        g['seq'] = [[n for i, n in enumerate(seq) if i == 0 or seq[i - 1] != n] for seq in g['seq']]
        json.dump(g, open(os.path.join(SUB, 'geo', k + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(f'{k}: 站名清洗后 {len(g["stations"])} 个')

    # 0b) OSM 里没登记车站的线路：借用同城其他线路在轨道 200 m 内的车站
    for k, g in geos.items():
        if g['stations']:
            continue
        track = [p for l in g['lines'] for p in l[::2]]
        got = {s['n']: s for s in g['stations']}
        for k2, g2 in geos.items():
            if k2 == k or g2['city'] != g['city']:
                continue
            for st in g2['stations']:
                if st['n'] in got:
                    continue
                if min(hav(st['ll'], p) for p in track) < 200:
                    got[st['n']] = {'n': st['n'], 'll': st['ll']}
        g['stations'] = sorted(got.values(), key=lambda s: s['n'])
        g['stationsNote'] = '车站位置借自相邻线路（OSM 未登记本线车站）'
        json.dump(g, open(os.path.join(SUB, 'geo', k + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(f'{k}: 借用车站 {len(g["stations"])} 个')

    # 1) 校验
    problems = 0
    for f in forms['forms']:
        for c in f.get('cases', []):
            if c.get('none'):
                continue
            names = {norm(s['n']) for k in c['lines'] if k in geos for s in geos[k]['stations']}
            missing_lines = [k for k in c['lines'] if k not in geos or not geos[k]['lines']]
            missing = [s for s in set(c.get('focus', []) + c.get('mark', [])) if norm(s) not in names]
            if missing_lines or missing:
                problems += 1
                print(f"[{f['id']}] {c['title']}: 缺线路 {missing_lines} 缺站 {missing}")

    # 2) 站间距：按「物理站」去重后的相邻停站区间
    phys = physical_intervals(geos)
    out = {'S1': [], 'S2': []}
    curated = {f['id']: {frozenset(norm(x) for x in c.get('focus', [])) for c in f.get('cases', [])} for f in forms['forms']}
    for cc in CITY:
        arr = sorted((e for city in phys.values() for e in city['edges'] if e['country'] == cc and e['d'] > 150 and not e['express']),
                     key=lambda e: e['d'])
        for fid, seq in (('S1', arr), ('S2', arr[::-1])):
            # OSM 缺停车点只会让区间变「长」，所以最长区间只取第一名，且需人工确认过
            picked = [e for e in seq if frozenset((norm(e['a']), norm(e['b']))) not in curated[fid]][:2 if fid == 'S1' else 1]
            out[fid] += [case(e, '短' if fid == 'S1' else '长') for e in picked]
    json.dump(out, open(os.path.join(SUB, 'data', 'computed.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    json.dump(spacing(geos, phys), open(os.path.join(SUB, 'data', 'spacing.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, separators=(',', ':'))

    meta = {'lines': len(geos), 'stations': sum(c['nodes'] for c in phys.values()),
            'fetched': max((g.get('fetched', '') for g in geos.values()), default='')}
    json.dump(meta, open(os.path.join(SUB, 'data', 'meta.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('computed:', {k: len(v) for k, v in out.items()}, 'meta:', meta, '待修案例:', problems)


def physical_intervals(geos):
    """按城市把各线路的车站聚成物理站，再收集相邻停站区间，并标出快车跨站区间。

    物理站：距离 ≤150 m，或同名且 ≤400 m，视为同一个站（换乘站各线站台坐标不同）。
    区间：所有线路变体里的相邻停站；多条线共用轨道时同一对物理站只算一次，取最短。
    跳站区间：同时满足两条才算——
      1. 不走这条区间本身，从一端沿其他区间、经过中间站能走到另一端，且总长不超过直线距离的 1.15 倍；
      2. 这些中间站里至少有一个就在本线轨道旁 100 m 以内，也就是列车贴着站台通过不停。
    例：纽约 2 号线 96 St → 72 St（快车道贴着 1 号线的 86 St、79 St 站台）、大都会线 Finchley Road → Wembley Park、
    半蔵門線 表参道 → 青山一丁目（贴着銀座線外苑前站通过）。
    只满足第 1 条的是平行线路各走各的街道（如上海 12 号线和 13 号线），照常算；
    只从地下穿过别的车站、没有平行线路的区间（如 Victoria line 从 Manor House 下方穿过）也照常算。
    """
    by_city = {}
    for k, g in geos.items():
        by_city.setdefault(g['city'], []).append(k)
    res = {}
    for city, keys in by_city.items():
        nodes, idx = [], {}  # 物理站：{'ll': 坐标, 'names': 规范化站名, 'lines': 经过的线路}
        for k in keys:
            for st in geos[k]['stations']:
                nm = norm(st['n'])
                hit = next((n for n in nodes if hav(n['ll'], st['ll']) <= 150 or (nm in n['names'] and hav(n['ll'], st['ll']) <= 400)), None)
                if hit is None:
                    hit = {'ll': st['ll'], 'names': set(), 'lines': set()}
                    nodes.append(hit)
                hit['names'].add(nm)
                hit['lines'].add(k)
                idx[(k, st['n'])] = nodes.index(hit)
        edges = {}
        for k in keys:
            g = geos[k]
            ll = {s['n']: s['ll'] for s in g['stations']}
            for seq in g['seq']:
                for a, b in zip(seq, seq[1:]):
                    if a not in ll or b not in ll or a == b or (a, b) in EXCLUDE_PAIRS or (b, a) in EXCLUDE_PAIRS:
                        continue
                    i, j = idx[(k, a)], idx[(k, b)]
                    if i == j:
                        continue
                    d = hav(ll[a], ll[b])
                    key = (min(i, j), max(i, j))
                    if key not in edges or d < edges[key]['d']:
                        edges[key] = {'i': i, 'j': j, 'd': d, 'a': a, 'b': b, 'line': k, 'label': g['label'],
                                      'city': city, 'country': g['country']}
        adj = {}
        for (i, j), e in edges.items():
            adj.setdefault(i, []).append((j, e['d']))
            adj.setdefault(j, []).append((i, e['d']))
        tracks = {k: [(l[i], l[i + 1]) for l in geos[k]['lines'] for i in range(len(l) - 1)] for k in keys}
        for e in edges.values():
            path = detour(adj, e['i'], e['j'], e['d'] * 1.15)
            e['express'] = (bool(path) and (e['a'], e['b']) not in NOT_SKIP and (e['b'], e['a']) not in NOT_SKIP and
                            any(min((seg_dist(nodes[n]['ll'], a, b) for a, b in tracks[e['line']]), default=1e9) < 100
                                for n in path[1:-1]))
        res[city] = {'nodes': len(nodes), 'edges': list(edges.values())}
    return res


def detour(adj, s, t, limit):
    """不走 s–t 这条边，在 limit 米内从 s 走到 t 的最短路径（节点列表），走不通返回 None。"""
    best, prev, heap = {s: 0}, {}, [(0, s)]
    while heap:
        dist, u = heapq.heappop(heap)
        if u == t:
            path = [t]
            while path[-1] != s:
                path.append(prev[path[-1]])
            return path[::-1]
        if dist > best.get(u, math.inf):
            continue
        for v, w in adj.get(u, []):
            if {u, v} == {s, t}:
                continue
            nd = dist + w
            if nd <= limit and nd < best.get(v, math.inf):
                best[v] = nd
                prev[v] = u
                heapq.heappush(heap, (nd, v))
    return None


def seg_dist(p, a, b):
    """点 p 到线段 ab 的距离（米，局部平面近似）。"""
    k, c = 111320, math.cos(math.radians(p[0]))
    ax, ay = (a[1] - p[1]) * k * c, (a[0] - p[0]) * k
    bx, by = (b[1] - p[1]) * k * c, (b[0] - p[0]) * k
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, (-ax * dx - ay * dy) / L))
    return math.hypot(ax + t * dx, ay + t * dy)


# 站间距全景页收录的完整线网（这些城市的地铁线路已全部采集）
FULL_CITIES = [('北京', '北京'), ('上海', '上海'), ('東京', '东京'), ('New York', '纽约'), ('London', '伦敦')]


def spacing(geos, phys):
    """站间距全景页的数据：每座城市的区间分布 + 每条线的站点「条形码」。"""
    cities = []
    for city, zh in FULL_CITIES:
        keys = sorted(k for k, g in geos.items() if g['city'] == city)
        lines = []
        for k in keys:
            g = geos[k]
            ll = {s['n']: s['ll'] for s in g['stations']}
            seq = max(([n for n in sq if n in ll] for sq in g['seq']), key=len, default=[])
            if len(seq) < 2:
                continue
            pos, acc = [], 0.0
            for i, n in enumerate(seq):
                if i:
                    acc += hav(ll[seq[i - 1]], ll[n])
                pos.append([n, round(acc)])
            lines.append({'k': k, 'label': g['label'], 'ref': g.get('ref', ''), 'colour': g.get('colour', '#9aa0a6'),
                          'n': len(g['stations']), 'st': pos})
        es = [e for e in phys[city]['edges'] if not e['express'] and e['d'] > 100]
        ds = sorted(e['d'] for e in es)
        q = lambda p: round(ds[min(len(ds) - 1, int(p * (len(ds) - 1) + .5))])
        ext = lambda arr: [{'a': e['a'], 'b': e['b'], 'line': e['label'], 'd': round(e['d'])} for e in arr]
        byd = sorted(es, key=lambda e: e['d'])
        cities.append({
            'city': city, 'name': zh, 'country': geos[keys[0]]['country'], 'stations': phys[city]['nodes'],
            'd': [round(x) for x in ds], 'median': q(.5), 'p10': q(.1), 'p90': q(.9),
            'shortest': ext(byd[:3]), 'longest': ext(byd[::-1][:3]),
            'express': sum(1 for e in phys[city]['edges'] if e['express']), 'lines': lines,
        })
    return {'cities': cities, 'fetched': max((g.get('fetched', '') for g in geos.values()), default='')}


def case(p, kind):
    d = p['d']
    dist = f'{d / 1000:.1f} 公里' if d >= 1000 else f'{round(d / 10) * 10:.0f} 米'
    word = '最短' if kind == '短' else '最长'
    return {
        'country': p['country'], 'city': p['city'], 'title': f"{p['a']} ⇄ {p['b']}", 'lines': [p['line']],
        'focus': [p['a'], p['b']], 'mark': [p['a'], p['b']],
        'text': f"{p['label']}。两站直线距离约 {dist}，是本专题已采集的{CITY[p['country']]}线路里{word}的区间之一（按车站坐标直线计算，实际轨道距离略长）。",
    }


if __name__ == '__main__':
    main()
