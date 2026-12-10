"""纽约地铁官方时刻表：python3 tools/timetable/gtfs_nyc.py <解压后的 GTFS 目录>

数据：MTA 官方静态 GTFS「NYC Subway」（https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip，
入口见 https://www.mta.info/developers）。这是 MTA 自己发布的排班数据，每一站每一班车的时刻都是官方的，
不需要像北京那样推算。压缩包约 6 MB，不放进仓库；更新时重新下载、解压，再运行本脚本。

输出：
  research/subway/data/timetable/us-ny-<线>.json   每条线：车站、停站模式、工作日 / 周六 / 周日每一班车
  research/subway/data/timetable/ny-index.json     纽约线网总览页用的汇总
只用标准库，结果可复现。
"""
import csv
import json
import math
import os
import statistics
import sys
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'research', 'subway', 'data', 'timetable')
FEED_URL = 'https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip'
DEV_URL = 'https://www.mta.info/developers'

# 站点线路 key → GTFS route_id。快车变体（FX、6X、7X）和普通车次同一条线，一起画、用颜色区分。
# Staten Island Railway（SI）不是地铁，不收。
LINES = {
    'us-ny-1': ['1'], 'us-ny-2': ['2'], 'us-ny-3': ['3'], 'us-ny-4': ['4'], 'us-ny-5': ['5'],
    'us-ny-6': ['6', '6X'], 'us-ny-7': ['7', '7X'],
    'us-ny-a': ['A'], 'us-ny-b': ['B'], 'us-ny-c': ['C'], 'us-ny-d': ['D'], 'us-ny-e': ['E'],
    'us-ny-f': ['F', 'FX'], 'us-ny-g': ['G'], 'us-ny-j': ['J'], 'us-ny-z': ['Z'], 'us-ny-l': ['L'],
    'us-ny-m': ['M'], 'us-ny-n': ['N'], 'us-ny-q': ['Q'], 'us-ny-r': ['R'], 'us-ny-w': ['W'],
    'us-ny-s42': ['GS'], 'us-ny-sfrank': ['FS'], 'us-ny-srock': ['H'],
}
DAYS = {'weekday': 'Weekday', 'saturday': 'Saturday', 'sunday': 'Sunday'}
# MTA 的 direction_id：0 = 北行（站台编号后缀 N），1 = 南行（后缀 S）。
DIRS = {'0': {'name': '北行', 'en': 'Northbound', 'note': '站台编号后缀 N；MTA 的「北」是线路上的约定方向，'
                                                   '不一定是地理上的正北'},
        '1': {'name': '南行', 'en': 'Southbound', 'note': '站台编号后缀 S'}}


def read(gtfs, name):
    with open(os.path.join(gtfs, name), encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def secs(s):
    h, m, x = s.split(':')
    return int(h) * 3600 + int(m) * 60 + int(x)


def hav(a, b):
    R = 6371000
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def station_order(patterns):
    """把各停站模式（都已按北行方向排好）合成一条纵轴顺序。
    以班次最多的长模式为主干；其他模式里不在主干上的连续几站：
    两头都接回已有车站 → 插在后一个接回点前面；只有前一个接点 → 接在末尾（终点支线）；
    只有后一个接点 → 放在最前面（起点支线）。支线在图上自成一段，换段处不连线。"""
    longest = max(len(p) for p, _ in patterns)
    main = max((x for x in patterns if len(x[0]) >= 0.8 * longest), key=lambda x: (x[1], len(x[0])))[0]
    order = list(main)
    for p, _ in sorted(patterns, key=lambda x: -x[1]):
        i = 0
        while i < len(p):
            if p[i] in order:
                i += 1
                continue
            j = i
            while j < len(p) and p[j] not in order:
                j += 1
            run = p[i:j]
            prev = p[i - 1] if i > 0 else None
            nxt = p[j] if j < len(p) else None
            if prev and nxt:
                k = order.index(nxt)
                order[k:k] = run
            elif prev:
                order += run
            else:
                order[0:0] = run
            i = j
    return order


def build(gtfs):
    feed = read(gtfs, 'feed_info.txt')[0]
    routes = {r['route_id']: r for r in read(gtfs, 'routes.txt')}
    stops = {s['stop_id']: s for s in read(gtfs, 'stops.txt')}
    parent = {sid: (s['parent_station'] or sid) for sid, s in stops.items()}
    want = {rid for v in LINES.values() for rid in v}
    trips = {t['trip_id']: t for t in read(gtfs, 'trips.txt') if t['route_id'] in want}
    st = defaultdict(list)
    for r in read(gtfs, 'stop_times.txt'):
        if r['trip_id'] in trips:
            st[r['trip_id']].append((int(r['stop_sequence']), parent[r['stop_id']], secs(r['departure_time'] or r['arrival_time'])))
    kb = json.load(open(os.path.join(ROOT, 'research', 'subway', 'data', 'stations', 'ny.json'), encoding='utf-8'))['st']

    index = []
    os.makedirs(OUT, exist_ok=True)
    for key, rids in LINES.items():
        geo = json.load(open(os.path.join(ROOT, 'research', 'subway', 'geo', key + '.json'), encoding='utf-8'))
        mine = [t for t in trips.values() if t['route_id'] in rids]
        seqs = {}
        for t in mine:
            s = sorted(st[t['trip_id']])
            seqs[t['trip_id']] = ([p for _, p, _ in s], [x for _, _, x in s])
        # 北行方向的停站模式（南行反过来），用来排纵轴
        pc = Counter()
        for t in mine:
            p = seqs[t['trip_id']][0]
            pc[tuple(p if t['direction_id'] == '0' else p[::-1])] += 1
        order = station_order([(list(p), c) for p, c in pc.items()])
        oi = {s: i for i, s in enumerate(order)}

        # 车站：GTFS 父站 → 车站知识库里同一条线上最近的车站（300 m 以内）；
        # 没有的话（这班车跑到了 OSM 线路关系没收的区段，例如深夜 A 线走慢车站）找全纽约最近的车站（150 m 以内）
        cands = [(sid, v) for sid, v in kb.items() if key in v['l']]
        sta = []
        for s in order:
            ll = (float(stops[s]['stop_lat']), float(stops[s]['stop_lon']))
            best = min(((hav(ll, v['ll']), sid, v['n']) for sid, v in cands), default=None)
            if not best or best[0] >= 300:
                best = min((hav(ll, v['ll']), sid, v['n']) for sid, v in kb.items())
                if best[0] >= 150:
                    best = None
            sta.append({'g': s, 'n': stops[s]['stop_name'], 'll': [round(ll[0], 6), round(ll[1], 6)],
                        'sid': best[1] if best else None, 'osm': best[2] if best else None})

        # 停站模式（行车方向上的车站序号）与班次
        pats, pidx = [], {}
        days = {d: {'0': [], '1': []} for d in DAYS}
        rlist = sorted(rids, key=lambda r: rids.index(r))
        for t in sorted(mine, key=lambda t: seqs[t['trip_id']][1][0]):
            p, ts = seqs[t['trip_id']]
            pk = tuple(oi[x] for x in p)
            if pk not in pidx:
                pidx[pk] = len(pats)
                pats.append(list(pk))
            d = next(k for k, v in DAYS.items() if v == t['service_id'])
            half = [round(x / 30) for x in ts]  # 半分钟为单位（GTFS 本身精确到 30 秒）
            days[d][t['direction_id']].append([pidx[pk], rlist.index(t['route_id']), half[0]] + [b - a for a, b in zip(half, half[1:])])

        # 运行图上要断开的地方：相邻两站在纵轴上隔着别的车站，而且没有任何一种停站模式同时经过这三处
        # （快车跳过慢车站不算，慢车会经过；跳到另一条支线才算）
        psets = [set(p) for p in pats]
        brk = set()
        for p in pats:
            for a, b in zip(p, p[1:]):
                lo, hi = min(a, b), max(a, b)
                if hi - lo > 1 and any(not any(lo in q and k in q and hi in q for q in psets) for k in range(lo + 1, hi)):
                    brk.add(f'{lo}-{hi}')

        # 汇总：首末车、各时段间隔（在班次最多的车站统计）
        def mins(tr):
            return tr[2] / 2

        busiest = Counter()
        for tr in days['weekday']['0'] + days['weekday']['1']:
            for i in pats[tr[0]]:
                busiest[i] += 1
        trunk = busiest.most_common(1)[0][0]

        def times_at(day, dk, si):
            out = []
            for tr in days[day][dk]:
                p, t = pats[tr[0]], tr[2]
                for k, i in enumerate(p):
                    if k:
                        t += tr[2 + k]
                    if i == si and k < len(p) - 1:
                        out.append(t / 2)
            return sorted(out)

        def median_gap(day, h0, h1):
            gaps = []
            for dk in ('0', '1'):
                ts = [x for x in times_at(day, dk, trunk) if h0 * 60 <= x < h1 * 60]
                gaps += [b - a for a, b in zip(ts, ts[1:])]
            return round(statistics.median(gaps), 1) if gaps else None

        all_first = min(mins(tr) for d in days.values() for v in d.values() for tr in v)
        heads = {dk: Counter(stops[pats_last]['stop_name'] for pats_last in
                             (order[pats[tr[0]][-1]] for tr in days['weekday'][dk])).most_common()
                 for dk in ('0', '1')}
        r0 = routes[rids[0]]
        out = {
            'key': key, 'label': geo['label'], 'city': 'New York', 'colour': '#' + (r0['route_color'] or '808183'),
            'routes': [{'id': r, 'short': routes[r]['route_short_name'], 'long': routes[r]['route_long_name'],
                        'desc': routes[r]['route_desc'], 'url': routes[r]['route_url']} for r in rlist],
            'stations': sta, 'pats': pats, 'trunk': trunk, 'brk': sorted(brk),
            'dirs': {dk: {**DIRS[dk], 'heads': [h for h, _ in heads[dk]]} for dk in ('0', '1')},
            'days': days,
            'source': {'name': 'MTA New York City Transit 官方静态 GTFS（NYC Subway）', 'url': FEED_URL, 'dev': DEV_URL,
                       'version': feed['feed_version'], 'valid': [feed['feed_start_date'], feed['feed_end_date']],
                       'licence': 'MTA 开发者数据使用条款（https://www.mta.info/developers/terms-and-conditions）'},
        }
        json.dump(out, open(os.path.join(OUT, key + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        n_tr = {d: sum(len(v) for v in days[d].values()) for d in DAYS}
        unmatched = [s['n'] for s in sta if not s['sid']]
        print(f'{key}: {len(sta)} 站, {len(pats)} 种停站模式, 班次 {n_tr}' + (f'；未对上车站知识库: {unmatched}' if unmatched else ''))
        last = max(mins(tr) + sum(tr[3:]) / 2 for d in days.values() for v in d.values() for tr in v)
        # 通宵：工作日排班里，一天 24 个小时每个小时都有车发出
        overnight = len({int(mins(tr) // 60) % 24 for tr in days['weekday']['0'] + days['weekday']['1']}) == 24
        index.append({
            'key': key, 'short': r0['route_short_name'], 'label': geo['label'], 'colour': out['colour'],
            'long': ' / '.join(routes[r]['route_long_name'] for r in rlist), 'routes': rlist,
            'stations': len(sta), 'ends': [stops[order[0]]['stop_name'], stops[order[-1]]['stop_name']],
            'heads': {dk: [h for h, _ in heads[dk][:3]] for dk in ('0', '1')},
            'trips': n_tr, 'h24': overnight, 'first': all_first, 'last': last,
            'trunk': stops[order[trunk]]['stop_name'],
            'gap': {'am_peak': median_gap('weekday', 7, 10), 'midday': median_gap('weekday', 11, 15),
                    'pm_peak': median_gap('weekday', 16, 19), 'night': median_gap('weekday', 1, 4),
                    'sat_midday': median_gap('saturday', 11, 15), 'sun_midday': median_gap('sunday', 11, 15)},
        })
    json.dump({'source': {'name': 'MTA 官方静态 GTFS', 'url': FEED_URL, 'dev': DEV_URL, 'version': feed['feed_version'],
                          'valid': [feed['feed_start_date'], feed['feed_end_date']]}, 'lines': index},
              open(os.path.join(OUT, 'ny-index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('ny-index:', len(index), '条线')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    build(sys.argv[1])
