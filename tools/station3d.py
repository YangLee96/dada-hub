"""车站结构示意（3D）数据：出入口、各线站台和上下层次，全部取自 OpenStreetMap。

用法: python3 tools/station3d.py bj <车站 id> [<车站 id> ...]
      python3 tools/station3d.py bj --all [--force]   # 全城车站；默认跳过已经有的，--force 全部重抓
输出: research/subway/data/station3d/<城市>.json（已有的车站保留，同名车站覆盖；每 20 个站存一次）

数据从哪里来（OSM 主 API，每次请求间隔 1 秒以上）：
  - 车站节点所在的 stop_area 关系（public_transport=stop_area）：成员里的地铁出入口（railway=subway_entrance）、
    站台（role=platform 的 way）、停车位置（role=stop 的 node）
  - 每条线的线路关系（route_master → route）里的停车位置，用来判断站台属于哪条线
  - 地面的街道不抓：页面上直接铺 OSM 地图瓦片
  - 站台的上下层次用 OSM 的 layer（没有时用 level）；这是相对顺序，不是深度。OSM 没标的写 null，页面上写「没标」
不估任何 OSM 没有的数字：出入口没有编号就是没有编号，站厅、通道的形状不画。
"""
import json
import math
import os
import re
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://api.openstreetmap.org/api/0.6'
UA = {'User-Agent': 'dada-lab-subway-research/1.0 (https://lab.dada.you/research/subway/)'}
_last = [0.0]


def get(path):
    for k in range(4):
        wait = 1.1 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(API + path, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.loads(r.read().decode('utf-8'))['elements']
        except Exception as e:  # 网络抖动：退避后重试
            if k == 3:
                raise
            print('  重试', path, e)
            time.sleep(8 * (k + 1))


def local(ll, c):
    """经纬度 → 以车站为原点的平面坐标（米，x 向东，y 向北）"""
    return [round((ll[1] - c[1]) * 111320 * math.cos(math.radians(c[0])), 1), round((ll[0] - c[0]) * 110540, 1)]


def bearing_cn(x, y):
    a = (math.degrees(math.atan2(x, y)) + 360) % 360
    return ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][int((a + 22.5) // 45) % 8]


def stop_lines(code, lines):
    """每条线的 OSM 线路关系里的停车位置 → 线路 key（每条线只请求两三次）"""
    out = {}
    for k in lines:
        g = os.path.join(ROOT, 'research', 'subway', 'geo', k + '.json')
        if not os.path.exists(g):
            continue
        rid = json.load(open(g, encoding='utf-8')).get('osm')
        if not rid:
            continue
        top = get(f'/relation/{rid}.json')[0]
        ids = [m['ref'] for m in top['members'] if m['type'] == 'relation'] if top['tags'].get('type') == 'route_master' else [rid]
        routes = get(f'/relations.json?relations={",".join(map(str, ids))}') if ids != [rid] else [top]
        for r in routes:
            for m in r['members']:
                if m['type'] == 'node' and m['role'].startswith('stop'):
                    out.setdefault(m['ref'], k)
    print('线路的停车位置', len(out))
    return out


def build(code, sid, st, lines, SL):
    s = st[sid]
    c = s['ll']
    print(sid, s['n'])
    # 1. 车站节点 / way 所在的 stop_area
    areas = {}
    for o in s['osm']:
        typ = {'n': 'node', 'w': 'way', 'r': 'relation'}[o[0]]
        for e in get(f'/{typ}/{o[1:]}/relations.json'):
            t = e.get('tags', {})
            if t.get('public_transport') == 'stop_area' and t.get('bus') != 'yes':
                areas[e['id']] = e
    if not areas:
        print('  OSM 里没有这个站的 stop_area，跳过')
        return None
    ent, plats, stops, seen, area_stops = {}, [], {}, set(), {}
    for rid in sorted(areas):
        full = get(f'/relation/{rid}/full.json')
        ix = {(e['type'], e['id']): e for e in full}
        rel = ix[('relation', rid)]
        for m in rel['members']:
            e = ix.get((m['type'], m['ref']))
            if not e:
                continue
            t = e.get('tags', {})
            if m['type'] == 'node' and t.get('railway') == 'subway_entrance':
                ref = (t.get('ref') or '').strip() or None
                if not ref and re.fullmatch(r'[A-Z]\d{0,2}', (t.get('name') or '').strip()):
                    ref = t['name'].strip()  # 编号只写在 name 里（例如国贸 E2）
                ent[e['id']] = {'osm': e['id'], 'ref': ref, 'name': t.get('name'), 'xy': local([e['lat'], e['lon']], c),
                                'wheelchair': t.get('wheelchair'), 'level': t.get('level')}
            elif m['role'] == 'stop' and m['type'] == 'node':
                stops[e['id']] = local([e['lat'], e['lon']], c)
                area_stops.setdefault(rid, set()).add(e['id'])
            elif m['role'] == 'platform' and m['type'] == 'way' and e['id'] not in seen:
                seen.add(e['id'])
                pts = [local([ix[('node', nd)]['lat'], ix[('node', nd)]['lon']], c) for nd in e['nodes'] if ('node', nd) in ix]
                lay = t.get('layer', t.get('level'))
                try:
                    lay = float(lay) if lay is not None else None
                except ValueError:
                    lay = None
                plats.append({'osm': e['id'], 'sa': rid, 'pts': pts, 'area': e['nodes'][0] == e['nodes'][-1] and len(e['nodes']) > 3,
                              'layer': lay, 'layer_tag': 'layer' if 'layer' in t else 'level' if 'level' in t else None,
                              'ref': t.get('ref'), 'name': t.get('name')})
    # 2. 停车位置 → 线路（来自线路关系）
    stop_line = {nid: SL[nid] for nid in stops if nid in SL and SL[nid] in s['l']}
    # 3. 站台 → 线路：stop_area 里的停车位置只属于一条线时就用这条线（西直门 2、4 号线的停车位置几乎重合，
    #    按距离会配错）；一个 stop_area 里有几条线时，用离站台最近的停车位置
    for p in plats:
        sl = {stop_line[x] for x in area_stops.get(p['sa'], ()) if x in stop_line}
        if len(sl) == 1:
            p['line'] = sl.pop()
            continue
        mx = sum(x for x, _ in p['pts']) / len(p['pts'])
        my = sum(y for _, y in p['pts']) / len(p['pts'])
        cand = sorted((math.hypot(sx - mx, sy - my), nid) for nid, (sx, sy) in stops.items() if nid in stop_line)
        p['line'] = stop_line[cand[0][1]] if cand and cand[0][0] < 150 else None
    plats = [p for p in plats if p['line']]
    for p in plats:
        del p['sa']
    E = sorted(ent.values(), key=lambda e: (e['ref'] is None, e['ref'] or '', e['osm']))
    for e in E:
        e['where'] = f"{bearing_cn(*e['xy'])}侧约 {round(math.hypot(*e['xy']), -1):.0f} 米"
    print(f'  出入口 {len(E)}（有编号 {sum(1 for e in E if e["ref"])}），站台 {len(plats)}')
    if not E and not plats:
        print('  stop_area 里没有出入口也没有站台，跳过')
        return None
    return {'n': s['n'], 'll': c, 'lines': [k for k in s['l'] if any(p['line'] == k for p in plats)],
            'stop_areas': sorted(areas), 'entrances': E, 'platforms': plats}


def main():
    args = sys.argv[1:]
    code = args[0]
    force, every = '--force' in args, '--all' in args
    D = json.load(open(os.path.join(ROOT, 'research', 'subway', 'data', 'stations', code + '.json'), encoding='utf-8'))
    out_dir = os.path.join(ROOT, 'research', 'subway', 'data', 'station3d')
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, code + '.json')
    out = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {'stations': {}}
    out['source'] = 'OpenStreetMap（© OpenStreetMap 贡献者，ODbL 1.0）：stop_area 关系里的地铁出入口和站台，线路关系里的停车位置'
    out.setdefault('skipped', {})
    sids = sorted(D['st']) if every else [a for a in args[1:] if not a.startswith('--')]
    if not force:
        sids = [x for x in sids if x not in out['stations'] and x not in out['skipped']]
    print(len(sids), '个车站要抓')
    SL = stop_lines(code, D['lines'])
    save = lambda: json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    for n, sid in enumerate(sids, 1):
        try:
            r = build(code, sid, D['st'], D['lines'], SL)
        except Exception as e:  # 单个站失败不影响其他站，下次运行会重试
            print('  失败', sid, e)
            continue
        if r:
            out['stations'][sid] = r
            out['skipped'].pop(sid, None)
        else:
            out['skipped'][sid] = D['st'][sid]['n']
        if n % 20 == 0:
            out['fetched'] = time.strftime('%Y-%m-%d'); save(); print(f'== 已存 {n}/{len(sids)}')
    out['fetched'] = time.strftime('%Y-%m-%d')
    save()
    print('写入', path, len(out['stations']), '个车站；OSM 里缺数据跳过', len(out['skipped']))


if __name__ == '__main__':
    main()
