# DADA.YOU 创意台

我在做的游戏、研究和学习笔记。

**在线访问：<https://lab.dada.you/>**

整站是纯静态页面，没有构建步骤和依赖，直接托管在 GitHub Pages 上。

## 地铁

**<https://lab.dada.you/research/subway/>**

一条地铁线可以是直线、环、Y 字，也可以是套着环的「6」字；有的站之间几百米，有的十几公里；有的车站同名却不是同一个站。这是一个只研究地铁本身的专题。

这个专题分两部分：**形态分析**把地铁线路的各种形态逐一拆开；**车站知识库**和**站间距全景**把 22 座城市的全部车站沉淀下来，随时可查。

- **15 种形态**，分成线路拓扑、区间、车站三类，例如分叉、快慢车、套索线（6 字形）、穿梭线、超短区间、有站不停、枢纽多站、同站分层
- 每种形态都有讲解、示意图和各国真实线路
- **61 个真实案例**，来自中国、日本、美国、英国，每个案例配一张真实线路地图。只收地铁，不收 JR、私铁、国铁等通勤铁路
- 线路走向和车站来自 OpenStreetMap，共 **290 条线路**；最短和最长站间距由脚本算出
- **站间距全景**：北京、上海、广州、深圳和 15 座新一线城市，加上东京、纽约、伦敦的全部地铁线路，各城市站距对比、分布和每条线的车站条形码
- **纽约线网**：MTA 官方排班数据（GTFS）里纽约地铁 25 条线的每一班车：运行图、各站发车时刻、逐小时间隔，工作日 / 周六 / 周日三套
- **车站知识库**：这 22 座城市约 5600 个地铁站，可用中文（简繁）、日文、英文搜索；每个站有经过的线路、前后站和站距、附近车站，以及这个站所在的线路形态

![地铁专题首页](docs/screenshots/subway.png)

![形态详情页：T4 分叉](docs/screenshots/form-t4.png)

![站间距全景：站间距分布](docs/screenshots/spacing.png)

## 其他内容

| 分类 | 内容 |
| --- | --- |
| 游戏 | [DADA.YOU ARCADE](https://game.dada.you/)：霓虹街机风的网页游戏厅，代码在 [YangLee96/Game](https://github.com/YangLee96/Game) |
| 研究 | 地铁（见上）；[公交](https://lab.dada.you/research/bus/)：北京、深圳公交线路图 |
| 学习 | 准备中 |

## 本地运行

```bash
python3 -m http.server 8765 --directory .
```

然后打开 <http://127.0.0.1:8765/>。数据脚本只用 Python 标准库，不需要额外安装。

## 目录结构

```
index.html              首页：分类 + 最近更新
game/ research/ study/  三个分类页（搜索 + 标签筛选）
research/subway/        地铁专题（每页顶部有子导航：概览 / 形态图鉴 / 车站知识库 / 站间距 / 北京线网 / 纽约线网）
  index.html            专题首页：车站搜索、四个入口、三分钟看懂（编号和常见词）、折叠的数据与方法
  forms.html            形态图鉴：15 种形态目录、国家 × 形态矩阵、动态图解
  form.html?id=T4       形态详情页（一个模板渲染全部形态）
  spacing.html          站间距全景：各城市站距对比、分布 + 线路条形码
  stations.html         车站知识库：搜索
  station.html?id=…     车站页（一个模板渲染全部车站）
  beijing.html          北京线网：26 条线一览；推算时刻表：环线 line.html?id=cn-bj-10，直线 schedule.html?id=cn-bj-15、cn-bj-1
  newyork.html          纽约线网：25 条线一览；schedule.html?id=us-ny-a 官方时刻表线路页
  data/timetable/       时刻表数据（脚本生成）：北京 tools/timetable/build.py，纽约 tools/timetable/gtfs_nyc.py
  data/forms.json       形态讲解与案例
  data/computed.json    脚本算出的最短 / 最长站间距案例
  data/spacing.json     站间距全景页的数据（脚本生成）
  data/stations/        车站知识库数据（脚本生成）：index.json 搜索用，<城市>.json 车站页用
  data/station3d/       车站结构示意（3D）的数据：出入口、各线站台和层次（tools/station3d.py 从 OSM 生成；知识库里的 22 座城市全部有）
  data/raw/             车站的 OSM 节点和 Wikidata 资料（tools/station_sources.py 抓取）；各线开通日期（tools/line_open.py）
  geo/<线路>.json       OSM 线路走向与车站（脚本生成）
  figures/              图解：页内播放的 HTML 动画 + 可下载的 GIF
tools/                  数据脚本：lines.json、osm_fetch.py、build_subway.py；tools/figures/ 是图解 GIF 的录制和编码脚本
data/content.js         内容登记表
assets/                 公共样式、页面脚本、背景动画、第三方库（vendor/）
```

## 新增内容

在 `data/content.js` 的 `ITEMS` 里加一条：

```js
{
  id: 'my-note', cat: 'study', status: 'live', date: '2026-12-10',
  title: '标题', sub: '副标题', desc: '一两句话介绍。',
  tags: ['标签A', '标签B'],
  href: 'study/my-note/'          // 站内路径，或 https:// 开头的外链
}
```

首页的统计数字、分类卡上的数量、「最近更新」和分类页列表都会自动更新。需要单独页面时，可以复制 `research/subway/index.html` 作为模板，注意调整 `data-root` 的层级。

## 给地铁专题加一个案例

1. **线路还没有数据**：在 `tools/lines.json` 里加一行 `"key": [OSM relation 编号, 显示名, 城市, 国家]`。编号可以在 Wikidata 线路条目的 P402 属性里找到。然后运行：

   ```bash
   python3 tools/osm_fetch.py key
   ```

   脚本直接请求 OpenStreetMap 官方 API，每次请求间隔至少 1 秒。

2. **写案例**：在 `research/subway/data/forms.json` 对应形态的 `cases` 里加一条，字段有 `lines`（要画的线路 key）、`focus`（地图要框住的站名，用 OSM 里的本地站名）、`mark`（高亮的站）和 `text`。

3. **校验并重算**：

   ```bash
   python3 tools/build_subway.py
   ```

   脚本会列出找不到的站名，并重新计算最短 / 最长站间距、站间距全景和车站知识库。

车站知识库用到的 OSM 车站节点和 Wikidata 资料单独抓取（Overpass API 和 Wikidata 查询服务），更新时先运行：

```bash
python3 tools/station_sources.py
```

车站在各条线上的开通日期另外查（Wikidata 车站条目「连接线路」的开始时间、按运营者拆开的子条目，例如秋葉原的日比谷线站 1962 年；整个车站条目常常记的是 JR 的日期），查完再重算：

```bash
python3 tools/line_open.py && python3 tools/build_subway.py
```

## 车站结构示意（3D）

车站页的「车站结构」一节：出入口（A1、B2…）和各线站台按真实坐标摆放，地面铺 OpenStreetMap 地图瓦片；上下只表示 OSM `layer` 标注的层次顺序（负数在地下，正数是高架），不是实际深度；站厅、通道没有公开数据，不画。数据来自 OSM 的 stop_area 关系（出入口、站台）和各线的线路关系（停车位置，用来判断站台属于哪条线）：

```bash
python3 tools/station3d.py bj --all            # 北京全部车站；已经抓过的跳过，中断后再运行会接着抓
python3 tools/station3d.py bj --all --force    # 全部重抓
python3 tools/station3d.py bj bj-n6617849503   # 只抓指定车站
python3 tools/station3d.py bj --renorm          # 不下载，按新规则重新整理已有数据里的出入口编号
python3 tools/station3d.py wh --near            # 缺数据的车站按距离补：250 米内离它最近的出入口、200 米内明确标了地铁的站台
```

出入口编号由 `normalize()` 整理：「C口」「C 出口」「Entrance C」都认成 C，「B1 (停用)」记成编号 B1 加说明「停用」，「垂梯」记成电梯；认不出编号就是没有编号，不猜。原始写法留在 `ref_osm`。标签放不下时页面只画点，完整列表在出入口表里。

脚本请求 OSM 主 API，每次间隔 1 秒以上，每 20 个站存一次。OSM 里没有 stop_area、或者 stop_area 里既没有出入口也没有站台的车站记在 `skipped` 里，车站页会说明。新城市要在 `stations-lib.js` 的 `STATION3D_CITIES` 里登记。

## 做 / 更新北京推算时刻表

每条线一个出处文件 `tools/timetable/sources/<key>.json`，里面是人工从北京地铁官网车站页「列车时刻表」图片转录的每班车（参照站，直线线路还可以加一两个补充站）、图例含义和图片地址。图片地址的格式是：

```
https://eos-beijing-2.cmecloud.cn/app-dtstatic/<线名>-<站名>站-<方向终点站>站方向-<工作日|双休日>.jpg
```

转录格式是每小时一行，`6: 02r 05 08 48Br`：两位分钟，后面的大写字母是实心圆点颜色（图例「列车终点站为某站」），小写字母是空心圈颜色（图例「某站始发空车」），字母含义写在 `legend` 里。然后：

```bash
python3 tools/timetable/build.py cn-bj-15     # 加 TT_DEBUG=1 列出补充站和参照站对不上的车次
```

脚本用官网首末车表（`bjsubway-firstlast.json`）和站间公里数（`bjsubway-distances.json`）推算其他车站，并打印和官网首末车的对比。补充站的车次先和参照站推出来的车次一一对齐（两张表共有的图例标记要一致），对上的用官方时刻校正，对不上的补成新车次或截短。和其他车站对不上、像是另一版运行图的表放进 `rejected`，写明原因。4 号线大兴线（京港地铁）在这个图片库里没有时刻表，记在 `build.py` 的 `BLOCKED` 里。

## 更新纽约时刻表

MTA 每个季度左右换一次排班。下载官方静态 GTFS（<https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip>，入口 <https://www.mta.info/developers>），解压到仓库外的任意目录，然后：

```bash
python3 tools/timetable/gtfs_nyc.py /path/to/gtfs_subway
```

压缩包不放进仓库。输出里会写明 GTFS 版本和适用日期。

## 更新公交线路（北京、深圳）

公交线路来自 OpenStreetMap。Overpass 在云端连不上，改用 OpenStreetMap France 的离线快照（北京用 `beijing-latest.osm.pbf`，深圳用广东省的 `guangdong-latest.osm.pbf`）：

```bash
curl -O https://download.openstreetmap.fr/extracts/asia/china/beijing-latest.osm.pbf
pip install osmium            # 只有这一步要第三方库
python3 tools/bus/pbf_extract.py beijing-latest.osm.pbf 北京市 /tmp/bj-bus-osm.json
python3 tools/bus/build.py /tmp/bj-bus-osm.json --city bj --snapshot 2026-12-21
```

`--snapshot` 写快照日期（同目录 `*.state.txt` 里的 timestamp）。新增城市：在 `build.py` 的 `OFFICIAL`、`CITY`、`GROUPS` 里加一项（编号分组只按写法分），复制一份城市页改 `data-city` 和几处城市名，再在 `hub.js` 的 `CITIES` 里登记。专题封面 `research/bus/cover.jpg` 由 `tools/figures/bus-cover.html` 截图生成（要从站点根目录起本地服务器），数据更新后要重截，封面上有数字。`pbf_extract.py` 输出的是 Overpass 格式，以后 Overpass 能用了也可以直接喂给 `build.py`。`build.py` 只用标准库，输出 `research/bus/data/<city>.json`（城市页用）和 `<city>-lite.json`（专题首页用，不带线路明细）；统计只用「走向可靠」的线，口径写在脚本开头；官方线路总数写在脚本的 `OFFICIAL` 里，换年份要手动改并附出处。PBF 和中间 JSON 都不放进仓库。

## 页面约定

- 每个页面都带 Content-Security-Policy，只允许加载本站自己的脚本、样式和图片；地图页额外放行 OpenStreetMap 瓦片和 Google 地图对照。
- 新增页面沿用现有页面的 `<head>`。脚本写成独立的 `.js` 文件，不要写内联 `<script>`，否则会被 CSP 拦截。
- 每个页面的 `<head>` 都带分享预览标签（`og:*`），图片在 `assets/og/`（1200×675）；新增页面照着加，图片地址要写完整网址。
- 文案只写有什么、怎么用，不写口号和自我介绍。
- 正文字号不小于 12px；手机上长页面优先折叠。
- 站点没有后端、数据库和登录，不收集任何用户数据。

## 数据来源与致谢

- **线路和车站数据**：© [OpenStreetMap](https://www.openstreetmap.org/copyright) 贡献者，按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 授权。`research/subway/geo/`、`research/subway/data/computed.json` 和 `research/bus/data/` 由这些数据整理和计算得出，同样按 ODbL 1.0 提供。
- **地图瓦片**：© OpenStreetMap 贡献者。
- **北京首末车、站间距离、车站时刻表**：[北京地铁官网](https://www.bjsubway.com/)；推算时刻表由这些官方数字推算得出，页面上标明「推算」。
- **纽约时刻表**：MTA New York City Transit 官方静态 GTFS，按 [MTA 开发者数据条款](https://www.mta.info/developers/terms-and-conditions) 使用。
- **线路编号查询**：[Wikidata](https://www.wikidata.org/)（CC0）。
- **地图库**：[Leaflet](https://leafletjs.com/) 1.9.4，BSD 2-Clause 许可，随附在 `assets/vendor/leaflet/`，许可证原文见同目录的 `LICENSE`。

## 许可证

除上面列出的第三方数据和库以外，本仓库的代码、文字和图解目前没有附开源许可证，版权归作者所有。如需转载或引用，请注明出处并附上原页面链接。
