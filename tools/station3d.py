"""车站结构示意（3D）数据：出入口、各线站台和上下层次，全部取自 OpenStreetMap。

用法: python3 tools/station3d.py bj <车站 id> [<车站 id> ...]
      python3 tools/station3d.py bj --all [--force]   # 全城车站；默认跳过已经有的，--force 全部重抓
      python3 tools/station3d.py bj --renorm          # 不下载，按 normalize() 重新整理已有数据里的出入口编号
      python3 tools/station3d.py wh --near            # 缺数据的车站按距离从周围补出入口和站台（每站一次小范围 map 请求）
输出: research/subway/data/station3d/<城市>.json（已有的车站保留，同名车站覆盖；每 40 个站存一次）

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


# ---- 出入口编号的写法整理：OSM 里同一种信息有很多写法（「C口」「C 出口」「Entrance C」「B1 (停用)」「垂梯」…） ----
FW = str.maketrans('ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺ０１２３４５６７８９；，（）', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789;,()')
CODE = r'(?:[A-Za-z]{1,2}\d{0,2}[a-z]?(?:-\d{1,2}|\(\d\))?|\d{1,2}[A-Za-z]?(?:-\d{1,2})?|[东南西北]\d{0,2}(?:\([东南西北]\))?)'
GATE = r'[\u3040-\u30ff\u4e00-\u9fff]{1,4}口\d{0,2}'  # 「東口」「中央口」「北口1」「河田口」本身就是出口名
STATUS = {'停用': '停用', '封闭': '封闭', '关闭': '封闭', '閉鎖中': '封闭', '閉鎖': '封闭', '在建': '在建', '未开通': '未开通', '未开放': '未开放', '仅垂梯': '只有垂直电梯', 'closed': '封闭'}
LIFT = re.compile(r'垂梯|垂直电梯|无障碍电梯|电梯|エレベーター|EV専用|^EV$|elevator|lift', re.I)

def normalize(ref, name):
    """OSM 出入口的 ref / name → (编号, 说明, 是否电梯)。只整理写法，不猜：认不出编号就是没有编号"""
    note, lift = [], False
    def status(s):
        for k, v in STATUS.items():
            if k.lower() in s.lower():
                note.append(v); s = re.sub(r'[\(（]?\s*' + k + r'\s*[\)）]?', '', s, flags=re.I)
        return s.strip()
    code = None
    r = (ref or '').translate(FW).strip()
    if r:
        r = status(r)
        if LIFT.search(r):
            lift = True; r = LIFT.sub('', r).strip()
        r = r.lstrip('=').strip()
        r = re.sub(r'\s+(North|South|East|West)$', '', r)            # 「北 North」
        parts = [p.strip() for p in re.split(r'[;,/、]', r) if p.strip()]
        if parts and all(re.fullmatch(CODE, p) for p in parts):
            code = '/'.join(p[0].upper() + p[1:] for p in parts)
        elif re.fullmatch(GATE, r):
            code = r
        elif re.fullmatch(r'[\u4e00-\u9fff]\d\([\u4e00-\u9fff]\)', r):  # 成都「东1（北）」
            code = r
    if not code and name:
        n = name.translate(FW).strip()
        if not note: status(n)
        if LIFT.search(n): lift = True
        pats = [r'(?:站|^|[\s\-(（])(' + CODE + r')\s*(?:号)?\s*(?:口|出口|出入口|入口)',
                r'^(?:Entrance|Exit|出口|入口)\s*(' + CODE + r')\b',
                r'(?:^|[\u4e00-\u9fff\s])([A-Z]\d{1,2}[a-z]?|[A-Z])$']  # 「花园桥D1」「Lanxinzhuang D」；不会把「86th St」认成 St
        for pat in pats:
            m = re.search(pat, n)
            if m:
                code = m.group(1); break
    return code, ('，'.join(dict.fromkeys(note)) or None), lift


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
        rids = json.load(open(g, encoding='utf-8')).get('osm')
        if not rids:
            continue
        for rid in (rids if isinstance(rids, list) else [rids]):  # 有的线由几个关系拼成（例如长沙）
            top = get(f'/relation/{rid}.json')[0]
            ids = [m['ref'] for m in top['members'] if m['type'] == 'relation'] if top['tags'].get('type') == 'route_master' else [rid]
            routes = get(f'/relations.json?relations={",".join(map(str, ids))}') if ids != [rid] else [top]
            for r in routes:
                for m in r['members']:
                    if m['type'] == 'node' and m['role'].startswith('stop'):
                        out.setdefault(m['ref'], k)
    print('线路的停车位置', len(out))
    return out


def tidy(en):
    """出入口：整理编号，记下「电梯」和状态（停用、在建…）；原始 OSM 写法留在 ref_osm"""
    code, note, lift = normalize(en.get('ref_osm'), en.get('name'))
    en['ref'] = code
    en['lift'] = bool(lift or en.pop('lift_tag', False)) or None
    en['note'] = note
    for k in ('lift', 'note'):
        if en[k] is None:
            del en[k]
    return en


def ent_key(e):
    """出入口排序：有编号的在前，按「字母 + 数字」自然顺序（A2 在 A10 前面）"""
    r = e.get('ref')
    if not r:
        return (1, [], e['osm'])
    return (0, [(0, int(x), '') if x.isdigit() else (1, 0, x) for x in re.findall(r'\d+|\D+', r)], e['osm'])


def renorm(code):
    """不重新下载：按现在的规则重新整理已抓数据里的出入口编号"""
    path = os.path.join(ROOT, 'research', 'subway', 'data', 'station3d', code + '.json')
    out = json.load(open(path, encoding='utf-8'))
    for s in out['stations'].values():
        for e in s['entrances']:
            if 'ref_osm' not in e:  # 旧数据：ref 是 OSM 原样（或之前从 name 里取的编号）
                e['ref_osm'] = e.get('ref')
            e.pop('lift', None); e.pop('note', None)
            tidy(e)
        s['entrances'].sort(key=ent_key)
    json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('整理', code, sum(len(s['entrances']) for s in out['stations'].values()), '个出入口')


def fetch_many(kind, ids):
    """批量取 node / way（每次 150 个）；某一批出错就拆成两半再试，删掉的元素跳过"""
    ids = sorted(set(ids)); out = {}
    def go(chunk):
        if not chunk:
            return
        try:
            for e in get(f'/{kind}s.json?{kind}s={",".join(map(str, chunk))}'):
                out[e['id']] = e
        except Exception:
            if len(chunk) == 1:
                return
            go(chunk[:len(chunk) // 2]); go(chunk[len(chunk) // 2:])
    for i in range(0, len(ids), 150):
        go(ids[i:i + 150])
    return out


def build_chunk(sids, st, SL):
    """一组车站：先逐站查 stop_area（返回的关系里已经带成员表），再把所有成员批量取回来，最后逐站拼"""
    areas_of, REL = {}, {}
    for sid in sids:
        areas = []
        for o in st[sid]['osm']:
            typ = {'n': 'node', 'w': 'way', 'r': 'relation'}[o[0]]
            for e in get(f'/{typ}/{o[1:]}/relations.json'):
                t = e.get('tags', {})
                if t.get('public_transport') == 'stop_area' and t.get('bus') != 'yes':
                    REL[e['id']] = e; areas.append(e['id'])
        areas_of[sid] = sorted(set(areas))
    node_ids = [m['ref'] for r in REL.values() for m in r['members'] if m['type'] == 'node']
    way_ids = [m['ref'] for r in REL.values() for m in r['members'] if m['type'] == 'way' and m['role'] == 'platform']
    N = fetch_many('node', node_ids)
    Wy = fetch_many('way', way_ids)
    N.update(fetch_many('node', [nd for w in Wy.values() for nd in w['nodes'] if nd not in N]))
    out = {}
    for sid in sids:
        s = st[sid]; c = s['ll']
        if not areas_of[sid]:
            out[sid] = None; continue
        ent, plats, stops, seen, area_stops = {}, [], {}, set(), {}
        for rid in areas_of[sid]:
            for m in REL[rid]['members']:
                e = (N if m['type'] == 'node' else Wy if m['type'] == 'way' else {}).get(m['ref'])
                if not e:
                    continue
                t = e.get('tags', {})
                if m['type'] == 'node' and t.get('railway') == 'subway_entrance':
                    en = {'osm': e['id'], 'ref_osm': (t.get('ref') or '').strip() or None, 'name': t.get('name'), 'xy': local([e['lat'], e['lon']], c),
                          'wheelchair': t.get('wheelchair'), 'level': t.get('level')}
                    if t.get('highway') == 'elevator' or t.get('elevator') == 'yes':
                        en['lift_tag'] = True
                    tidy(en)
                    ent[e['id']] = en
                elif m['type'] == 'node' and m['role'].startswith('stop'):
                    stops[e['id']] = local([e['lat'], e['lon']], c)
                    area_stops.setdefault(rid, set()).add(e['id'])
                elif m['type'] == 'way' and m['role'] == 'platform' and e['id'] not in seen:
                    seen.add(e['id'])
                    pts = [local([N[nd]['lat'], N[nd]['lon']], c) for nd in e['nodes'] if nd in N]
                    if len(pts) < 2:
                        continue
                    lay = t.get('layer', t.get('level'))
                    try:
                        lay = float(str(lay).split(';')[0]) if lay is not None else None
                    except ValueError:
                        lay = None
                    plats.append({'osm': e['id'], 'sa': rid, 'pts': pts, 'area': e['nodes'][0] == e['nodes'][-1] and len(e['nodes']) > 3,
                                  'layer': lay, 'layer_tag': 'layer' if 'layer' in t else 'level' if 'level' in t else None,
                                  'ref': t.get('ref'), 'name': t.get('name')})
        # 停车位置 → 线路（来自线路关系）；站台 → 线路：stop_area 里的停车位置只属于一条线时就用这条线
        # （西直门 2、4 号线的停车位置几乎重合，按距离会配错）；一个 stop_area 里有几条线时，用离站台最近的停车位置
        stop_line = {nid: SL[nid] for nid in stops if nid in SL and SL[nid] in s['l']}
        for p in plats:
            sl = {stop_line[x] for x in area_stops.get(p['sa'], ()) if x in stop_line}
            if len(sl) == 1:
                p['line'] = sl.pop(); continue
            mx = sum(x for x, _ in p['pts']) / len(p['pts']); my = sum(y for _, y in p['pts']) / len(p['pts'])
            cand = sorted((math.hypot(sx - mx, sy - my), nid) for nid, (sx, sy) in stops.items() if nid in stop_line)
            p['line'] = stop_line[cand[0][1]] if cand and cand[0][0] < 150 else None
        plats = [p for p in plats if p['line']]
        for p in plats:
            del p['sa']
        E = sorted(ent.values(), key=ent_key)
        for e in E:
            e['where'] = f"{bearing_cn(*e['xy'])}侧约 {round(math.hypot(*e['xy']), -1):.0f} 米"
        print(sid, s['n'], f'出入口 {len(E)}（有编号 {sum(1 for e in E if e["ref"])}），站台 {len(plats)}')
        out[sid] = None if not E and not plats else {
            'n': s['n'], 'll': c, 'lines': [k for k in s['l'] if any(p['line'] == k for p in plats)],
            'stop_areas': areas_of[sid], 'entrances': E, 'platforms': plats}
    return out


def near(code, D, out, SL, r_ent=250, r_plat=200, only=None):
    """补缺：stop_area 没挂车站点（或根本没有）的车站，按距离从车站周围取出入口和站台。
    每站一次 OSM map 请求（约 ±250 米的小范围）。出入口只归给离它最近的车站，免得把邻站的口算进来；
    站台的线路看离它最近、且属于本站线路的停车位置。按距离匹配的车站标 match = 'near'，页面上写明。"""
    st = D['st']
    pts = {k: v['ll'] for k, v in st.items()}
    dist = lambda a, b: math.hypot((a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])), (a[0] - b[0]) * 110540)
    todo = sorted(only or out['skipped'])
    print(code, '按距离补', len(todo), '个车站')
    for n, sid in enumerate(todo, 1):
        s = st[sid]; c = s['ll']
        dy, dx = 0.0026, 0.0026 / math.cos(math.radians(c[0]))
        try:
            E = get(f'/map.json?bbox={c[1] - dx:.5f},{c[0] - dy:.5f},{c[1] + dx:.5f},{c[0] + dy:.5f}')
        except Exception as e:
            print('  失败', sid, e); continue
        N = {e['id']: e for e in E if e['type'] == 'node'}
        ent = []
        for e in N.values():
            t = e.get('tags', {})
            if t.get('railway') != 'subway_entrance':
                continue
            ll = [e['lat'], e['lon']]
            if dist(ll, c) > r_ent:
                continue
            nearest = min(pts, key=lambda k: dist(ll, pts[k]))
            if nearest != sid:
                continue
            en = {'osm': e['id'], 'ref_osm': (t.get('ref') or '').strip() or None, 'name': t.get('name'), 'xy': local(ll, c),
                  'wheelchair': t.get('wheelchair'), 'level': t.get('level')}
            if t.get('highway') == 'elevator' or t.get('elevator') == 'yes':
                en['lift_tag'] = True
            ent.append(tidy(en))
        stops = {nid: local([N[nid]['lat'], N[nid]['lon']], c) for nid in N if nid in SL and SL[nid] in s['l']}
        plats = []
        for w in E:
            t = w.get('tags', {})
            if w['type'] != 'way' or not (t.get('railway') == 'platform' or t.get('public_transport') == 'platform'):
                continue
            if t.get('bus') == 'yes' or t.get('highway') == 'bus_stop':
                continue
            # 按距离找时只认明确标了地铁的站台：火车站旁边的国铁站台（train=yes 或什么都没标）会被误认成地铁站台
            # （武汉火车站、苏州火车站就是这样）。宁可少，不要错
            if t.get('train') == 'yes' or not any(t.get(k) == 'yes' for k in ('subway', 'light_rail', 'monorail')):
                continue
            pp = [local([N[nd]['lat'], N[nd]['lon']], c) for nd in w['nodes'] if nd in N]
            if len(pp) < 2:
                continue
            mx = sum(x for x, _ in pp) / len(pp); my = sum(y for _, y in pp) / len(pp)
            if math.hypot(mx, my) > r_plat:
                continue
            cand = sorted((math.hypot(sx - mx, sy - my), nid) for nid, (sx, sy) in stops.items())
            if not cand or cand[0][0] > 150:
                continue
            lay = t.get('layer', t.get('level'))
            try:
                lay = float(str(lay).split(';')[0]) if lay is not None else None
            except ValueError:
                lay = None
            plats.append({'osm': w['id'], 'pts': pp, 'area': w['nodes'][0] == w['nodes'][-1] and len(w['nodes']) > 3, 'layer': lay,
                          'layer_tag': 'layer' if 'layer' in t else 'level' if 'level' in t else None, 'ref': t.get('ref'), 'name': t.get('name'),
                          'line': SL[cand[0][1]]})
        for e in ent:
            e['where'] = f"{bearing_cn(*e['xy'])}侧约 {round(math.hypot(*e['xy']), -1):.0f} 米"
        ent.sort(key=ent_key)
        print(sid, s['n'], f'按距离：出入口 {len(ent)}，站台 {len(plats)}')
        if ent or plats:
            out['stations'][sid] = {'n': s['n'], 'll': c, 'lines': [k for k in s['l'] if any(p['line'] == k for p in plats)],
                                    'stop_areas': [], 'match': 'near', 'entrances': ent, 'platforms': plats}
            out['skipped'].pop(sid, None)
        else:
            out['skipped'][sid] = s['n']
        if n % 25 == 0:
            yield n


def main():
    args = sys.argv[1:]
    code = args[0]
    if '--renorm' in args:
        return renorm(code)
    if '--near' in args:
        D = json.load(open(os.path.join(ROOT, 'research', 'subway', 'data', 'stations', code + '.json'), encoding='utf-8'))
        path = os.path.join(ROOT, 'research', 'subway', 'data', 'station3d', code + '.json')
        out = json.load(open(path, encoding='utf-8'))
        SL = stop_lines(code, D['lines'])
        save = lambda: json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        only = [a for a in args[1:] if not a.startswith('--')]  # 可以只重算指定车站
        for sid in only:
            out['stations'].pop(sid, None); out['skipped'][sid] = D['st'][sid]['n']
        for n in near(code, D, out, SL, only=only or None):
            save(); print('== 已存', n)
        save()
        print('写入', path, len(out['stations']), '个车站；仍缺数据', len(out['skipped']))
        return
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
    print(code, len(sids), '个车站要抓')
    SL = stop_lines(code, D['lines'])
    save = lambda: json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    for i in range(0, len(sids), 40):  # 每 40 个站一组：成员批量取，取完存一次，中断后再运行会接着抓
        chunk = sids[i:i + 40]
        try:
            res = build_chunk(chunk, D['st'], SL)
        except Exception as e:  # 这一组失败不影响其他组，下次运行会重试
            print('  这一组失败', e)
            continue
        for sid, r in res.items():
            if r:
                out['stations'][sid] = r; out['skipped'].pop(sid, None)
            else:
                out['skipped'][sid] = D['st'][sid]['n']
        out['fetched'] = time.strftime('%Y-%m-%d'); save()
        print(f'== 已存 {min(i + 40, len(sids))}/{len(sids)}')
    out['fetched'] = time.strftime('%Y-%m-%d')
    save()
    print('写入', path, len(out['stations']), '个车站；OSM 里缺数据跳过', len(out['skipped']))


if __name__ == '__main__':
    main()
