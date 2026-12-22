"""车站知识库：把各线路的车站合并成物理站，补上 OSM / Wikidata 的多语名、编号、开通日期，
再算出每个站在线路上的位置、附近车站，以及「形态标签」——这个站处在专题里的哪些线路形态中。

由 build_subway.py 调用。输出 research/subway/data/stations/：
  index.json      搜索用：站名、别名、城市、线路
  <城市>.json     车站页用：每个站的完整资料
"""
import json, os, re
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUB = os.path.join(ROOT, 'research', 'subway')
OUT = os.path.join(SUB, 'data', 'stations')
CODE = {'北京': 'bj', '上海': 'sh', '广州': 'gz', '深圳': 'sz', '成都': 'cd', '杭州': 'hz', '重庆': 'cq', '武汉': 'wh', '苏州': 'su', '西安': 'xa', '南京': 'nj', '长沙': 'cs', '天津': 'tj', '郑州': 'zz', '东莞': 'dg', '无锡': 'wx', '宁波': 'nb', '青岛': 'qd', '合肥': 'hf',
        '東京': 'tk', 'New York': 'ny', 'London': 'ln'}
# 东京只收东京 Metro / 都营的车站编号（JR、东武等其他公司的编号不要）
TOKYO_CODE = re.compile(r'^(G|M|Mb|H|T|C|Y|Z|N|F|A|I|S|E)\d{2}$')
# 「站」常常是站名的一部分（北京站、上海火车站），只有 Wikidata 的中文标签会多加一个「站」，单独去掉
SUFFIX = re.compile(r'(\s+(tube|underground|subway|metro|railway|light railway))?\s+station$|駅$', re.I)
PAREN = re.compile(r'\s*[（(〈][^）)〉]*[）)〉]$')
# OSM 车站节点上的错别字（线路上的站名是对的）
TYPO = {'侯潮门': '候潮门'}
SHORT, LONG = 500, 4000  # S1 / S2 的阈值（米）
# 各城地铁开通年份。Wikidata 的车站条目常常是整个车站（新宿駅 = JR 1885 年），比本市地铁还早的开通日期不是地铁站的，不显示。
# 纽约不设：很多高架段车站在 1904 年地铁通车前就开了，后来并入地铁，日期是对的。
METRO_START = {'北京': '1969', '上海': '1993', '广州': '1997', '深圳': '2004', '東京': '1927', 'London': '1863',
               '天津': '1976', '重庆': '2004', '武汉': '2004', '南京': '2005', '成都': '2010', '西安': '2011', '苏州': '2012',
               '杭州': '2012', '郑州': '2013', '长沙': '2014', '无锡': '2014', '宁波': '2014', '青岛': '2015', '东莞': '2016', '合肥': '2016'}


# Wikidata 里没有、但中文里常用的叫法（按线路上的站名对）
EXTRA_ALIAS = {
    'Times Square–42nd Street': ['时代广场'],
    'Grand Central–42nd Street': ['中央车站', '大中央总站'],
    '34th Street–Herald Square': ['先驱广场'],
    'World Trade Center': ['世贸中心'],
    "King's Cross St Pancras": ['国王十字'],
}


OWN = {'成都': ('成都', "Chengdu"), '杭州': ('杭州', "Hangzhou"), '重庆': ('重庆', '重慶', "Chongqing"), '武汉': ('武汉', '武漢', "Wuhan"), '苏州': ('苏州', '蘇州', "Suzhou", 'SRT'), '西安': ('西安', "Xi'an"), '南京': ('南京', "Nanjing"), '长沙': ('长沙', '長沙', "Changsha"), '天津': ('天津', "Tianjin"), '郑州': ('郑州', '鄭州', "Zhengzhou"), '东莞': ('东莞', '東莞', "Dongguan"), '无锡': ('无锡', '無錫', "Wuxi"), '宁波': ('宁波', '寧波', "Ningbo"), '青岛': ('青岛', '青島', "Qingdao"), '合肥': ('合肥', "Hefei")}


def in_scope(city, t):
    """OSM 车站节点是否属于收录口径（排除 PATH、JR、私铁、DLR 等同城其他轨道交通的车站）。"""
    net, op = t.get('network', ''), t.get('operator', '')
    if city == 'New York':
        return 'NYC Subway' in net or (not net and 'New York City Transit' in op)
    if city == 'London':
        return 'London Underground' in net or 'London Underground' in op
    if city == '東京':
        return any(x in net + op for x in ('東京地下鉄', '東京メトロ', '東京都交通局', '都営'))
    if city in ('广州', '深圳'):
        # 两城节点大多没有 network，只能靠运营方排除：有轨电车、云巴、磁浮、机场捷运、邻城地铁和港铁
        other = ('有轨电车', '云巴', '磁浮', '捷运', '东莞', '港鐵', 'MTR') + (
            ('深圳', 'Shenzhen', '佛山市地铁', '佛山地铁') if city == '广州' else ('广州',))
        return (t.get('railway') == 'station' and t.get('station') != 'monorail'
                and not any(x in net + op for x in other))
    if city in OWN:
        # 新一线城市：节点上写了 network / operator 的，必须是本市的轨道交通；有轨电车、云巴、磁浮、城际、市域 / 市郊铁路不算
        s = net + op
        if t.get('railway') != 'station' or any(x in s for x in ('有轨', '云巴', '磁浮', '城际', '捷运', '市域', '市郊')):
            return False
        return not s or any(x in s for x in OWN[city])
    return not net or '地铁' in net or '轨道交通' in net


def natural(s):
    """按自然顺序排线路名：2 号线排在 10 号线前面。"""
    return [(0, int(x), '') if x.isdigit() else (1, 0, x) for x in re.split(r'(\d+)', s)]


def clean(s, zh_label=False):
    s = SUFFIX.sub('', PAREN.sub('', str(s or '').strip())).strip()
    s = TYPO.get(re.sub(r'[\u200b-\u200f\u202a-\u202e\ufeff]', '', s), s)
    return re.sub(r'(?<![總总])(車站|车站|站)$', '', s) if zh_label and len(s) > 2 else s


def _hav(a, b):
    import math
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def drop_bad_qids(feats, wd, norm):
    """OSM 偶尔把别的站的 Wikidata ID 抄到一个节点上（南京 10 号线大校场节点写的是 1.2 km 外七桥瓮的条目）。
    同城几个节点共用一个 ID、又离得很远时，只给名字和 Wikidata 标签对得上的节点保留。
    同一个换乘枢纽的几个节点（纽约 Times Square）离得近，名字不同也照常共用。"""
    by_q = {}
    for f in feats:
        if f['t'].get('wikidata'):
            by_q.setdefault(f['t']['wikidata'], []).append(f)
    for q, fs in by_q.items():
        if len(fs) < 2:
            continue
        labels = {norm(clean(v, zh_label=(lang == 'zh'))) for lang in ('zh', 'en', 'ja') for v in wd.get(q, {}).get(lang, [])}
        ok = [f for f in fs if {norm(clean(v)) for k, v in f['t'].items() if k.startswith('name')} & labels]
        if ok:
            for f in fs:
                if f not in ok and min(_hav(f['ll'], g['ll']) for g in ok) > 500:
                    f['t'] = {k: v for k, v in f['t'].items() if k != 'wikidata'}
    return feats


def build(geos, phys, forms, computed, full_cities, norm, hav, exclude_pairs=()):
    raw = os.path.join(SUB, 'data', 'raw')
    osm = json.load(open(os.path.join(raw, 'osm-stations.json'), encoding='utf-8'))
    wd = json.load(open(os.path.join(raw, 'wikidata-stations.json'), encoding='utf-8'))['items']
    # 每条线上的开通日期（tools/line_open.py 生成；没有这个文件也能跑）
    lo_path = os.path.join(raw, 'wikidata-line-open.json')
    LO = json.load(open(lo_path, encoding='utf-8')) if os.path.exists(lo_path) else {'items': {}, 'lines': {}}
    fetched = max(g.get('fetched', '') for g in geos.values())
    os.makedirs(OUT, exist_ok=True)
    index = {'cities': {}, 'lines': {}, 'st': []}
    cases_all = [(f, c) for f in forms['forms'] for c in f.get('cases', []) if not c.get('none')]
    cases_all += [({'id': k, 'name': next(f['name'] for f in forms['forms'] if f['id'] == k)}, c)
                  for k, arr in computed.items() for c in arr]
    for city, zh in full_cities:
        code = CODE[city]
        P = phys[city]
        nodes, idx, edges = P['nodes'], P['idx'], P['edges']
        keys = sorted(k for k, g in geos.items() if g['city'] == city)
        country = geos[keys[0]]['country']
        feats = drop_bad_qids([f for f in osm['cities'][city] if in_scope(city, f['t'])], wd, norm)

        # ---- 每个物理站：坐标、各线路上的站名 ----
        st = [{'names': Counter(), 'pts': [], 'lines': set(), 'ln': {}} for _ in nodes]
        for (k, name), i in idx.items():
            if k not in keys:
                continue
            g = geos[k]
            ll = next(s['ll'] for s in g['stations'] if s['n'] == name)
            st[i]['names'][name] += 1
            st[i]['pts'].append(ll)
            st[i]['lines'].add(k)
            st[i]['ln'][k] = name
        for s in st:
            s['ll'] = [round(sum(p[0] for p in s['pts']) / len(s['pts']), 6), round(sum(p[1] for p in s['pts']) / len(s['pts']), 6)]
            s['norms'] = {norm(clean(n)) for n in s['names']}

        # ---- 聚类时对到的 OSM 车站节点；名字对得上的排在前面，别名只从这些节点取 ----
        byid = {f['id']: f for f in feats}

        def fnames(t):
            return {norm(clean(v)) for k, v in t.items() if k.startswith('name') or k in ('alt_name', 'official_name')}
        for i, s in enumerate(st):
            fl = [byid[x] for x in sorted(nodes[i]['feats']) if x in byid]
            named = [f for f in fl if fnames(f['t']) & s['norms']]
            s['feats'] = sorted(named or fl, key=lambda f: (0 if f['t'].get('wikidata') else 1, hav(s['ll'], f['ll']), f['id']))

        # ---- 名称、别名、编号、开通日期 ----
        for s in st:
            base = Counter(clean(n) for n in s['names'])
            # 站名优先用 OSM 车站节点的；节点名字和线路上的站名完全对不上时（多半是车站改过名，如重庆 15 号线福惠大道），用线路上的
            f0 = s['feats'][0]['t'] if s['feats'] else {}
            s['n'] = clean(f0['name']) if f0.get('name') and (country != 'cn' or fnames(f0) & s['norms']) else base.most_common(1)[0][0]
            # OSM 车站节点偶尔多写一个「站」（纪家庙站）：线路上的站名没有「站」时，用线路上的
            if s['n'].endswith('站') and s['n'][:-1] in base:
                s['n'] = s['n'][:-1]
            # 换乘枢纽里各线用的站名不同（Bank / Monument、春日 / 後楽園）：全部列出来
            s['parts'] = [s['n']]
            for n in (clean(x) for x, _ in s['names'].most_common()):
                if all(norm(n) not in norm(p) and norm(p) not in norm(n) for p in s['parts']):
                    s['parts'].append(n)
            s['show'] = ' / '.join(s['parts'])
            al, codes, opened, qids = [], [], [], []
            for f in s['feats']:
                t = f['t']
                for k in ('name', 'name:zh', 'name:zh-Hans', 'name:zh-Hant', 'name:en', 'name:ja', 'name:ja-Hira', 'name:ja-Latn',
                          'name:zh-Latn-pinyin', 'official_name', 'alt_name', 'old_name'):
                    if t.get(k):
                        al += [clean(v) for v in t[k].split(';')]
                if city == '東京':
                    for k in ('ref', 'ref:tokyometro', 'ref:toei'):
                        codes += [c.strip() for c in t.get(k, '').split(';') if TOKYO_CODE.match(c.strip())]
                q = t.get('wikidata')
                if q and q not in qids:
                    qids.append(q)
                    w = wd.get(q, {})
                    al += [clean(v, zh_label=(lang == 'zh')) for lang in ('zh', 'en', 'ja') for v in w.get(lang, [])]
                    opened += w.get('opened', [])
                    if city == '東京':
                        codes += [c for c in w.get('code', []) if TOKYO_CODE.match(c)]
                    elif city == 'New York' and t.get('start_date') and not w.get('opened'):
                        opened.append(t['start_date'])
            al += list(base) + s['parts'][1:] + [x for n in s['parts'] for x in EXTRA_ALIAS.get(n, [])]
            seen, out = {norm(s['n'])}, []
            for a in al:
                if a and norm(a) not in seen and not re.search(r'[*（(]', a):
                    seen.add(norm(a)); out.append(a)
            s['a'] = out
            s['codes'] = sorted(set(codes))
            s['opened'] = min(opened) if opened else ''
            s['opened_all'] = ''
            if s['opened'] and s['opened'][:4] < METRO_START.get(city, '0'):
                # 比本市地铁还早的日期是整个车站（多半是 JR / 国铁）的，不当地铁站的开通日期；另存一份，页面上带说明显示
                s['opened_all'], s['opened'] = s['opened'], ''
            # 这个站在各条线上的开通日期：比整个车站的日期准（秋葉原日比谷线 1962，不是 JR 的 1890）
            lo = {}
            for q in qids:
                for lq, d in LO['items'].get(q, {}).items():
                    k = LO['lines'].get(lq)
                    if k in s['lines'] and d[:4] >= METRO_START.get(city, '0') and (k not in lo or d < lo[k]):
                        lo[k] = d
            s['lo'] = lo
            if lo:
                s['opened'] = min(list(lo.values()) + ([s['opened']] if s['opened'] else []))
            s['wd'] = qids
            s['osm'] = [f['id'] for f in s['feats'][:3]]

        # ---- 站点 ID：优先用 OSM 节点编号（稳定），否则用坐标 ----
        used = set()
        for s in st:
            sid = f"{code}-{s['osm'][0]}" if s['osm'] else f"{code}-{s['ll'][0]:.4f}_{s['ll'][1]:.4f}"
            while sid in used:
                sid += 'b'
            used.add(sid)
            s['id'] = sid

        # ---- 线路上的位置：每条线的前后站（不含快车跳站区间） ----
        exp = {(min(e['i'], e['j']), max(e['i'], e['j'])) for e in edges if e['express']}
        loops = {}  # 线路 → 环上的车站（同一交路里重复出现的站之间那一段；6 字形的尾巴不算）
        for s in st:
            s['nb'] = {}
        for k in keys:
            g = geos[k]
            ll = {x['n']: x['ll'] for x in g['stations']}
            for sq in g['seq']:
                first = {}
                for j, n in enumerate(sq):
                    if n in first and j - first[n] >= 3:
                        loops.setdefault(k, set()).update(sq[first[n]:j])
                    first.setdefault(n, j)
            for sq in g['seq']:
                for a, b in zip(sq, sq[1:]):
                    if (k, a) not in idx or (k, b) not in idx or (a, b) in exclude_pairs or (b, a) in exclude_pairs:
                        continue
                    i, j = idx[(k, a)], idx[(k, b)]
                    if i == j:
                        continue
                    x = (min(i, j), max(i, j)) in exp
                    d = round(hav(ll[a], ll[b]))
                    for u, v in ((i, j), (j, i)):
                        lst = st[u]['nb'].setdefault(k, {})
                        if v not in lst or (lst[v]['x'] and not x):
                            lst[v] = {'id': v, 'd': d, 'x': x}

        # 有环的线路里，不在环上的站（尾巴）
        tails = {k: {x['n'] for x in geos[k]['stations']} - v for k, v in loops.items()}

        # ---- 快车通过不停的站 ----
        passes = {}
        for e in edges:
            for n in e.get('skipped', []):
                passes.setdefault(n, []).append(e)

        # ---- 同名 / 相近站名 ----
        by_name = {}
        for i, s in enumerate(st):
            by_name.setdefault(norm(s['n']), []).append(i)

        def pdist(i, j):
            # 两站在某条线上相邻时用那条线的站距（取最短），否则用两站站台之间最近的一对
            on_line = [x['d'] for lst in st[i]['nb'].values() for v, x in lst.items() if v == j]
            return min(on_line) if on_line else round(min(hav(a, b) for a in st[i]['pts'] for b in st[j]['pts']))

        lines_meta = {k: {'label': geos[k]['label'], 'colour': geos[k].get('colour', '#9aa0a6'), 'ref': geos[k].get('ref', '')} for k in keys}
        on = lambda v, k: clean(st[v]['ln'].get(k, st[v]['n']))  # 某个站在某条线上的叫法
        detail = {}
        for i, s in enumerate(st):
            flags = []
            L = sorted(s['lines'], key=lambda k: natural(geos[k]['label']))
            label = lambda k: geos[k]['label']
            # 线路拓扑
            for k in L:
                if s['ln'].get(k) in loops.get(k, ()):
                    if tails.get(k):  # 环 + 尾巴（大江戸線 6 字形、Circle line 茶壶形）
                        flags.append({'f': 'T7', 't': f'{label(k)} 在这里是环形段：整条线是「环 + 尾巴」的套索形，列车绕环一圈后回到尾巴上。'})
                    else:
                        flags.append({'f': 'T2', 't': f'{label(k)} 是环线，没有终点站，列车分内外两个方向一直绕圈。'})
                local = [v for v, x in s['nb'].get(k, {}).items() if not x['x']]
                if len(local) >= 3:
                    names = '、'.join(on(v, k) for v in local)
                    flags.append({'f': 'T4', 't': f'{label(k)} 在这里分岔，相邻的车站有 {len(local)} 个：{names}。'})
            for e in passes.get(i, []):
                flags.append({'f': 'S3', 't': f"{e['label']} 的部分列车在这里通过不停（{e['a']} → {e['b']}）。"})
            # 区间
            # 同一个邻站被几条线共用（Bank → Cannon Street：Circle、District）只写一条，列出全部线路
            gaps = {}
            for k in L:
                for v, x in s['nb'].get(k, {}).items():
                    if not x['x'] and (x['d'] < SHORT or x['d'] > LONG):
                        g = gaps.setdefault(v, {'d': x['d'], 'ks': [], 'n': on(v, k)})
                        g['d'] = min(g['d'], x['d']); g['ks'].append(k)
            for v, g in gaps.items():
                ls = '、'.join(label(k) for k in g['ks'])
                if g['d'] < SHORT:
                    flags.append({'f': 'S1', 't': f"到 {g['n']}（{ls}）只有约 {round(g['d'], -1)} 米，列车刚加速就要减速。"})
                else:
                    flags.append({'f': 'S2', 't': f"到 {g['n']}（{ls}）约 {g['d'] / 1000:.1f} 公里，列车要连续跑好几分钟才到。"})
            # 车站
            if len(L) >= 3:
                flags.append({'f': 'C1', 't': f'{len(L)} 条线路在这里停靠，是换乘枢纽。'})
            same = [st[j]['id'] for j in by_name[norm(s['n'])] if j != i]
            if same:
                flags.append({'f': 'C3', 't': f"{zh}还有 {len(same)} 个同样叫「{s['n']}」的站，它们不是同一个站。"})
            # 附近车站的距离取两站各线站台之间最近的一对，和「在线路上」的站距用同一套坐标，
            # 不会出现同一对站在一页里显示两个数（合并站的中心点会被拉偏，如 Bank / Monument）
            near_all = sorted(((pdist(i, j), j) for j, t in enumerate(st) if j != i
                               and abs(t['ll'][0] - s['ll'][0]) < .03), key=lambda x: (x[0], x[1]))
            nn = norm(s['n'])
            similar = [st[j]['n'] for d, j in near_all if d < 2000 and len(nn) >= 2 and norm(st[j]['n']) != nn
                       and (nn in norm(st[j]['n']) or norm(st[j]['n']) in nn)]
            if similar:
                flags.append({'f': 'C3', 't': f"附近有名字相近的站：{'、'.join(similar[:5])}。"})
            # 专题里提到这个站的案例
            cases, seen = [], set()
            for f, c in cases_all:
                if c.get('country') != country or c.get('city') != city or not set(c.get('lines', [])) & s['lines']:
                    continue
                if {norm(clean(x)) for x in c.get('focus', [])} & (s['norms'] | {nn}) and (f['id'], c['title']) not in seen:
                    seen.add((f['id'], c['title']))
                    cases.append({'f': f['id'], 'name': f['name'], 'title': c['title']})
            detail[s['id']] = {
                'n': s['show'], 'a': s['a'], 'll': s['ll'], 'l': L, 'ln': {k: s['ln'][k] for k in L}, 'codes': s['codes'], 'opened': s['opened'], 'opened_all': s['opened_all'], 'lo': {k: v for k, v in s['lo'].items() if k in L},
                'wd': s['wd'], 'osm': s['osm'],
                'nb': {k: sorted(({'id': st[v]['id'], 'n': on(v, k), 'd': x['d'], 'x': x['x']} for v, x in s['nb'].get(k, {}).items()),
                                 key=lambda y: (y['x'], y['d'])) for k in L},
                'near': [{'id': st[j]['id'], 'n': st[j]['show'], 'd': d, 'l': sorted(st[j]['lines'], key=lambda k: natural(geos[k]['label']))}
                         for d, j in near_all[:8] if d <= 1000],
                'same': same, 'flags': flags, 'cases': cases,
            }
            index['st'].append([s['id'], s['show'], s['a'], code, L])
        index['cities'][code] = zh
        for k, v in lines_meta.items():
            index['lines'][k] = [v['label'], v['colour']]
        json.dump({'city': city, 'name': zh, 'code': code, 'fetched': fetched, 'lines': lines_meta, 'st': detail},
                  open(os.path.join(OUT, code + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    index['fetched'] = fetched
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('stations:', {c: sum(1 for x in index['st'] if x[3] == c) for c in index['cities']})
