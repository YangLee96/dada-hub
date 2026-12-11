"""首页「此刻」小组件的数据：python3 tools/home_live.py → research/subway/data/home-live.json

只放小组件要用的东西，浏览器端按北京 / 纽约当地时间查表：
  bj_lines   北京各线的运营时段（首末车，来自北京地铁官网「首末车时间」，原样存在 tools/timetable/sources/）
  bj_trains  有推算时刻表的北京线路，每 5 分钟线上有几班车（推算）
  ny_trains  纽约地铁全部线路每 5 分钟线上有几班车（MTA 官方 GTFS）
  station    「今日车站」候选
时间都是「服务日」的分钟数，可以超过 24:00（凌晨的车属于前一天的服务日），数组覆盖 0:00–30:00。
"""
import glob, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUB = os.path.join(ROOT, 'research', 'subway')
TT = os.path.join(SUB, 'data', 'timetable')
STEP, SPAN = 5, 30 * 60
NB = SPAN // STEP


def mm(s):
    """官网时刻字段 → 分钟列表；有的站一格写了几个时刻（「22:33,23:05」），全部取出。"""
    out = []
    for h, m in re.findall(r'(\d{1,2})[:：](\d{2})', s or ''):
        h, m = int(h), int(m)
        out.append((h + 24 if h < 4 else h) * 60 + m)
    return out


def counts(spans):
    """[(起, 止)] → 每 5 分钟（取该档的中点）正在运行的车次数。"""
    arr = [0] * NB
    for a, b in spans:
        for k in range(NB):
            t = k * STEP + STEP / 2
            if a <= t < b:
                arr[k] += 1
    return arr


def trip_spans(T, day):
    """'trips' 格式（直线线路 / 纽约）：[模式, 交路, 起点时刻, 各站增量…]，单位半分钟。"""
    out = []
    for dk in T['days'][day]:
        for tr in T['days'][day][dk]:
            start = tr[2] / 2
            end = (tr[2] + sum(tr[3:3 + len(T['pats'][tr[0]]) - 1])) / 2
            out.append((start, end))
    return out


def loop_spans(T, day):
    """环线格式（10 号线）：t 是到参照站的时刻，b / f 是参照站前后各跑几段，seg 是每段秒数。"""
    ring, ref = T['ring'], T['ring'].index(T['ref'])
    n, out = len(ring), []
    for dk, trs in T['days'][day].items():
        seg = T['seg'][dk]
        fwd = T['dirs'][dk]['order'] == 'ring'
        for tr in trs:
            i, back = ref, 0.0
            for _ in range(tr['b']):
                i = (i - 1) % n if fwd else (i + 1) % n
                back += seg[i] / 60
            i, ahead = ref, 0.0
            for _ in range(tr['f']):
                ahead += seg[i] / 60
                i = (i + 1) % n if fwd else (i - 1) % n
            out.append((tr['t'] - back, tr['t'] + ahead))
    return out


def main():
    # 北京各线运营时段
    fl = json.load(open(os.path.join(ROOT, 'tools', 'timetable', 'sources', 'bjsubway-firstlast.json'), encoding='utf-8'))
    bj_lines = []
    for L in fl['lines']:
        firsts, lasts = [], []
        for s in L['stations']:
            firsts += mm(s.get('upFirstTime')) + mm(s.get('downFirstTime'))
            lasts += [x for k in ('upLastTime', 'downLastTime', 'upHalfLastTime', 'downHalfLastTime') for x in mm(s.get(k))]
        if firsts and lasts:
            bj_lines.append([L['lineName'], '#' + L.get('lineRgbColor', '888888'), min(firsts), max(lasts)])

    # 有推算时刻表的北京线路
    bj_trains = []
    for key in ('cn-bj-10', 'cn-bj-1', 'cn-bj-15'):
        p = os.path.join(TT, key + '.json')
        if not os.path.exists(p):
            continue
        T = json.load(open(p, encoding='utf-8'))
        spans = loop_spans if T.get('topology') == 'loop' else trip_spans
        page = 'line' if T.get('topology') == 'loop' else 'schedule'
        bj_trains.append({'key': key, 'name': T['line'], 'colour': T['colour'], 'page': page,
                          'days': {d: counts(spans(T, d)) for d in T['days']}})

    # 纽约全部线路合计
    ny = {}
    for p in sorted(glob.glob(os.path.join(TT, 'us-ny-*.json'))):
        T = json.load(open(p, encoding='utf-8'))
        for d in T['days']:
            c = counts(trip_spans(T, d))
            ny[d] = [a + b for a, b in zip(ny.get(d, [0] * NB), c)]

    # 今日车站候选：多线换乘的大站 + 好几座城市都有的同名站
    idx = json.load(open(os.path.join(SUB, 'data', 'stations', 'index.json'), encoding='utf-8'))
    cities = idx['cities']
    by_name = {}
    for sid, n, a, c, l in idx['st']:
        by_name.setdefault(n, set()).add(c)
    station = []
    for sid, n, a, c, l in idx['st']:
        others = sorted(by_name[n] - {c})
        if len(l) >= 4:
            station.append([sid, n, cities[c], f'{len(l)} 条线在这里交汇'])
        elif len(others) >= 2:
            station.append([sid, n, cities[c], f'{"、".join(cities[x] for x in others[:3])}也有一个「{n}」站'])

    out = {'step': STEP, 'bj_lines': bj_lines, 'bj_trains': bj_trains, 'ny_trains': ny, 'station': station,
           'note': '北京首末车来自北京地铁官网；北京线上车次为推算；纽约车次来自 MTA 官方 GTFS。不考虑节假日特殊安排。'}
    dst = os.path.join(SUB, 'data', 'home-live.json')
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('home-live.json', os.path.getsize(dst) // 1024, 'KB;', len(bj_lines), '条北京线路;',
          [x['key'] for x in bj_trains], '; 纽约', {d: max(v) for d, v in ny.items()}, '; 车站候选', len(station))


if __name__ == '__main__':
    main()
