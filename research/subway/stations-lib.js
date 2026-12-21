// ===== 车站知识库：搜索页和车站页共用的小工具 =====
window.ST = (function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 搜索用的规范化：全角转半角、去空格和标点、ヶ→ケ、去掉「站 / 駅 / station」
  // 繁体 / 日文新字体 → 简体（只收站名里常见的字，后半段由各站简繁别名对照整理），让「时报广场」能搜到「時報廣場」，「东新宿」能搜到「東新宿」
  const TRAD = '場廣広車號線東島灣湾橋園門頓爾蘭華聖羅倫維學館醫會國歐灘濱浜龍鐵鉄區寶達鄉進遠際機處長雲陽齊麗豐豊業樂楽莊葉萬薩藝衛觀許貝賓賽輪農邊郵鎮開關関隊雙頭馬魯鳥鹽麥黃黄點時報帶個來為歷運動員圖図書經経濟貿聯環綠緑紅藍駅銀蔵濃戸見両錦糸絲亀龜飯漢応應勝築鶯稲渋澀沢澤黒駒塚総總発發対對県縣営營鋼説読讀様樣曠灤嶺韓審寧鳳盧蘇賈陳張劉趙孫鄭謝馮鄧蕭楊範師塔臺台雞麵鍾鐘顧紀圓廠齒蘆蓮霧礦碼亞亜傳伝嚴厳實実壽寿藥薬雜雑舊旧選擇択戰戦舉挙櫻桜鶴鷹鳩鷺蠣鎌隣鄰驛軒輕軽嶋嶌條条窪溝澗瀨瀬濠竜樹層竇荘崗渓宮徳臨涇興郷壩観廟廈恵瀾僑魚風霊後栄児連囲強閻団貞義窯棗単済電誼陸辺愛暁飛沖閣頂潯橫瀝劇圍徑籬墳勁結釣務淵術鑼奧楡塢饒積歓軟仏鞏軍資円駝鵬戯閘創婁産楓権吳剣賢閔顓順匯澱嵐繍復涼濤猟韻講歩鵝蘿慶頃婦燈増帰識樓懷約曬購窓體將粵媽鴿籠', SIMP = '场广广车号线东岛湾湾桥园门顿尔兰华圣罗伦维学馆医会国欧滩滨滨龙铁铁区宝达乡进远际机处长云阳齐丽丰丰业乐乐庄叶万萨艺卫观许贝宾赛轮农边邮镇开关关队双头马鲁鸟盐麦黄黄点时报带个来为历运动员图图书经经济贸联环绿绿红蓝站银藏浓户见两锦丝丝龟龟饭汉应应胜筑莺稻涩涩泽泽黑驹冢总总发发对对县县营营钢说读读样样旷滦岭韩审宁凤卢苏贾陈张刘赵孙郑谢冯邓萧杨范师塔台台鸡面钟钟顾纪圆厂齿芦莲雾矿码亚亚传传严严实实寿寿药药杂杂旧旧选择择战战举举樱樱鹤鹰鸠鹭蛎镰邻邻站轩轻轻岛岛条条洼沟涧濑濑濠龙树层窦庄岗溪宫德临泾兴乡坝观庙厦惠澜侨鱼风灵后荣儿连围强阎团贞义窑枣单济电谊陆边爱晓飞冲阁顶浔横沥剧围径篱坟劲结钓务渊术锣奥榆坞饶积欢软佛巩军资圆驼鹏戏闸创娄产枫权吴剑贤闵颛顺汇淀岚绣复凉涛猎韵讲步鹅萝庆顷妇灯增归识楼怀约晒购窗体将粤妈鸽笼';
  const T2S = Object.fromEntries([...TRAD].map((c, i) => [c, SIMP[i]]));
  const norm = s => String(s ?? '').normalize('NFKC').toLowerCase()
    .replace(/(\d+)(st|nd|rd|th)\b/g, '$1')
    .replace(/[ヶヵ]/g, c => (c === 'ヶ' ? 'ケ' : 'カ'))
    .replace(/[^\x00-\x7f]/g, c => T2S[c] || c)
    .replace(/[\s·・\-–—‐'’.,()（）「」]/g, '')
    .replace(/(station|站|駅|车站|車站)$/, '');
  // 线路短名：去掉城市 / 公司前缀
  const short = label => String(label)
    .replace(/^[\u4e00-\u9fff]{2}(地铁|轨道交通)\s*/, '').replace(/^東京メトロ/, '').replace(/^NYC Subway\s*/, '').replace(/\s+line$/, '');
  // 太暗的线路色在深色背景上提亮：往白色里掺，保留色相（5 号线的紫红还是紫红，不变成灰色）
  function colour(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#c7c7cc';
    const n = parseInt(m[1], 16), c = [n >> 16, (n >> 8) & 255, n & 255];
    const lum = v => (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255;
    if (lum(c) >= 0.22) return '#' + m[1];
    let t = 0, v = c;
    while (lum(v) < 0.4 && t < 0.9) { t += 0.05; v = c.map(x => Math.round(x + (255 - x) * t)); }
    return '#' + v.map(x => x.toString(16).padStart(2, '0')).join('');
  }
  const badge = (label, hex) => `<span class="lb"><i style="background:${colour(hex)}"></i>${esc(short(label))}</span>`;
  const dist = m => (m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1) + ' km' : Math.round(m / 10) * 10 + ' m');
  // 显示用的别名：繁简写法只留一个（优先简体），和站名本身相同的不重复显示
  function aliases(name, list) {
    const seen = new Map([[norm(name), null]]);
    list.forEach(a => {
      const k = norm(a);
      if (!seen.has(k)) seen.set(k, a);
      else if (seen.get(k) && [...a].every(c => !T2S[c])) seen.set(k, a);
    });
    return [...seen.values()].filter(Boolean);
  }
  // 按文字分语言显示别名（车站页头部、搜索结果卡片用；搜索匹配仍然用全部别名）：
  //   含假名 → 日文（全是平假名 → 读音）；有汉字没有假名 → 中文；拉丁字母 → 英文。
  //   每种语言最多一个；中文优先简体写法，没有就用 T2S 转成简体；
  //   和站名本身同一种文字的别名不显示（多半是拼写变体，或换乘枢纽里各个组成站的名字）。
  const MAIN_LANG = { tk: 'ja', ny: 'en', ln: 'en' };  // 其余（国内各城）都是中文
  const LANG_NAME = { zh: '中文', ja: '日文', kana: '读音', en: '英文' };
  function langOf(a) {
    if (/[぀-ヿ]/.test(a)) return /^[぀-ゟ\s・ー\-–()（）0-9]+$/.test(a) ? 'kana' : 'ja';
    if (/[㐀-鿿]/.test(a)) return 'zh';
    if (/[A-Za-z]/.test(a)) return 'en';
    return '';
  }
  function langAliases(name, list, city) {
    const main = MAIN_LANG[city] || (city ? 'zh' : langOf(name)), nk = norm(name), by = {};
    (list || []).forEach(a => {
      const g = langOf(a);
      if (!g || g === main || (g === 'zh' && main === 'ja' && norm(a) === nk)) return;
      (by[g] = by[g] || []).push(a);
    });
    const out = [];
    ['zh', 'ja', 'kana', 'en'].forEach(g => {
      const arr = by[g];
      if (!arr) return;
      let t = arr[0];
      if (g === 'zh') t = arr.find(a => [...a].every(c => !T2S[c] || T2S[c] === c)) || [...arr[0]].map(c => T2S[c] || c).join('');
      out.push({ lang: g, name: LANG_NAME[g], text: t });
    });
    return out;
  }
  // max：卡片里每个别名最多显示的字数，超出用省略号（完整写法仍在车站页）
  const aliasHTML = (name, list, city, max) => langAliases(name, list, city)
    .map(x => `<span class="al"><em>${x.name}</em>${esc(max && [...x.text].length > max ? [...x.text].slice(0, max - 1).join('') + '…' : x.text)}</span>`).join('');
  const CITY_ORDER = ['bj', 'sh', 'gz', 'sz', 'cd', 'hz', 'cq', 'wh', 'su', 'xa', 'nj', 'cs', 'tj', 'zz', 'dg', 'wx', 'nb', 'qd', 'hf', 'tk', 'ny', 'ln'];
  const cityOf = id => id.split('-')[0];
  // 已有推算时刻表的北京线路和它所在的页面：环线在 line.html，直线在 schedule.html；北京其他线路的线路页先只有走向
  const TIMETABLE = { 'cn-bj-10': 'line', 'cn-bj-15': 'schedule', 'cn-bj-1': 'schedule' };
  // 有车站结构示意（data/station3d/<城市>.json）的城市
  const STATION3D_CITIES = ['bj', 'sh', 'gz', 'sz', 'cd', 'hz', 'cq', 'wh', 'su', 'xa', 'nj', 'cs', 'tj', 'zz', 'dg', 'wx', 'nb', 'qd', 'hf', 'tk', 'ny', 'ln'];
  return { esc, norm, short, colour, badge, dist, aliases, langAliases, aliasHTML, CITY_ORDER, cityOf, TIMETABLE, STATION3D_CITIES };
})();
