#!/usr/bin/env python3
"""公交专题：把 Overpass 格式的公交线路 JSON（pbf_extract.py 的输出）整理成网页数据，并和同城地铁对比。

  python3 tools/bus/build.py /tmp/sz-bus-osm.json --city sz --snapshot 2026-12-09

输出 research/bus/data/<city>.json。只用标准库。

口径（和地铁专题的站间距一致）：
- 站间距 = 相邻两站坐标的直线距离；同一对站（不分方向）只算一次。
- 线路长度 = 沿途各站直线距离累加，地铁也这样算，两边可比；实际行驶距离更长。
- 绕行系数 = 线路长度 ÷ 起终点直线距离，只算起终点相距 2 km 以上的线路（环线不算）。
- 和地铁并行 = 线路走向上每 100 米取一个点，离地铁线 300 米以内的点占多少。
- 地铁站旁的公交 = 地铁站 300 米以内有站的公交线路数（按线路编号去重）。
"""
import argparse
import glob
import json
import math
import os
import re
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OFFICIAL = {  # 官方线路总数：只写公开出处里查得到的数
    'sz': {'lines': 897, 'asof': '2025 年末', 'label': '深圳市 2025 年国民经济和社会发展统计公报',
           'url': 'https://www.sz.gov.cn/zfgb/2026/gb1416/content/post_12848555.html'},
    'bj': {'lines': 1252, 'asof': '2025 年末', 'label': '北京市 2025 年国民经济和社会发展统计公报',
           'url': 'https://www.beijing.gov.cn/zhengce/zhengcefagui/202603/t20260325_4565678.html'},
}
CITY = {'sz': '深圳', 'bj': '北京'}


def hav(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371008.8 * math.asin(min(1, math.sqrt(h)))


def simplify(pts, tol=10.0):
    """Douglas–Peucker，tol 单位米（局部等距投影）"""
    if len(pts) < 3:
        return pts
    la0 = math.radians(pts[0][0]); kx = 111320 * math.cos(la0); ky = 110540
    P = [(p[1] * kx, p[0] * ky) for p in pts]
    keep = [False] * len(P); keep[0] = keep[-1] = True
    st = [(0, len(P) - 1)]
    while st:
        i, j = st.pop()
        (x1, y1), (x2, y2) = P[i], P[j]
        dx, dy = x2 - x1, y2 - y1; L = dx * dx + dy * dy
        best, bi = 0, -1
        for k in range(i + 1, j):
            x, y = P[k]
            if L == 0:
                d = math.hypot(x - x1, y - y1)
            else:
                t = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / L))
                d = math.hypot(x - x1 - t * dx, y - y1 - t * dy)
            if d > best:
                best, bi = d, k
        if best > tol:
            keep[bi] = True; st += [(i, bi), (bi, j)]
    return [p for p, k in zip(pts, keep) if k]


def chain(ways):
    """把有序的 way 节点列表接成若干段折线（接不上就断开）"""
    segs = []
    for w in ways:
        if not w:
            continue
        if segs:
            cur = segs[-1]
            if cur[-1] == w[0]:
                cur += w[1:]; continue
            if cur[-1] == w[-1]:
                cur += w[::-1][1:]; continue
            if len(segs[-1]) == len(w) and False:
                pass
            # 第一条 way 方向可能是反的
            if len(segs) == 1 and len(cur) and (cur[0] == w[0] or cur[0] == w[-1]):
                cur.reverse()
                cur += (w[1:] if cur[-1] == w[0] else w[::-1][1:]); continue
        segs.append(w[:])
    return segs


def pct(a, q):
    if not a:
        return None
    a = sorted(a); k = (len(a) - 1) * q; f = math.floor(k)
    return a[f] if f == k else a[f] + (a[min(f + 1, len(a) - 1)] - a[f]) * (k - f)


def clean(nm):
    """去掉中文站名后面跟的英文（「布心总站 Buxin Bus Terminus」→「布心总站」）"""
    return re.sub(r"(?<=[\u4e00-\u9fff）)])\s+[A-Za-z][A-Za-z0-9 .,&'()/-]*$", '', (nm or '').strip())


# 按编号的写法分组上色（只看写法，不代表官方线路类别）：(组名, 说明, 颜色, 匹配规则)
GROUPS = {
    'sz': [('num', '纯数字', '#30d158', r'\d+[A-Z]?'), ('M', 'M 开头', '#ffd60a', r'M\d.*'), ('B', 'B 开头', '#ff9f0a', r'B\d.*'),
           ('E', 'E 开头', '#ff6961', r'E\d.*'), ('other', '其他', '#bf8cff', r'.*')],
    'bj': [('num', '纯数字', '#30d158', r'\d+'), ('zhuan', '专 开头', '#ffd60a', r'专.*'), ('ye', '夜 开头', '#ff6961', r'夜.*'),
           ('lat', '字母开头', '#ff9f0a', r'[A-Z].*'), ('other', '其他', '#bf8cff', r'.*')],
}


def group_of(ref, city):
    for k, _, _, rx in GROUPS[city]:
        if re.fullmatch(rx, ref or ''):
            return k
    return 'other'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('--city', required=True); ap.add_argument('--snapshot', required=True)
    a = ap.parse_args()
    D = json.load(open(a.src, encoding='utf-8'))
    N, W, R = {}, {}, {}
    for e in D['elements']:
        if e['type'] == 'node':
            N[e['id']] = e
        elif e['type'] == 'way':
            W[e['id']] = e['nodes']
        else:
            R[e['id']] = e
    routes = {i: r for i, r in R.items() if r['tags'].get('type') == 'route'}
    masters = {i: r for i, r in R.items() if r['tags'].get('type') == 'route_master'}
    m_of = {}
    for mid, m in masters.items():
        for x in m['members']:
            if x['type'] == 'relation' and x['ref'] in routes:
                m_of[x['ref']] = mid

    # ---------- 每个方向：站点、走向 ----------
    dirs = {}
    for rid, r in routes.items():
        t = r['tags']
        stops = []
        mem = r['members']
        plat = [x for x in mem if x['type'] == 'node' and x['role'].startswith('platform') and x['ref'] in N]
        if not plat:
            plat = [x for x in mem if x['type'] == 'node' and x['ref'] in N]
        for x in plat:
            n = N[x['ref']]; nm = (n.get('tags') or {}).get('name', '')
            p = (n['lat'], n['lon'])
            if stops and (stops[-1][0] == nm and nm or hav(stops[-1][1:], p) < 25):
                continue
            stops.append((nm, *p))
        ws = [W[x['ref']] for x in mem if x['type'] == 'way' and not x['role'].startswith('platform') and x['ref'] in W]
        segs = [[(N[n]['lat'], N[n]['lon']) for n in s if n in N] for s in chain(ws)]
        segs = [s for s in segs if len(s) > 1]
        glen = sum(hav(s[i], s[i + 1]) for s in segs for i in range(len(s) - 1))
        name = t.get('name', '')
        fr = t.get('from') or (re.split(r'\s*(?:=>|→|->)\s*', name)[0].split(' ', 1)[-1] if '=>' in name else '') or (stops[0][0] if stops else '')
        to = t.get('to') or (re.split(r'\s*(?:=>|→|->)\s*', name)[-1] if '=>' in name else '') or (stops[-1][0] if stops else '')
        dirs[rid] = {'rid': rid, 'tags': t, 'stops': stops, 'segs': segs, 'glen': glen, 'from': fr, 'to': to}

    # ---------- 合成线路：先按 route_master，再按编号 + 运营方 ----------
    lines = defaultdict(list)
    for rid, d in dirs.items():
        t = d['tags']
        key = ('m', m_of[rid]) if rid in m_of else ('r', t.get('ref') or t.get('name', str(rid)), t.get('operator', ''))
        lines[key].append(d)
    # 同一编号被拆成 master 和散的方向时并起来
    by_ref = defaultdict(list)
    for k, ds in lines.items():
        ref = ds[0]['tags'].get('ref') or (masters[k[1]]['tags'].get('ref') if k[0] == 'm' else '')
        by_ref[ref or k].extend(ds)

    # ---------- 地铁 ----------
    geo = [json.load(open(f, encoding='utf-8')) for f in sorted(glob.glob(os.path.join(ROOT, f'research/subway/geo/cn-{a.city}-*.json')))]
    ST = json.load(open(os.path.join(ROOT, f'research/subway/data/stations/{a.city}.json'), encoding='utf-8'))
    SP = next(c for c in json.load(open(os.path.join(ROOT, 'research/subway/data/spacing.json'), encoding='utf-8'))['cities'] if c['name'] == CITY[a.city])
    mpts = defaultdict(list)  # 地铁线加密到每 50 米一个点，按 0.005° 网格索引
    for g in geo:
        for pl in g['lines']:
            for i in range(len(pl) - 1):
                p, q = pl[i], pl[i + 1]; k = max(1, int(hav(p, q) // 50))
                for j in range(k):
                    x = (p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k)
                    mpts[(int(x[0] / .005), int(x[1] / .005))].append(x)

    def near_metro(p, r=300):
        ci, cj = int(p[0] / .005), int(p[1] / .005)
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for x in mpts.get((ci + di, cj + dj), ()):
                    if abs(x[0] - p[0]) < .003 and abs(x[1] - p[1]) < .0033 and hav(p, x) <= r:
                        return True
        return False

    def metro_line(g):
        S = {s['n']: s['ll'] for s in g['stations']}
        best = max(g['seq'], key=len)
        pts = [S[n] for n in best if n in S]
        L = sum(hav(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
        loop = best[0] == best[-1]
        return {'key': g['key'], 'label': g['label'], 'colour': g['colour'], 'n': len(set(best)), 'len': L,
                'straight': 0 if loop else hav(pts[0], pts[-1])}
    metro = [metro_line(g) for g in geo]

    # ---------- 整理每条公交线 ----------
    out_lines, spacing, pair_seen = [], [], set()
    for ref, ds in by_ref.items():
        ds.sort(key=lambda d: (-len(d['stops']), d['rid']))
        main_d = ds[0]
        if len(main_d['stops']) < 2:
            continue
        t = main_d['tags']
        for d in ds:
            for i in range(len(d['stops']) - 1):
                A, B = d['stops'][i], d['stops'][i + 1]
                k = tuple(sorted((A[0] or f'{A[1]:.4f},{A[2]:.4f}', B[0] or f'{B[1]:.4f},{B[2]:.4f}')))
                if k in pair_seen:
                    continue
                pair_seen.add(k); spacing.append(hav(A[1:], B[1:]))
        st = main_d['stops']
        L = sum(hav(st[i][1:], st[i + 1][1:]) for i in range(len(st) - 1))
        straight = hav(st[0][1:], st[-1][1:])
        # 并行地铁：沿走向每 100 米取点
        smp, acc = [], 0.0
        for s in main_d['segs']:
            for i in range(len(s) - 1):
                d = hav(s[i], s[i + 1])
                while acc <= d:
                    f = acc / d if d else 0
                    smp.append((s[i][0] + (s[i + 1][0] - s[i][0]) * f, s[i][1] + (s[i + 1][1] - s[i][1]) * f)); acc += 100
                acc -= d
        par = sum(near_metro(p) for p in smp) / len(smp) if smp else None
        g = [[[round(p[0], 5), round(p[1], 5)] for p in simplify(s, 18)] for s in main_d['segs']]
        if not g:
            g = [[[round(x[1], 5), round(x[2], 5)] for x in st]]
        mt = masters.get(m_of.get(main_d['rid'])) if main_d['rid'] in m_of else None
        out_lines.append({
            'id': main_d['rid'], 'ref': t.get('ref') or (mt and mt['tags'].get('ref')) or '',
            'name': (mt and mt['tags'].get('name')) or re.sub(r'\s.*$', '', t.get('name', '')) or t.get('ref', ''),
            'op': t.get('operator', ''), 'grp': group_of(t.get('ref', '') or (mt and mt['tags'].get('ref')) or '', a.city),
            'from': clean(main_d['from']), 'to': clean(main_d['to']), 'dirs': len(ds),
            # 走向是否完整：OSM 里成员道路连得上（最多断成两段）、长度不比站点连线短
            'gok': len(main_d['segs']) <= 2 and main_d['glen'] >= 0.9 * L,
            'n': len(st), 'len': round(L), 'straight': round(straight), 'glen': round(main_d['glen']),
            'par': None if par is None else round(par, 3),
            'osm': [d['rid'] for d in ds],
            's': [[clean(x[0]), round(x[1], 5), round(x[2], 5)] for x in st], 'g': g,
        })
    gord = [g[0] for g in GROUPS[a.city]]
    out_lines.sort(key=lambda l: (gord.index(l['grp']), re.sub(r'\D', '', l['ref']).zfill(5) if l['ref'] else 'zzzzz', l['ref']))

    # ---------- 地铁站旁的公交 ----------
    stn = [(k, s) for k, s in ST['st'].items()]
    near_st = []
    for k, s in stn:
        refs = {l['ref'] or l['name'] for l in out_lines if any(hav(s['ll'], (x[1], x[2])) <= 300 for x in l['s'])}
        near_st.append({'id': k, 'n': s['n'], 'lines': len(refs), 'l': s['l']})
    near_st.sort(key=lambda x: -x['lines'])
    bus_stop_pts = {(x[0], x[1], x[2]) for l in out_lines for x in l['s']}
    near_cnt = sum(any(hav(s['ll'], (p[1], p[2])) <= 300 for _, s in stn) for p in bus_stop_pts)

    def summ(v):
        return {'p10': round(pct(v, .1)), 'p50': round(pct(v, .5)), 'p90': round(pct(v, .9)), 'mean': round(sum(v) / len(v)), 'n': len(v)}

    bus_len = [l['len'] for l in out_lines]
    # 只用站点齐全、走向完整的线再算一次中位站距，看结论稳不稳
    full = [l for l in out_lines if l['gok'] and l['n'] >= 5 and l['len'] / (l['n'] - 1) <= 1500]
    sp_full = [hav(l['s'][i][1:], l['s'][i + 1][1:]) for l in full for i in range(len(l['s']) - 1)]
    bus_det = [l['len'] / l['straight'] for l in out_lines if l['straight'] >= 2000]
    met_det = [m['len'] / m['straight'] for m in metro if m['straight'] >= 2000]
    par = [l['par'] for l in out_lines if l['par'] is not None]
    hist = lambda v, w=100, mx=3000: [sum(1 for x in v if i * w <= x < (i + 1) * w) for i in range(mx // w)] + [sum(1 for x in v if x >= mx)]
    res = {
        'city': CITY[a.city], 'code': a.city, 'snapshot': a.snapshot,
        'source': '© OpenStreetMap contributors (ODbL)', 'official': OFFICIAL.get(a.city),
        'groups': [{'k': k, 'label': lb, 'colour': c} for k, lb, c, _ in GROUPS[a.city]],
        'osm': {'lines': len(out_lines), 'dirs': sum(l['dirs'] for l in out_lines), 'stops': len(bus_stop_pts)},
        'bus': {'spacing': summ(spacing), 'len': summ(bus_len), 'detour': round(pct(bus_det, .5), 2), 'stops': summ([l['n'] for l in out_lines]),
                'hist': hist(spacing), 'lenhist': hist(bus_len, 2000, 60000),
                'par': {'p50': round(pct(par, .5), 3), 'hi': sum(p >= .5 for p in par), 'lo': sum(p < .1 for p in par), 'n': len(par)},
                'nearStop': near_cnt, 'full': {'lines': len(full), 'p50': round(pct(sp_full, .5))}},
        'metro': {'lines': len(metro), 'stations': len(ST['st']), 'spacing': summ(SP['d']), 'len': summ([m['len'] for m in metro]),
                  'detour': round(pct(met_det, .5), 2), 'stops': summ([m['n'] for m in metro]), 'hist': hist(SP['d']), 'lenhist': hist([m['len'] for m in metro], 2000, 60000),
                  'lines_list': [{k: (round(v) if isinstance(v, float) else v) for k, v in m.items()} for m in metro]},
        'metroGeo': [{'key': g['key'], 'label': g['label'], 'colour': g['colour'],
                      'g': [[[round(x[0], 5), round(x[1], 5)] for x in simplify(pl, 15)] for pl in g['lines']]} for g in geo],
        'metroStations': [[s['n'], round(s['ll'][0], 5), round(s['ll'][1], 5), len(s['l'])] for s in ST['st'].values()],
        'parHist': [sum(1 for x in par if i / 10 <= x < (i + 1) / 10 or (i == 9 and x == 1)) for i in range(10)],
        'nearStations': near_st[:15], 'stationsNoBus': sum(1 for x in near_st if x['lines'] == 0),
        'lines': out_lines,
    }
    os.makedirs(os.path.join(ROOT, 'research/bus/data'), exist_ok=True)
    p = os.path.join(ROOT, f'research/bus/data/{a.city}.json')
    json.dump(res, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'{p}: {len(out_lines)} 条线，{len(bus_stop_pts)} 个站点，{os.path.getsize(p) / 1e6:.2f} MB')
    print('bus', res['bus']['spacing'], res['bus']['len'], 'detour', res['bus']['detour'], 'par', res['bus']['par'])
    print('metro', res['metro']['spacing'], res['metro']['len'], 'detour', res['metro']['detour'])
    print('near stations', [(x['n'], x['lines']) for x in near_st[:8]], 'no bus', res['stationsNoBus'], 'bus stops near metro', near_cnt)


if __name__ == '__main__':
    main()
