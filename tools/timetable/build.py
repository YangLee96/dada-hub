"""推算时刻表：python3 tools/timetable/build.py cn-bj-10 [更多线路 key…]

输入：tools/timetable/sources/<key>.json（官方数字 + 出处）、bjsubway-firstlast.json、bjsubway-distances.json
输出：research/subway/data/timetable/<key>.json

做法（每一步都标明是官方还是推算）：
1. 站间运行时间：用官网站间距离按运动学模型推算（加减速、最高速度、停站时间），
   再整体缩放，使某一班官方末班车的首末站时间差对上（官网首末车表里同一班车在各站的时刻）。
2. 车次：参照站（例如苏州街）的官方列车时刻表逐班列出，带官方终点标记；
   其他车站的时刻 = 参照站时刻 ± 推算的站间运行时间。
3. 当天第一圈的车次往回推到它的始发位置：只保留不早于该站官方首车时间的部分。
4. 校验：把推算出的各站首车、各终点末班车和官网首末车表对比，误差写进输出文件。
只用标准库，结果可复现。
"""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'tools', 'timetable', 'sources')
OUT = os.path.join(ROOT, 'research', 'subway', 'data', 'timetable')


def hm(s):
    """'4:37' → 分钟；凌晨（0–3 点）按次日计，记成 24:xx 以后。"""
    if not s or '—' in s or '-' in s:
        return None
    h, m = s.split(':')
    h, m = int(h), int(m)
    return (h + 24 if h < 4 else h) * 60 + m


def parse_rows(rows):
    out = []
    for line in rows.strip().splitlines():
        h, rest = line.split(':', 1)
        for tok in rest.split():
            mark = tok[2:] or None
            out.append((int(h) * 60 + int(tok[:2]), mark))
    return out


def run_time(d, a, b, v):
    """距离 d 米、加速度 a、减速度 b、最高速度 v（m/s）下的最短运行时间（秒）。"""
    d_ab = v * v / (2 * a) + v * v / (2 * b)
    if d <= d_ab:
        vp = math.sqrt(2 * d * a * b / (a + b))
        return vp / a + vp / b
    return v / a + v / b + (d - d_ab) / v


def build(key):
    S = json.load(open(os.path.join(SRC, key + '.json'), encoding='utf-8'))
    FL = json.load(open(os.path.join(SRC, 'bjsubway-firstlast.json'), encoding='utf-8'))
    DI = json.load(open(os.path.join(SRC, 'bjsubway-distances.json'), encoding='utf-8'))
    ring = S['ring']
    n = len(ring)
    idx = {s: i for i, s in enumerate(ring)}

    # ---- 官方首末车（按方向） ----
    fl_line = next(l for l in FL['lines'] if l['lineName'] == S['first_last']['line'])
    fl = {r['stationName']: r for r in fl_line['stations']}
    official = {}
    for dk, pre in S['first_last']['dir_map'].items():
        r0 = fl_line['stations'][0]
        half_names = (r0[pre + 'HalfDestName'] or '').split(',') if r0[pre + 'HalfDestName'] else []
        official[dk] = {
            'dest': r0[pre + 'DestName'], 'half': half_names,
            'st': {s: {'first': fl[s][pre + 'FirstTime'], 'last': fl[s][pre + 'LastTime'],
                       'half': (fl[s][pre + 'HalfLastTime'] or '').split(',') if half_names else []} for s in ring}}

    # ---- 站间距离（官方；缺的用 sources 里写明的估计值） ----
    dist_line = DI['lines'][S['distances']['line']]
    dist = {frozenset((a, b)): d for a, b, d in dist_line}
    dist_src = {}
    for i in range(n):
        a, b = ring[i], ring[(i + 1) % n]
        k = frozenset((a, b))
        if k in dist:
            dist_src[i] = {'m': dist[k], 'official': True}
        else:
            miss = S['distances']['missing'].get(f'{a}|{b}') or S['distances']['missing'].get(f'{b}|{a}')
            if not miss:
                raise SystemExit(f'{key}: 缺 {a}—{b} 的站间距离')
            dist_src[i] = {'m': miss['value'], 'official': False, 'how': miss['how']}

    # ---- 换乘站（停站时间长一些）：车站知识库里经过 2 条及以上线路的站 ----
    st = json.load(open(os.path.join(ROOT, 'research', 'subway', 'data', 'stations', 'bj.json'), encoding='utf-8'))['st']
    inter = {v['n'] for v in st.values() if key in v['l'] and len(v['l']) >= 2}

    M = S['model']
    a, b, v = M['accel'], M['decel'], M['vmax_kmh'] / 3.6
    dwell = {s: (M['dwell_interchange_s'] if s in inter else M['dwell_s']) for s in ring}

    def step(i, dk):
        return (i + 1) % n if S['directions'][dk]['order'] == 'ring' else (i - 1) % n

    def back(i, dk):
        return (i - 1) % n if S['directions'][dk]['order'] == 'ring' else (i + 1) % n

    # 方向 dk 上从 ring[i] 发车到下一站发车的秒数（未缩放）
    def seg_raw(i, dk):
        j = step(i, dk)
        e = i if S['directions'][dk]['order'] == 'ring' else j  # dist_src 以 ring 顺序的区间编号
        return run_time(dist_src[e]['m'], a, b, v) + dwell[ring[j]]

    calib, seg = {}, {}
    for c in M['calibration']:
        dk = c['dir']
        col = 0  # 第一个分段终点
        t0 = hm(official[dk]['st'][c['from']]['half'][col])
        t1 = hm(official[dk]['st'][c['to']]['half'][col])
        i, k_raw = idx[c['from']], 0.0
        while ring[i] != c['to']:
            k_raw += seg_raw(i, dk)
            i = step(i, dk)
        scale = (t1 - t0) * 60 / k_raw
        seg[dk] = [round(seg_raw(i, dk) * scale, 1) for i in range(n)]
        calib[dk] = {'scale': round(scale, 4), 'official_min': t1 - t0, 'from': c['from'], 'to': c['to'],
                     'note': c['note'], 'loop_min': round(sum(seg[dk]) / 60, 1)}

    ref = idx[S['ref_station']]
    days = {}
    for day in ('weekday', 'weekend'):
        days[day] = {}
        for dk in S['directions']:
            T = S['timetables'][dk][day]
            ent = parse_rows(T['rows'])
            loop = sum(seg[dk]) / 60
            first_ref = ent[0][0]
            trains = []
            for t, mark in ent:
                term = T['legend'].get(mark) if mark else None
                # 往前：到终点（含）为止；没有终点标记就走满一圈回到参照站（下一圈是表里的另一班）
                fwd, i = 0, ref
                while True:
                    i = step(i, dk)
                    fwd += 1
                    if (term and ring[i] == term) or i == ref:
                        break
                # 往回：只有当天第一圈的车次（参照站之前没有同一列车的上一圈）
                bk = 0
                if t < first_ref + loop - 1:
                    i, tt = ref, float(t)
                    while bk < n - 1:
                        j = back(i, dk)
                        tt -= seg[dk][j] / 60
                        f = hm(official[dk]['st'][ring[j]]['first'])
                        if f is None or tt < f - 1.5:
                            break
                        bk += 1
                        i = j
                trains.append({'t': t, 'term': term, 'b': bk, 'f': fwd})
            days[day][dk] = trains

    # ---- 校验：各站首车、各终点的末班车 ----
    def times_at(dk, trains):
        res = {s: [] for s in ring}
        for tr in trains:
            i, tt = ref, float(tr['t'])
            res[ring[i]].append((tt, tr))
            for _ in range(tr['b']):
                i = back(i, dk)
                tt -= seg[dk][i] / 60
                res[ring[i]].append((tt, tr))
            i, tt = ref, float(tr['t'])
            for k in range(tr['f']):
                tt += seg[dk][i] / 60
                i = step(i, dk)
                if i == ref:
                    break
                res[ring[i]].append((tt, tr))
        return res

    val = {}
    for dk in S['directions']:
        at = times_at(dk, days['weekday'][dk])
        firsts, halves = [], []
        for s in ring:
            f = hm(official[dk]['st'][s]['first'])
            if f is not None and at[s]:
                firsts.append(min(x[0] for x in at[s]) - f)
            for hn, hv in zip(official[dk]['half'], official[dk]['st'][s]['half']):
                o = hm(hv)
                cand = [x[0] for x in at[s] if x[1]['term'] == hn]
                if o is not None and cand:
                    halves.append(max(cand) - o)
        val[dk] = {
            'first_train_mae_min': round(sum(abs(x) for x in firsts) / max(1, len(firsts)), 2),
            'first_train_max_min': round(max((abs(x) for x in firsts), default=0), 1),
            'last_by_terminus_mae_min': round(sum(abs(x) for x in halves) / max(1, len(halves)), 2),
            'last_by_terminus_max_min': round(max((abs(x) for x in halves), default=0), 1),
            'n_first': len(firsts), 'n_last': len(halves)}

    geo = json.load(open(os.path.join(ROOT, 'research', 'subway', 'geo', key + '.json'), encoding='utf-8'))
    stid = {}
    for sid, v in st.items():
        if key in v['l'] and v['n'] in idx:
            stid[v['n']] = sid
    out = {
        'key': key, 'line': S['line'], 'label': geo['label'], 'city': S['city'],
        'colour': '#' + fl_line['lineRgbColor'], 'stid': stid, 'topology': S['topology'], 'ring': ring, 'ref': S['ref_station'],
        'dirs': {dk: {k: d[k] for k in ('name', 'sense', 'official_label', 'order')} for dk, d in S['directions'].items()},
        'seg': seg, 'calib': calib,
        'interval': [{'m': dist_src[i]['m'], 'official': dist_src[i]['official']} for i in range(n)],
        'dwell': {'normal_s': M['dwell_s'], 'interchange_s': M['dwell_interchange_s'], 'interchange': sorted(inter)},
        'model': {k: M[k] for k in ('accel', 'decel', 'vmax_kmh')},
        'official': official, 'days': days, 'validation': val,
        'facts': S['facts'], 'timetable_src': {dk: {day: {'image': S['timetables'][dk][day]['image'], 'legend': S['timetables'][dk][day]['legend']}
                                                    for day in ('weekday', 'weekend')} for dk in S['directions']},
        'sources': {
            'timetables': S['timetables']['source'], 'page_note': S['timetables']['page_note'], 'legend_note': S['timetables']['legend_note'],
            'first_last': FL['source'], 'distances': DI['source'], 'accessed': S['accessed'],
            'sense': S['directions']['inner'].get('sense_source'), 'sense_note': S['directions']['inner'].get('sense_note')},
    }
    os.makedirs(OUT, exist_ok=True)
    json.dump(out, open(os.path.join(OUT, key + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(key, '环行一周（推算）:', {d: c['loop_min'] for d, c in calib.items()}, '缩放:', {d: c['scale'] for d, c in calib.items()})
    print('  车次:', {day: {dk: len(v) for dk, v in d.items()} for day, d in days.items()})
    print('  校验（分钟）:', val)


if __name__ == '__main__':
    for k in sys.argv[1:] or ['cn-bj-10']:
        build(k)
