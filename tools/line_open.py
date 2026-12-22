"""每个车站在每条线上的开通日期（Wikidata，CC0）。

用法: python3 tools/line_open.py
输出: research/subway/data/raw/wikidata-line-open.json，然后运行 python3 tools/build_subway.py 让车站页用上

为什么要单独查：Wikidata 的车站条目常常是整个车站（秋葉原駅 = JR 1890 年），地铁那一部分的开通日期记在别处：
  1. 车站条目「连接线路」（P81）声明上的「开始时间」（P580）限定符
  2. 按运营者拆开的子条目（P361 属于 / P527 包含），子条目自己有 P81 线路和 P1619 开通日期
    （例如 Q123329707「秋葉原站」= 东京地铁日比谷线，1962-05-31）
线路条目用 OSM 关系编号（P402）和本站的线路对上。只用 Wikidata 写明了线路的日期，不推算。
"""
import glob
import json
import os
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EP = 'https://query.wikidata.org/sparql'
UA = {'User-Agent': 'dada-lab-subway-research/1.0 (https://lab.dada.you/research/subway/)', 'Accept': 'application/sparql-results+json'}


def sparql(q):
    for k in range(4):
        try:
            req = urllib.request.Request(EP, data=urllib.parse.urlencode({'query': q}).encode(), headers=UA)
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.loads(r.read())['results']['bindings']
        except Exception as e:  # 查询服务偶尔超时 / 限流：退避重试
            if k == 3:
                raise
            print('  重试', e)
            time.sleep(15 * (k + 1))
        finally:
            time.sleep(1.5)


qid = lambda b, k: b[k]['value'].rsplit('/', 1)[-1]


def main():
    # 1. 本站的线路 → OSM 关系编号 → Wikidata 线路条目
    osm2key = {}
    for g in glob.glob(os.path.join(ROOT, 'research', 'subway', 'geo', '*.json')):
        d = json.load(open(g, encoding='utf-8'))
        for o in (d.get('osm') if isinstance(d.get('osm'), list) else [d.get('osm')]):
            if o:
                osm2key[str(o)] = d['key']
    lines = {}
    ids = sorted(osm2key)
    for i in range(0, len(ids), 200):
        vals = ' '.join(f'"{x}"' for x in ids[i:i + 200])
        for b in sparql(f'SELECT ?line ?osm WHERE {{ VALUES ?osm {{ {vals} }} ?line wdt:P402 ?osm }}'):
            lines[qid(b, 'line')] = osm2key[b['osm']['value']]
    print('线路对上 Wikidata', len(set(lines.values())), '/', len(set(osm2key.values())))

    # 2. 车站条目（知识库里每个车站的 Wikidata 编号）
    items = set()
    for f in glob.glob(os.path.join(ROOT, 'research', 'subway', 'data', 'stations', '*.json')):
        if f.endswith('index.json'):
            continue
        for s in json.load(open(f, encoding='utf-8'))['st'].values():
            items.update(s.get('wd') or [])
    items = sorted(items)
    print('车站条目', len(items))
    out = {}
    for i in range(0, len(items), 150):
        vals = ' '.join('wd:' + x for x in items[i:i + 150])
        q = f'''SELECT ?s ?line ?date WHERE {{
  VALUES ?s {{ {vals} }}
  {{ ?s p:P81 ?st . ?st ps:P81 ?line . ?st pq:P580 ?date }}
  UNION {{ ?part wdt:P361 ?s . ?part wdt:P81 ?line . ?part wdt:P1619 ?date }}
  UNION {{ ?s wdt:P527 ?part . ?part wdt:P81 ?line . ?part wdt:P1619 ?date }}
}}'''
        for b in sparql(q):
            ln = qid(b, 'line')
            if ln not in lines:
                continue
            d = b['date']['value'][:10]
            if d.startswith('-') or len(d) < 10:
                continue
            cur = out.setdefault(qid(b, 's'), {}).get(ln)
            if not cur or d < cur:  # 同一条线有几个日期时取最早的（首次开通）
                out[qid(b, 's')][ln] = d
        print(f'  {min(i + 150, len(items))}/{len(items)}，有日期的车站条目 {len(out)}')
    path = os.path.join(ROOT, 'research', 'subway', 'data', 'raw', 'wikidata-line-open.json')
    json.dump({'source': 'Wikidata (CC0)：车站条目 P81 的 P580 限定符；按运营者拆开的子条目（P361 / P527）的 P81 + P1619',
               'fetched': time.strftime('%Y-%m-%d'), 'lines': lines, 'items': out},
              open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=0, sort_keys=True)
    print('写入', path)


if __name__ == '__main__':
    main()
