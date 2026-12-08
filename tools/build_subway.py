#!/usr/bin/env python3
"""校验案例里的站名能在 OSM 数据中找到，并按已采集线路计算各国最短 / 最长站间距（S1 / S2 的数据案例）。

输出：research/subway/data/computed.json、research/subway/data/meta.json
用法：python3 tools/build_subway.py
"""
import json, math, os, glob, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUB = os.path.join(ROOT, 'research', 'subway')
# 不是地铁 / 城市轨道主体的线路不参与站间距排名（国铁、私铁长途段、磁浮）
EXCLUDE = {'jp-tk-yamanote', 'jp-tk-keihin', 'jp-tk-toyoko', 'jp-tk-tojo', 'jp-tk-tx', 'jp-tk-keikyu',
           'jp-tk-odawara', 'jp-tk-enoshima', 'cn-sh-mag', 'us-ny-airtrain'}
# 借站时只接受本线真实存在的站名
BORROW_ONLY = {'jp-tk-yamanote': set('東京 有楽町 新橋 浜松町 田町 高輪ゲートウェイ 品川 大崎 五反田 目黒 恵比寿 渋谷 原宿 代々木 新宿 '
                                   '新大久保 高田馬場 目白 池袋 大塚 巣鴨 駒込 田端 西日暮里 日暮里 鶯谷 上野 御徒町 秋葉原 神田'.split())}
# OSM 线路缺了中间停车点造成的假「长区间」，人工排除
EXCLUDE_PAIRS = {('New Carrollton', 'Stadium–Armory'), ('Downtown Largo', 'Benning Road')}
CITY = {'cn': '中国', 'jp': '日本', 'us': '美国', 'uk': '英国'}


def hav(a, b):
    R = 6371000
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def norm(s):
    s = re.sub(r'\s+', '', str(s or ''))
    s = re.sub('[‐-―−–—]', '-', s).replace('’', "'").rstrip('.').lower()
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

    # 0b) OSM 里没登记车站的线路（如山手线）：借用同城其他线路在轨道 200 m 内、且属于本线的车站
    for k, g in geos.items():
        if len(g['stations']) >= 5 and k not in BORROW_ONLY:
            continue
        track = [p for l in g['lines'] for p in l[::2]]
        got = {s['n']: s for s in g['stations']}
        for k2, g2 in geos.items():
            if k2 == k or g2['city'] != g['city']:
                continue
            for st in g2['stations']:
                if st['n'] in got or (k in BORROW_ONLY and st['n'] not in BORROW_ONLY[k]):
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

    # 2) 站间距
    pairs = {}
    for k, g in geos.items():
        if k in EXCLUDE:
            continue
        ll = {s['n']: s['ll'] for s in g['stations']}
        for seq in g['seq']:
            for a, b in zip(seq, seq[1:]):
                if a not in ll or b not in ll or a == b or (a, b) in EXCLUDE_PAIRS or (b, a) in EXCLUDE_PAIRS:
                    continue
                d = hav(ll[a], ll[b])
                key = (g['country'], tuple(sorted((a, b))))
                if key not in pairs or d < pairs[key]['d']:
                    pairs[key] = {'d': d, 'a': a, 'b': b, 'line': k, 'label': g['label'], 'city': g['city'], 'country': g['country']}
    out = {'S1': [], 'S2': []}
    curated = {f['id']: {frozenset(norm(x) for x in c.get('focus', [])) for c in f.get('cases', [])} for f in forms['forms']}
    for cc in CITY:
        arr = [p for (c, _), p in pairs.items() if c == cc and p['d'] > 150]
        arr.sort(key=lambda p: p['d'])
        for fid, seq in (('S1', arr), ('S2', arr[::-1])):
            # OSM 缺停车点只会让区间变「长」，所以最长区间只取第一名，且需人工确认过
            picked = [p for p in seq if frozenset((norm(p['a']), norm(p['b']))) not in curated[fid]][:2 if fid == 'S1' else 1]
            out[fid] += [case(p, '短' if fid == 'S1' else '长') for p in picked]
    json.dump(out, open(os.path.join(SUB, 'data', 'computed.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

    meta = {'lines': len(geos), 'stations': sum(len(g['stations']) for g in geos.values()),
            'fetched': max((g.get('fetched', '') for g in geos.values()), default='')}
    json.dump(meta, open(os.path.join(SUB, 'data', 'meta.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    print('computed:', {k: len(v) for k, v in out.items()}, 'meta:', meta, '待修案例:', problems)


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
