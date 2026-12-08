# DADA.YOU 创意台

纯静态站点：没有构建步骤、没有依赖，和 game.dada.you 一样可以直接放到 GitHub Pages。

## 目录

```
index.html              首页：分类 + 最近更新
game/ research/ study/  三个分类页（搜索 + 标签筛选）
research/subway/        专题：地铁形态研究
  index.html            专题首页：形态目录、国家 × 形态矩阵、动态图解、数据与方法
  form.html?id=T4       形态详情页（一个模板渲染全部形态）：讲解 + 各国真实案例 + 地图
  data/forms.json       形态讲解与案例（改内容只改这里）
  data/computed.json    由脚本算出的最短 / 最长站间距案例
  geo/<线路>.json       OSM 线路走向与车站（脚本生成）
  figures/              5 张图解：自包含 HTML（页内播放）+ 4K GIF（下载）
tools/                  数据脚本：lines.json（线路 → OSM 编号）、osm_fetch.py、build_subway.py
data/content.js         内容登记表：新增内容只改这里
assets/                 公共样式（site.css）、页面脚本（site.js）、磁力波纹背景（field.js）、图标
404.html                GitHub Pages 的 404 页
```

## 新增一条内容

在 `data/content.js` 的 `ITEMS` 里加一条：

```js
{
  id: 'my-note', cat: 'study', status: 'live', date: '2026-12-10',
  title: '标题', sub: '副标题', desc: '一两句话介绍。',
  tags: ['标签A', '标签B'],
  href: 'study/my-note/'          // 站内路径，或 https:// 开头的外链
}
```

首页的数字、分类卡上的数量、「最近更新」和分类页的列表都会自动更新。
需要单独页面时，复制 `research/subway/index.html` 作为模板（注意改 `data-root` 的层级）。

## 本地预览

```bash
python3 -m http.server 8765 --directory .
```

然后打开 http://127.0.0.1:8765/

## 部署到 GitHub Pages（lab.dada.you）

线上地址：**https://lab.dada.you/**。仓库根目录的 `CNAME` 文件已写好 `lab.dada.you`。
game.dada.you 在 GitHub 账号 `yanglee96` 下，DNS 托管在 Cloudflare，创意台沿用同一套。

1. 在 GitHub 新建空仓库 `yanglee96/dada-hub`（不要勾选自动生成 README）。
2. 在本目录推送：
   ```bash
   git init -b main
   git add -A
   git commit -m "DADA.YOU 创意台第一版"
   git remote add origin https://github.com/yanglee96/dada-hub.git
   git push -u origin main
   ```
3. 仓库 Settings → Pages → Source 选 `Deploy from a branch`，分支 `main`、目录 `/ (root)`；Custom domain 填 `lab.dada.you`。
4. Cloudflare → dada.you → DNS 新增记录：
   - 类型 `CNAME`，名称 `lab`，目标 `yanglee96.github.io`
   - 代理状态选 **仅 DNS（灰色云朵）**，否则 GitHub 无法签发 HTTPS 证书
5. 几分钟后证书签发完成，回到 Pages 勾选 Enforce HTTPS。

game.dada.you 是另一个仓库，不受影响。

## 安全

- 每个页面都带 Content-Security-Policy：只允许加载本站自己的脚本、样式、图片和 iframe，禁止内联脚本、外部脚本和表单提交。新增页面时沿用 `index.html` 的 `<head>`；需要的脚本放成独立 .js 文件，不要写内联 `<script>`。
- 站点是纯静态文件，没有后端、数据库和登录，不存任何用户数据。
- 仓库里不要提交密钥、token 或 .env 文件：仓库是公开的。

## 地铁形态研究：怎么加一个案例

1. 线路还没有数据：在 `tools/lines.json` 里加一行 `"key": [OSM relation 编号, 显示名, 城市, 国家]`，
   编号可在 Wikidata 线路条目的 P402 属性里找到，然后运行 `python3 tools/osm_fetch.py key`。
2. 在 `research/subway/data/forms.json` 对应形态的 `cases` 里加一条：
   `lines`（要画的线路 key）、`focus`（地图要框住的站名，用 OSM 里的本地站名）、`mark`（高亮的站）、`text`。
3. 运行 `python3 tools/build_subway.py`：它会列出找不到的站名，并重算最短 / 最长站间距。
