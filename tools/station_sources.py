#!/usr/bin/env python3
"""车站知识库的原始资料：OpenStreetMap 车站节点 + Wikidata 车站条目。

输出：
  research/subway/data/raw/osm-stations.json       各城全部地铁车站节点（名称、多语名、编号、Wikidata ID）
  research/subway/data/raw/wikidata-stations.json  这些车站的 Wikidata 资料（中英日名称、开通日期、车站编号）
用法：python3 tools/station_sources.py [--osm] [--wikidata] [城市 ...]   （不带参数 = 两个都跑、全部城市）
      指定城市时只重抓这些城市的车站节点，其他城市保留原有数据；Wikidata 只补抓还没有的条目。
数据：OSM © OpenStreetMap contributors（ODbL 1.0）；Wikidata（CC0）。
"""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'research', 'subway', 'data', 'raw')
UA = {'User-Agent': 'dada-lab-subway-research/1.0 (https://lab.dada.you/research/subway/)'}
OVERPASS = 'https://overpass-api.de/api/interpreter'
SPARQL = 'https://query.wikidata.org/sparql'

# 与 build_subway.FULL_CITIES 对应；bbox = 南, 西, 北, 东
CITIES = {
    '北京': (39.4, 115.7, 40.6, 117.2),
    '上海': (30.6, 120.8, 31.9, 122.1),
    '广州': (22.5, 112.9, 23.95, 114.1),
    '深圳': (22.43, 113.68, 22.87, 114.62),
    '成都': (30.25, 103.55, 31.05, 104.55),
    '杭州': (29.95, 119.6, 30.55, 120.75),
    '重庆': (29.2, 106.2, 29.95, 106.95),
    '武汉': (30.25, 113.95, 30.95, 114.75),
    '苏州': (31.05, 120.35, 31.6, 121.15),
    '西安': (34.05, 108.6, 34.5, 109.35),
    '南京': (31.55, 118.4, 32.45, 119.15),
    '长沙': (27.95, 112.75, 28.45, 113.3),
    '天津': (38.9, 116.95, 39.4, 117.8),
    '郑州': (34.45, 113.4, 34.95, 114.1),
    '东莞': (22.65, 113.5, 23.15, 114.25),
    '无锡': (31.35, 119.9, 31.95, 120.6),
    '宁波': (29.6, 121.2, 30.1, 121.95),
    '青岛': (35.9, 119.8, 36.6, 120.75),
    '合肥': (31.6, 116.95, 32.1, 117.55),
    '東京': (35.5, 139.4, 35.9, 140.1),
    'New York': (40.49, -74.27, 40.92, -73.68),
    'London': (51.38, -0.65, 51.75, 0.3),
}
# 只留对知识库有用的标签
KEEP = ('name', 'name:zh', 'name:zh-Hans', 'name:zh-Hant', 'name:en', 'name:ja', 'name:ja-Hira', 'name:ja-Latn',
        'name:zh-Latn-pinyin', 'alt_name', 'old_name', 'official_name', 'ref', 'ref:tokyometro', 'ref:toei',
        'network', 'operator', 'wikidata', 'start_date', 'opening_date', 'station', 'subway', 'railway', 'public_transport')


def post(url, data, accept='application/json'):
    for k in range(6):
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode(), headers={**UA, 'Accept': accept})
            with urllib.request.urlopen(req, timeout=300) as r:
                return json.load(r)
        except Exception as e:
            print('  retry', e, flush=True)
            time.sleep(20 * (k + 1))
    raise RuntimeError('failed ' + url)


def osm(only=None):
    path = os.path.join(RAW, 'osm-stations.json')
    out = json.load(open(path, encoding='utf-8'))['cities'] if only and os.path.exists(path) else {}
    for city, bb in CITIES.items():
        if only and city not in only:
            continue
        b = ','.join(map(str, bb))
        q = f'''[out:json][timeout:180];
(
  nwr["railway"="station"]["station"~"^(subway|monorail|light_rail)$"]({b});
  nwr["railway"="station"]["subway"="yes"]({b});
  nwr["public_transport"="station"]["subway"="yes"]({b});
);
out center tags;'''
        els = post(OVERPASS, {'data': q})['elements']
        rows = []
        for e in els:
            ll = (e.get('lat'), e.get('lon')) if e['type'] == 'node' else (e.get('center', {}).get('lat'), e.get('center', {}).get('lon'))
            if ll[0] is None:
                continue
            t = {k: v for k, v in e.get('tags', {}).items() if k in KEEP}
            rows.append({'id': f"{e['type'][0]}{e['id']}", 'll': [round(ll[0], 6), round(ll[1], 6)], 't': t})
        out[city] = sorted(rows, key=lambda r: r['id'])
        print(city, len(rows), flush=True)
        time.sleep(5)
    os.makedirs(RAW, exist_ok=True)
    out = {c: out[c] for c in CITIES if c in out}
    json.dump({'source': '© OpenStreetMap contributors (ODbL)', 'fetched': time.strftime('%Y-%m-%d'), 'cities': out},
              open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


def wikidata(incremental=False):
    src = json.load(open(os.path.join(RAW, 'osm-stations.json'), encoding='utf-8'))
    path = os.path.join(RAW, 'wikidata-stations.json')
    have = json.load(open(path, encoding='utf-8'))['items'] if incremental and os.path.exists(path) else {}
    qids = sorted({r['t']['wikidata'] for rows in src['cities'].values() for r in rows
                   if r['t'].get('wikidata', '').startswith('Q')} - set(have))
    print('wikidata ids', len(qids), flush=True)
    res = {}
    for i in range(0, len(qids), 200):
        chunk = qids[i:i + 200]
        q = '''SELECT ?s ?zh ?en ?ja ?opened ?code WHERE {
  VALUES ?s { %s }
  OPTIONAL { ?s rdfs:label ?zh FILTER(LANG(?zh) = "zh-hans" || LANG(?zh) = "zh-cn" || LANG(?zh) = "zh") }
  OPTIONAL { ?s rdfs:label ?en FILTER(LANG(?en) = "en") }
  OPTIONAL { ?s rdfs:label ?ja FILTER(LANG(?ja) = "ja") }
  OPTIONAL { ?s wdt:P1619 ?opened }
  OPTIONAL { ?s wdt:P296 ?code }
}''' % ' '.join('wd:' + x for x in chunk)
        rows = post(SPARQL, {'query': q, 'format': 'json'}, 'application/sparql-results+json')['results']['bindings']
        for r in rows:
            qid = r['s']['value'].rsplit('/', 1)[1]
            d = res.setdefault(qid, {'zh': set(), 'en': set(), 'ja': set(), 'opened': set(), 'code': set()})
            for k in d:
                if k in r:
                    v = r[k]['value']
                    d[k].add(v[:10] if k == 'opened' else v)
        print(f'  {min(i + 200, len(qids))}/{len(qids)}', flush=True)
        time.sleep(2)
    out = {**have, **{q: {k: sorted(v) for k, v in d.items() if v} for q, d in res.items()}}
    json.dump({'source': 'Wikidata (CC0)', 'fetched': time.strftime('%Y-%m-%d'), 'items': dict(sorted(out.items()))},
              open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    flags = {a for a in sys.argv[1:] if a.startswith('--')}
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not flags or '--osm' in flags:
        osm(only)
    if not flags or '--wikidata' in flags:
        wikidata(incremental=bool(only))
