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
    if S['topology'] == 'linear':
        return build_linear(key, S)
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


# ======================= 直线线路（有首末站） =======================
# 和环线同一套思路，区别在于每班车有自己的始发站和终点站：
#   - 参照站时刻表上的圆点 / 圆圈图例写明了「××站始发」「终点为××站」，没标的车次按全程车处理；
#   - 图例没写始发站的车次（例如清晨从中途车场出来的车），往回推到「早于该站官方首车」为止，
#     再退到最近一个能发车的站（官网首末车表里首车时间比上一站还早的站、首末站、图例里出现过的站）；
#   - 根本不经过参照站的车次（例如区间车的首班、深夜回段车），只能用官网首末车表里给出的那一班，
#     在 sources 的 extra 里逐条登记，时刻直接取首末车表。
TOL_FIRST = 2.5  # 分钟：推算时刻比官方首车早这么多以上，就认为这班车不是从更远处开来的


def parse_marked(rows):
    """'7: 25B 28 31Br' → [(分钟, 'Br'), ...]；24 点即次日 0 点"""
    out = []
    for line in rows.strip().splitlines():
        h, rest = line.split(':', 1)
        for tok in rest.split():
            out.append((int(h) * 60 + int(tok[:2]), tok[2:]))
    return out


def build_linear(key, S):
    FL = json.load(open(os.path.join(SRC, 'bjsubway-firstlast.json'), encoding='utf-8'))
    DI = json.load(open(os.path.join(SRC, 'bjsubway-distances.json'), encoding='utf-8'))
    KB = json.load(open(os.path.join(ROOT, 'research', 'subway', 'data', 'stations', 'bj.json'), encoding='utf-8'))['st']
    geo = json.load(open(os.path.join(ROOT, 'research', 'subway', 'geo', key + '.json'), encoding='utf-8'))
    fl_line = next(l for l in FL['lines'] if l['lineName'] == S['first_last']['line'])
    rows = fl_line['stations']
    r0 = rows[0]
    split = lambda x: [y for y in (x or '').split(',') if y]
    DK = {'0': 'up', '1': 'down'}  # 0 = 官网 up（车站序号增大的方向），1 = down
    dest = {dk: r0[pre + 'DestName'] for dk, pre in DK.items()}
    half = {dk: split(r0[pre + 'HalfDestName']) for dk, pre in DK.items()}

    # ---- 车站：官网首末车表的顺序；两个方向都没有首末车的中间站按「不停站」处理 ----
    all_names = [r['stationName'] for r in rows]
    skip = [r['stationName'] for k, r in enumerate(rows) if 0 < k < len(rows) - 1 and
            all(hm(r[p + t]) is None for p in ('up', 'down') for t in ('FirstTime', 'LastTime'))]
    names = [x for x in all_names if x not in skip]
    n = len(names)
    idx = {x: i for i, x in enumerate(names)}
    assert dest['0'] == names[-1] and dest['1'] == names[0], (dest, names[0], names[-1])
    flr = {r['stationName']: r for r in rows}
    off = {dk: [{'first': flr[x][pre + 'FirstTime'], 'last': flr[x][pre + 'LastTime'],
                 'half': split(flr[x][pre + 'HalfLastTime']) if half[dk] else []} for x in names] for dk, pre in DK.items()}

    # ---- 站间距离 ----
    D = S['distances']
    dmap = {frozenset((a, b)): d for a, b, d in DI['lines'][D['line']]}
    full = []
    for a, b in zip(all_names, all_names[1:]):
        k = frozenset((a, b))
        if k in dmap:
            full.append({'m': dmap[k], 'official': True})
        else:
            miss = D.get('missing', {}).get(f'{a}|{b}') or D.get('missing', {}).get(f'{b}|{a}')
            if not miss:
                raise SystemExit(f'{key}: 缺 {a}—{b} 的站间距离')
            full.append({'m': miss['value'], 'official': False, 'how': miss['how']})
    interval = []
    for a, b in zip(names, names[1:]):
        ia, ib = all_names.index(a), all_names.index(b)
        parts = full[ia:ib]
        it = {'m': sum(x['m'] for x in parts), 'official': all(x['official'] for x in parts)}
        if ib - ia > 1:
            it['via'] = all_names[ia + 1:ib]
        interval.append(it)

    # ---- 站间运行时间：运动学模型，再按官网全程末班车整体缩放（最小二乘） ----
    inter = {v['n'] for v in KB.values() if key in v['l'] and len(v['l']) >= 2}
    M = S['model']
    a, b, v = M['accel'], M['decel'], M['vmax_kmh'] / 3.6
    dwell = {x: (M['dwell_interchange_s'] if x in inter else M['dwell_s']) for x in names}
    raw = {'0': [run_time(it['m'], a, b, v) + dwell[names[i + 1]] for i, it in enumerate(interval)],
           '1': [run_time(it['m'], a, b, v) + dwell[names[i]] for i, it in enumerate(interval)]}
    seg, calib = {}, {}
    for dk in DK:
        order = list(range(n)) if dk == '0' else list(range(n - 1, -1, -1))
        xs, ys, cum = [], [], 0.0
        for k, i in enumerate(order):
            if k:
                cum += raw[dk][min(i, order[k - 1])]
            t = hm(off[dk][i]['last'])
            if t is not None:
                xs.append(cum); ys.append(t * 60)
        mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
        scale = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
        res = [(y - my) - scale * (x - mx) for x, y in zip(xs, ys)]
        seg[dk] = [round(r * scale, 1) for r in raw[dk]]
        calib[dk] = {'scale': round(scale, 4), 'points': len(xs), 'resid_max_s': round(max(abs(r) for r in res)),
                     'run_min': round(sum(seg[dk]) / 60, 1),
                     'last_train': [names[order[0]] if hm(off[dk][order[0]]['last']) is not None else names[order[1]], off[dk][order[0]]['last']]}

    nxt = lambda i, dk: i + 1 if dk == '0' else i - 1
    prv = lambda i, dk: i - 1 if dk == '0' else i + 1
    between = lambda i, j, dk: seg[dk][min(i, j)] / 60  # 相邻两站 i→j 的运行时间（分）

    # 能发车 / 终到的站：首末站、首车比上一站还早的站、图例里出现过的站
    starts = {dk: {0, n - 1} for dk in DK}
    for dk in DK:
        order = list(range(n)) if dk == '0' else list(range(n - 1, -1, -1))
        for k in range(1, len(order)):
            f, fp = hm(off[dk][order[k]]['first']), hm(off[dk][order[k - 1]]['first'])
            if f is not None and fp is not None and f < fp:
                starts[dk].add(order[k])
    tt_src = S['timetables']
    legends = [tt_src[dn][day]['legend'] for dn in DK.values() for day in ('weekday', 'weekend')] + [sp['legend'] for sp in S.get('supplements', [])]
    for lg in legends:
        for m in lg.values():
            for x in m.values():
                if x in idx:
                    starts['0'].add(idx[x]); starts['1'].add(idx[x])

    ref = idx[S['ref_station']]
    notes = []
    pos = lambda i, dk: i if dk == '0' else -i  # 沿行车方向的位置，越大越靠前

    def make(tr, dk):
        """按 tr 的锚点（某站的官方时刻）、始发 / 终点推出这班车经过的每一站"""
        ai, at = tr['ai'], tr['at']
        back, i, tt = [], ai, float(at)
        while i != tr['frm']:
            j = prv(i, dk)
            tt -= between(j, i, dk)
            f = hm(off[dk][j]['first'])
            if not tr['explicit'] and pos(j, dk) < pos(tr.get('keep', ai), dk) and f is not None and tt < f - TOL_FIRST:
                break
            back.append((j, tt)); i = j
        if i != tr['frm']:  # 退到最近一个能发车的站
            keep = max((k for k, (j, _) in enumerate(back) if j in starts[dk] and pos(j, dk) <= pos(tr.get('keep', ai), dk)), default=None)
            if keep is None:
                keep = len(back) - 1
                notes.append(f'{DK[dk]} {at // 60}:{at % 60:02d}（{names[ai]}）往回推不到能发车的站，停在 {names[back[-1][0]]}')
            back = back[:keep + 1]
        fwd, i, tt = [], ai, float(at)
        while i != tr['to']:
            j = nxt(i, dk)
            tt += between(i, j, dk)
            fwd.append((j, tt)); i = j
        pts = back[::-1] + [(ai, float(at))] + fwd
        # 其他车站官方时刻表对上的时刻（锚点）：锚点之间按推算运行时间的比例分摊差值，锚点以外整体平移
        an = sorted([(ai, float(at))] + [(s, t) for s, t in tr.get('anch', {}).items() if any(i == s for i, _ in pts)], key=lambda x: pos(x[0], dk))
        if len(an) > 1:
            m = {i: t for i, t in pts}
            ks = [(pos(s, dk), m[s], t - m[s]) for s, t in an]
            def corr(i, t):
                p = pos(i, dk)
                if p <= ks[0][0]:
                    return t + ks[0][2]
                if p >= ks[-1][0]:
                    return t + ks[-1][2]
                for (p0, m0, o0), (p1, m1, o1) in zip(ks, ks[1:]):
                    if p0 <= p <= p1:
                        return t + o0 + (o1 - o0) * (t - m0) / (m1 - m0)
            pts = [(i, corr(i, t)) for i, t in pts]
        tr['pts'] = pts

    def meaning(mk, legend):
        return {(k, v) for c in mk for k, v in legend[c].items()}

    def apply(tr, mk, legend, dk):
        for c in mk:
            lg = legend[c]
            if 'from' in lg:
                tr['frm'], tr['explicit'] = idx[lg['from']], True
            if 'to' in lg:
                tr['to'] = idx[lg['to']]

    def time_at(tr, si, dk):
        i, t = tr['ai'], float(tr['at'])
        while i != si:
            if pos(si, dk) > pos(i, dk):
                j = nxt(i, dk); t += between(i, j, dk)
            else:
                j = prv(i, dk); t -= between(j, i, dk)
            i = j
        return t

    def align(O, C, maxd=4.0, gap=3.5, pen=None):
        """两串按时间排好的车次一一对应（同一条线上列车不会互相超越，顺序不变）"""
        no, nc = len(O), len(C)
        INF = float('inf')
        dp = [[INF] * (nc + 1) for _ in range(no + 1)]
        bt = [[None] * (nc + 1) for _ in range(no + 1)]
        dp[0][0] = 0
        for i in range(no + 1):
            for j in range(nc + 1):
                v = dp[i][j]
                if v == INF:
                    continue
                if i < no and v + gap < dp[i + 1][j]:
                    dp[i + 1][j], bt[i + 1][j] = v + gap, (i, j)
                if j < nc and v + gap < dp[i][j + 1]:
                    dp[i][j + 1], bt[i][j + 1] = v + gap, (i, j)
                if i < no and j < nc:
                    d = abs(O[i] - C[j])
                    if d <= maxd and pen:
                        d += pen(i, j)
                    if d <= maxd + gap and v + d < dp[i + 1][j + 1]:
                        dp[i + 1][j + 1], bt[i + 1][j + 1] = v + d, (i, j)
        pairs, i, j = [], no, nc
        while i or j:
            pi, pj = bt[i][j]
            if pi == i - 1 and pj == j - 1:
                pairs.append((pi, pj))
            i, j = pi, pj
        return pairs[::-1]

    def align_off(O, C, pen):
        """先对齐一次（两张表共有的图例标记不一致的配对加罚分），再用前后 45 分钟内对上车次的中位差做局部偏差
        （模型对某一段的运行时间估短 / 估长），扣掉偏差再对齐一次。偏差接近半个发车间隔时，直接对齐会整段错开一班。"""
        pairs = align(O, C, pen=pen)
        ds = [(C[b], O[a] - C[b]) for a, b in pairs]
        loc = []
        for c in C:
            w = sorted(d for t, d in ds if abs(t - c) <= 45)
            loc.append(w[len(w) // 2] if w else 0.0)
        return align(O, [c + x for c, x in zip(C, loc)], pen=pen)

    trips, sup_stats = {}, []
    for day in ('weekday', 'weekend'):
        trips[day] = {}
        for dk, dn in DK.items():
            T = tt_src[dn][day]
            lst = []
            for t, mk in parse_marked(T['rows']):
                tr = {'ai': ref, 'at': t, 'frm': 0 if dk == '0' else n - 1, 'to': n - 1 if dk == '0' else 0, 'explicit': False, 'src': 'ref',
                      'mean': meaning(mk, T['legend'])}
                apply(tr, mk, T['legend'], dk)
                assert pos(tr['frm'], dk) <= pos(ref, dk) < pos(tr['to'], dk), (key, day, dn, t, mk)
                make(tr, dk)
                lst.append(tr)
            # ---- 补充站：别的车站的官网时刻表。对上的车次用它的始发 / 终点标记，对不上的补成新车次 ----
            for sp in S.get('supplements', []):
                if sp['dir'] != dn or sp['day'] != day:
                    continue
                si = idx[sp['station']]
                O = parse_marked(sp['rows'])
                cands = []
                for tr in lst:
                    f0 = tr['frm'] if tr['explicit'] else (0 if dk == '0' else n - 1)
                    if pos(f0, dk) <= pos(si, dk) < pos(tr['to'], dk):
                        cands.append((time_at(tr, si, dk), tr))
                cands.sort(key=lambda x: x[0])
                # 两张表的图例都能表达的含义（比如「土桥始发」）：一边有标记、一边没有，多半不是同一班车
                shared = {(k, v) for m in T['legend'].values() for k, v in m.items()} & {(k, v) for m in sp['legend'].values() for k, v in m.items()}
                om = [meaning(mk, sp['legend']) & shared for _, mk in O]
                cm = [tr.get('mean', set()) & shared for _, tr in cands]
                pairs = align_off([t for t, _ in O], [t for t, _ in cands], lambda i, j: 3.0 * len(om[i] ^ cm[j]))
                mo, mc = {a for a, _ in pairs}, {b for _, b in pairs}
                diffs = []
                for a, b in pairs:
                    t, mk = O[a]
                    tc, tr = cands[b]
                    diffs.append(tc - t)
                    if sp.get('role') == 'check':
                        continue
                    tr.setdefault('anch', {})[si] = float(t)
                    if mk:
                        apply(tr, mk, sp['legend'], dk)
                    if not tr['explicit'] and pos(si, dk) < pos(tr['ai'], dk):
                        tr['keep'] = si if pos(si, dk) < pos(tr.get('keep', tr['ai']), dk) else tr.get('keep', tr['ai'])
                    make(tr, dk)
                if os.environ.get('TT_DEBUG'):
                    hm2 = lambda x: f'{int(x) // 60}:{int(x) % 60:02d}' + ('.5' if x % 1 >= .25 else '')
                    print(f"  [{sp['station']} {dn} {day}] 官方有、推算没有:", [hm2(t) + mk for a, (t, mk) in enumerate(O) if a not in mo])
                    print(f"  [{sp['station']} {dn} {day}] 推算有、官方没有:", [hm2(tc) + f"(参照站{hm2(tr['at'])})" for b, (tc, tr) in enumerate(cands) if b not in mc and any(i == si for i, _ in tr['pts'][:-1])])
                    print(f"  [{sp['station']} {dn} {day}] 差 >1 分:", [(hm2(O[a][0]), round(cands[b][0] - O[a][0], 1)) for a, b in pairs if abs(cands[b][0] - O[a][0]) > 1])
                added, cut = 0, 0
                if sp.get('role') != 'check':
                    for b, (tc, tr) in enumerate(cands):
                        if b in mc or not any(i == si for i, _ in tr['pts'][:-1]):
                            continue
                        # 这一站的官方表里没有这班车：它在这一站之前就始发 / 终到了
                        if pos(si, dk) < pos(tr['ai'], dk):
                            cand = [j for j in starts[dk] if pos(si, dk) < pos(j, dk) <= pos(tr['ai'], dk)]
                            if cand:
                                tr['frm'], tr['explicit'] = min(cand, key=lambda j: pos(j, dk)), True
                        else:
                            cand = [j for j in starts[dk] if pos(tr['ai'], dk) < pos(j, dk) < pos(si, dk)]
                            if cand:
                                tr['to'] = max(cand, key=lambda j: pos(j, dk))
                        make(tr, dk); cut += 1
                    for a, (t, mk) in enumerate(O):
                        if a in mo:
                            continue
                        tr = {'ai': si, 'at': t, 'frm': 0 if dk == '0' else n - 1, 'to': n - 1 if dk == '0' else 0, 'explicit': False, 'src': 'sup', 'sup': sp['station']}
                        apply(tr, mk, sp['legend'], dk)
                        # 参照站的时刻表里没有这班车，所以它不经过参照站：始发 / 终点限制在参照站这一侧
                        if pos(si, dk) > pos(ref, dk) and pos(tr['frm'], dk) <= pos(ref, dk):
                            cand = [j for j in starts[dk] if pos(ref, dk) < pos(j, dk) <= pos(si, dk)]
                            if tr['explicit'] or not cand:
                                notes.append(f"{day} {dn} {sp['station']} {t // 60}:{t % 60:02d} 的始发站和参照站时刻表矛盾")
                            else:
                                tr['frm'], tr['explicit'] = min(cand, key=lambda j: pos(j, dk)), True
                        elif pos(si, dk) < pos(ref, dk) and pos(tr['to'], dk) >= pos(ref, dk):
                            cand = [j for j in starts[dk] if pos(si, dk) < pos(j, dk) < pos(ref, dk)]
                            if not cand:
                                notes.append(f"{day} {dn} {sp['station']} {t // 60}:{t % 60:02d} 的终点和参照站时刻表矛盾")
                            else:
                                tr['to'] = max(cand, key=lambda j: pos(j, dk))
                        make(tr, dk)
                        lst.append(tr); added += 1
                sup_stats.append({k: sp[k] for k in ('station', 'dir', 'day', 'image')} | {
                    'role': sp.get('role', 'add'), 'n_official': len(O), 'matched': len(pairs), 'added': added, 'cut': cut,
                    'mean_min': round(sum(diffs) / max(1, len(diffs)), 2), 'mae_min': round(sum(map(abs, diffs)) / max(1, len(diffs)), 2),
                    'max_min': round(max(map(abs, diffs), default=0), 1), 'within1': sum(abs(x) <= 1 for x in diffs)})
            trips[day][dk] = lst

    # ---- 不经过任何一张时刻表上的车站、只在官网首末车表里出现的车次 ----
    fl_cov = set()  # (方向, 车站, 列)：已经由 extra 车次直接取首末车表的格子，校验时跳过
    for x in S.get('extra', []):
        dk = '0' if x['dir'] == 'up' else '1'
        col = x['col']
        i, end = idx[x['from']], idx[x['to']]
        pts = []
        while True:
            o = off[dk][i]
            val = o['first'] if col == 'first' else o['last'] if col == 'last' else o['half'][half[dk].index(col.split(':')[1])]
            t = hm(val)
            if t is None:
                if i != end or not pts:
                    raise SystemExit(f'{key}: extra {x} 在 {names[i]} 没有官方时刻')
                t = pts[-1][1] + between(pts[-1][0], i, dk)
            pts.append((i, float(t)))
            fl_cov.add((dk, i, col))
            if i == end:
                break
            i = nxt(i, dk)
        for day in x.get('days', ['weekday', 'weekend']):
            trips[day][dk].append({'pts': pts, 'src': 'fl', 'note': x['note']})

    # ---- 校验：各站首车、末车（按终点）和官网首末车表比 ----
    def deps(day, dk, src=('ref', 'sup')):
        res = [[] for _ in range(n)]
        for tr in trips[day][dk]:
            if tr['src'] in src:
                for i, t in tr['pts'][:-1]:
                    res[i].append((t, tr['pts'][-1][0]))
        return res
    val, unmatched = {}, []
    for dk, dn in DK.items():
        dp = deps('weekday', dk)
        fs, ls = [], []
        for i in range(n):
            o = off[dk][i]
            f = hm(o['first'])
            if f is not None and dp[i] and (dk, i, 'first') not in fl_cov:
                d = min(t for t, _ in dp[i]) - f
                (fs.append(d) if abs(d) <= 6 else unmatched.append([dn, names[i], '首车', o['first'], round(d, 1)]))
            for hn, hv in [(dest[dk], o['last'])] + list(zip(half[dk], o['half'])):
                h = hm(hv)
                cand = [t for t, e in dp[i] if names[e] == hn]
                if h is None:
                    continue
                if not cand:
                    unmatched.append([dn, names[i], f'末车（终点{hn}）', hv, None]); continue
                d = max(cand) - h
                (ls.append(d) if abs(d) <= 6 else unmatched.append([dn, names[i], f'末车（终点{hn}）', hv, round(d, 1)]))
        val[dk] = {'first_mae_min': round(sum(map(abs, fs)) / max(1, len(fs)), 2), 'first_max_min': round(max(map(abs, fs), default=0), 1), 'n_first': len(fs),
                   'last_mae_min': round(sum(map(abs, ls)) / max(1, len(ls)), 2), 'last_max_min': round(max(map(abs, ls), default=0), 1), 'n_last': len(ls)}

    # ---- 输出：和纽约 GTFS 同一种「每班车」格式，schedule.html 直接画 ----
    kbn = {}
    for sid, s in KB.items():
        if key in s['l']:
            ln = s['ln'].get(key, s['n'])
            kbn[ln] = (sid, s)
            kbn.setdefault(ln.split('（')[0], (sid, s))  # 「木樨地（1号线）」这种带线名后缀的 OSM 名字
    geo_ll = {x['n']: x['ll'] for x in geo['stations']}
    stations = []
    for x in names:
        sid, s = kbn.get(x, (None, None))
        if not sid:
            notes.append(f'车站知识库里没有 {x}')
        stations.append({'n': x, 'll': geo_ll.get(x) or (s or {}).get('ll'), 'sid': sid, 'osm': x if x in geo_ll else None})
    pats, pidx, days = [], {}, {}
    for day in trips:
        days[day] = {}
        for dk in DK:
            out = []
            for tr in sorted(trips[day][dk], key=lambda tr: tr['pts'][0][1]):
                p = tuple(i for i, _ in tr['pts'])
                if p not in pidx:
                    pidx[p] = len(pats); pats.append(list(p))
                hh = [round(t * 2) for _, t in tr['pts']]
                out.append([pidx[p], ('ref', 'sup', 'fl').index(tr['src']), hh[0]] + [y - x for x, y in zip(hh, hh[1:])])
            days[day][dk] = out
    peak = []
    for dk in DK:
        ts = sorted(t for t, _ in parse_marked(tt_src[DK[dk]]['weekday']['rows']) if 420 <= t < 600)
        peak += [y - x for x, y in zip(ts, ts[1:])]
    out = {
        'key': key, 'format': 'trips', 'city': S['city'], 'label': geo['label'], 'line': S['line'],
        'colour': '#' + fl_line['lineRgbColor'], 'stations': stations, 'pats': pats, 'days': days,
        'trunk': ref, 'brk': [],
        'routes': [{'short': S['line'], 'long': S['ref_station'] + '站官方时刻表上的车次', 'kind': 'ref'},
                   {'short': S['line'], 'long': '补充站官方时刻表上、不经过' + S['ref_station'] + '站的车次', 'kind': 'sup'},
                   {'short': S['line'], 'long': '只在官网首末车表里出现的车次', 'kind': 'fl'}],
        'dirs': {dk: {'name': f'开往{dest[dk]}', 'heads': [dest[dk]] + half[dk], 'label': tt_src[DK[dk]]['label']} for dk in DK},
        'est': {
            'ref': S['ref_station'], 'off': off, 'dest': dest, 'half': half, 'skip': skip,
            'interval': interval, 'calib': calib, 'model': {k: M[k] for k in ('accel', 'decel', 'vmax_kmh')},
            'dwell': {'normal_s': M['dwell_s'], 'interchange_s': M['dwell_interchange_s']},
            'validation': val, 'unmatched': unmatched, 'supplements': sup_stats, 'peak_min': min(peak) if peak else None,
            'legend': {DK[dk]: {day: tt_src[DK[dk]][day]['legend'] for day in ('weekday', 'weekend')} for dk in DK},
            'images': {DK[dk]: {day: tt_src[DK[dk]][day]['image'] for day in ('weekday', 'weekend')} for dk in DK},
            'extra': S.get('extra', []), 'rejected': S.get('rejected', []), 'facts': S['facts'], 'pattern': S['pattern'],
            'sup_legend': [{k: sp[k] for k in ('station', 'dir', 'day') if k in sp} | {'text': sp.get('legend_text')} for sp in S.get('supplements', []) if sp.get('legend_text')],
            'sources': {'timetables': tt_src['source'], 'page_note': tt_src['page_note'], 'legend_note': tt_src['legend_note'],
                        'transcribed_by': tt_src['transcribed_by'], 'first_last': FL['source'], 'distances': DI['source'],
                        'accessed': S['accessed'], 'first_last_note': S.get('first_last', {}).get('note')}},
    }
    os.makedirs(OUT, exist_ok=True)
    json.dump(out, open(os.path.join(OUT, key + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(key, '全程运行（推算）:', {DK[d]: c['run_min'] for d, c in calib.items()}, '缩放:', {DK[d]: c['scale'] for d, c in calib.items()},
          '末班车拟合最大残差（秒）:', {DK[d]: c['resid_max_s'] for d, c in calib.items()})
    print('  车次:', {day: {DK[dk]: len(v) for dk, v in d.items()} for day, d in trips.items()}, ' 不停站:', skip or '无')
    print('  校验（分钟）:', {DK[d]: v for d, v in val.items()})
    for u in unmatched:
        print('  对不上:', u)
    for c in sup_stats:
        print('  补充站:', c)
    for x in notes:
        print('  注意:', x)


# 线路 key → 官网首末车表里的线路名
BJ_NAMES = {
    'cn-bj-1': '1号线八通线', 'cn-bj-2': '2号线', 'cn-bj-3': '3号线', 'cn-bj-4': '4号线大兴线', 'cn-bj-5': '5号线',
    'cn-bj-6': '6号线', 'cn-bj-7': '7号线', 'cn-bj-8': '8号线', 'cn-bj-9': '9号线', 'cn-bj-10': '10号线',
    'cn-bj-11': '11号线', 'cn-bj-12': '12号线', 'cn-bj-13': '13号线', 'cn-bj-14': '14号线', 'cn-bj-15': '15号线',
    'cn-bj-16': '16号线', 'cn-bj-17': '17号线', 'cn-bj-18': '18号线', 'cn-bj-19': '19号线', 'cn-bj-air': '首都机场线',
    'cn-bj-changping': '昌平线', 'cn-bj-fangshan': '房山线', 'cn-bj-pkx': '大兴机场线', 'cn-bj-s1': 'S1线',
    'cn-bj-yanfang': '燕房线', 'cn-bj-yizhuang': '亦庄线',
}
# 推算时刻表的状态：有输出文件 → 完成；这里登记「数据不全」的线路和原因
PARTIAL = {}
# 找不到官方车站时刻表、没法推算的线路
BLOCKED = {
    'cn-bj-4': '4 号线大兴线由京港地铁运营。北京地铁官网的车站时刻表图片库里找不到这条线（2026-12-10 抽查西单、西直门、海淀黄庄、北京南站等站，线名和方向的几种写法都不存在）。推算需要的参照站官方时刻表暂缺，所以先不做。',
}


def build_index():
    """北京线网总览页用的汇总：research/subway/data/timetable/bj-index.json（全部来自官网首末车表 + OSM 走向）"""
    FL = json.load(open(os.path.join(SRC, 'bjsubway-firstlast.json'), encoding='utf-8'))
    fl = {l['lineName']: l for l in FL['lines']}
    rows = []
    for key, nm in BJ_NAMES.items():
        geo = json.load(open(os.path.join(ROOT, 'research', 'subway', 'geo', key + '.json'), encoding='utf-8'))
        l = fl[nm]
        st = l['stations']
        r0 = st[0]
        firsts = [hm(x[k]) for x in st for k in ('upFirstTime', 'downFirstTime') if hm(x[k]) is not None]
        lasts = [hm(x[k]) for x in st for k in ('upLastTime', 'downLastTime') if hm(x[k]) is not None]
        half = sorted({h for k in ('upHalfDestName', 'downHalfDestName') for h in (r0[k] or '').split(',') if h})
        loop = any(s[0] == s[-1] for s in geo['seq'])
        tfile = os.path.join(OUT, key + '.json')
        tt = json.load(open(tfile, encoding='utf-8')) if os.path.exists(tfile) else None
        peak = None
        if tt and tt.get('format') == 'trips':
            peak = tt['est']['peak_min']
        elif tt:
            gaps = []
            for dk in tt['days']['weekday']:
                ts = sorted(x['t'] for x in tt['days']['weekday'][dk] if 420 <= x['t'] < 600)
                gaps += [b - a for a, b in zip(ts, ts[1:])]
            peak = min(gaps) if gaps else None
        rows.append({
            'key': key, 'name': nm, 'label': geo['label'], 'colour': '#' + l['lineRgbColor'],
            'stations': len(tt['stations']) if tt and tt.get('format') == 'trips' else len(st),  # 直线线路去掉不停站的车站
            'ends': [r0['downDestName'] or geo['seq'][0][0], r0['upDestName'] or geo['seq'][0][-1]], 'loop': loop, 'variants': len(geo['seq']),
            'first': min(firsts) if firsts else None, 'last': max(lasts) if lasts else None,
            'half': half, 'peak_min': peak, 'peak_src': f"{tt['est']['ref'] if tt.get('format') == 'trips' else '苏州街'}站官方时刻表（工作日 7–10 点相邻两班）" if peak else None,
            'page': 'schedule' if tt and tt.get('format') == 'trips' else 'line',
            'status': 'done' if tt else ('partial' if key in PARTIAL else 'blocked' if key in BLOCKED else 'todo'), 'status_note': PARTIAL.get(key) or BLOCKED.get(key)})
    out = {'source': FL['source'], 'accessed': FL['accessed'], 'lines': rows}
    os.makedirs(OUT, exist_ok=True)
    json.dump(out, open(os.path.join(OUT, 'bj-index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('bj-index:', sum(r['status'] == 'done' for r in rows), '/', len(rows), '条线完成')


if __name__ == '__main__':
    for k in sys.argv[1:] or ['cn-bj-10']:
        build(k)
    build_index()
