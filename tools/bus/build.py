#!/usr/bin/env python3
"""公交专题：把 Overpass 格式的公交线路 JSON（pbf_extract.py 的输出）整理成网页数据。

  python3 tools/bus/build.py /tmp/sz-bus-osm.json --city sz --snapshot 2026-12-09

输出 research/bus/data/<city>.json。只用标准库。

口径：
- 站间距 = 相邻两站坐标的直线距离；同一对站（不分方向）只算一次。
- 线路长度 = 沿途各站直线距离累加；实际行驶距离更长。
- 绕行系数 = 线路长度 ÷ 起终点直线距离，只算起终点相距 2 km 以上的线路（环线不算）。
- 分布和中位数只用「走向可靠」的线：OSM 里道路连得上（最多断两段），站点连线长度在道路长度的 0.9–1.25 倍之间
  （站序乱了的线，站点连线会来回折返，明显比道路长）。
- 线路最多的站 = 站名去掉站台标记（①、(上客区)）和末尾的东西南北后相同、相距 400 米以内的站台算同一个站，
  数经过它的线路（按编号去重）。
"""
import argparse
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
    return re.sub(r"(?<=[\u4e00-\u9fff）)\u2460-\u2473])\s+[A-Za-z][A-Za-z0-9 .,&'()/-]*$", '', (nm or '').strip())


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
        g = [[[round(p[0], 5), round(p[1], 5)] for p in simplify(s, 18)] for s in main_d['segs']]
        if not g:
            g = [[[round(x[1], 5), round(x[2], 5)] for x in st]]
        mt = masters.get(m_of.get(main_d['rid'])) if main_d['rid'] in m_of else None
        out_lines.append({
            'id': main_d['rid'], 'ref': t.get('ref') or (mt and mt['tags'].get('ref')) or '',
            # 「北京公交1路」「深圳公交3路」去掉城市前缀
            'name': re.sub(rf'^{CITY[a.city]}(市)?公交(集团)?', '', (mt and mt['tags'].get('name')) or re.sub(r'\s.*$', '', t.get('name', '')) or t.get('ref', '')),
            'op': t.get('operator', ''), 'grp': group_of(t.get('ref', '') or (mt and mt['tags'].get('ref')) or '', a.city),
            'from': clean(main_d['from']), 'to': clean(main_d['to']), 'dirs': len(ds),
            # 走向是否完整：OSM 里成员道路连得上（最多断成两段）、长度不比站点连线短
            'gok': len(main_d['segs']) <= 2 and main_d['glen'] >= 0.9 * L,
            # 走向可靠：再要求站点连线不比道路长太多（站序乱了会来回折返）
            'rel': len(main_d['segs']) <= 2 and 0.9 * L <= main_d['glen'] and L <= 1.25 * main_d['glen'],
            # 绕行系数：起终点相距 2 km 以上、不是环线、走向可靠
            'det': round(L / straight, 2) if straight >= 2000 and clean(main_d['from']) != clean(main_d['to']) and len(main_d['segs']) <= 2 and 0.9 * L <= main_d['glen'] <= L / 0.8 else None,
            'n': len(st), 'len': round(L), 'straight': round(straight), 'glen': round(main_d['glen']),
            'osm': [d['rid'] for d in ds],
            's': [[clean(x[0]), round(x[1], 5), round(x[2], 5)] for x in st], 'g': g,
        })
    gord = [g[0] for g in GROUPS[a.city]]
    out_lines.sort(key=lambda l: (gord.index(l['grp']), re.sub(r'\D', '', l['ref']).zfill(5) if l['ref'] else 'zzzzz', l['ref']))

    # ---------- 线路最多的站：去掉站台标记和末尾方位后同名、400 米内的站台并成一个站 ----------
    bus_stop_pts = {(x[0], x[1], x[2]) for l in out_lines for x in l['s']}

    def base(nm):
        nm = re.sub(r'\s*[\u2460-\u2473]', '', nm)
        nm = re.sub(r'\s*[（(][^）)]*[）)]$', '', nm).strip()
        return nm[:-1] if len(nm) >= 3 and nm[-1] in '东西南北' else nm
    hubs = defaultdict(list)  # 站名 → [[lat, lon, {线路}]]
    for l in out_lines:
        for nm, la, lo in l['s']:
            if not nm:
                continue
            b = base(nm)
            for c in hubs[b]:
                if hav((c[0], c[1]), (la, lo)) <= 400:
                    c[2].add(l['ref'] or l['name']); break
            else:
                hubs[b].append([la, lo, {l['ref'] or l['name']}])
    busy = sorted(([nm, c[0], c[1], len(c[2])] for nm, cs in hubs.items() for c in cs), key=lambda x: -x[3])[:15]
    lat = sorted(p[1] for p in bus_stop_pts); lon = sorted(p[2] for p in bus_stop_pts)
    q = lambda v, f: v[int((len(v) - 1) * f)]
    view = [[q(lat, .01), q(lon, .01)], [q(lat, .99), q(lon, .99)]]

    def summ(v):
        return {'p10': round(pct(v, .1)), 'p50': round(pct(v, .5)), 'p90': round(pct(v, .9)), 'mean': round(sum(v) / len(v)), 'n': len(v)}

    rel = [l for l in out_lines if l['rel']]
    sp_rel, seen = [], set()
    for l in rel:
        for i in range(len(l['s']) - 1):
            A, B = l['s'][i], l['s'][i + 1]
            k = tuple(sorted((A[0] or f'{A[1]},{A[2]}', B[0] or f'{B[1]},{B[2]}')))
            if k not in seen:
                seen.add(k); sp_rel.append(hav(A[1:], B[1:]))
    bus_len = [l['len'] for l in rel]
    bus_det = [l['det'] for l in out_lines if l['det']]
    hist = lambda v, w=100, mx=3000: [sum(1 for x in v if i * w <= x < (i + 1) * w) for i in range(mx // w)] + [sum(1 for x in v if x >= mx)]
    res = {
        'city': CITY[a.city], 'code': a.city, 'snapshot': a.snapshot,
        'source': '© OpenStreetMap contributors (ODbL)', 'official': OFFICIAL.get(a.city),
        'groups': [{'k': k, 'label': lb, 'colour': c} for k, lb, c, _ in GROUPS[a.city]],
        'osm': {'lines': len(out_lines), 'dirs': sum(l['dirs'] for l in out_lines), 'stops': len(bus_stop_pts), 'gok': sum(l['gok'] for l in out_lines), 'rel': len(rel)},
        'view': [[round(x, 4) for x in p] for p in view],
        'bus': {'spacing': summ(sp_rel), 'len': summ(bus_len), 'detour': round(pct(bus_det, .5), 2), 'stops': summ([l['n'] for l in rel]),
                'hist': hist(sp_rel), 'lenhist': hist(bus_len, 2000, 60000), 'ndet': len(bus_det),
                'dethist': [sum(1 for x in bus_det if 1 + i * .1 <= x < 1.1 + i * .1) for i in range(20)] + [sum(1 for x in bus_det if x >= 3)],
                'all': {'p50': round(pct(spacing, .5))}},
        'busy': [[nm, round(la, 5), round(lo, 5), k] for nm, la, lo, k in busy],
        'lines': out_lines,
    }
    os.makedirs(os.path.join(ROOT, 'research/bus/data'), exist_ok=True)
    p = os.path.join(ROOT, f'research/bus/data/{a.city}.json')
    json.dump(res, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    lite = {k: v for k, v in res.items() if k != 'lines'}
    lite['art'] = [[l['grp'], [[[round(x[0], 3), round(x[1], 3)] for x in simplify(g, 120)] for g in l['g']]] for l in out_lines]  # 封面只要大概的形状
    pl = os.path.join(ROOT, f'research/bus/data/{a.city}-lite.json')
    json.dump(lite, open(pl, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'{pl}: {os.path.getsize(pl) / 1e3:.0f} KB')
    print(f'{p}: {len(out_lines)} 条线，{len(bus_stop_pts)} 个站点，{os.path.getsize(p) / 1e6:.2f} MB')
    print('bus', res['bus']['spacing'], res['bus']['len'], 'detour', res['bus']['detour'])
    print('busy', res['busy'][:6])

if __name__ == '__main__':
    main()
