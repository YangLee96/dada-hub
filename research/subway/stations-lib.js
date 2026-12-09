// ===== 车站知识库：搜索页和车站页共用的小工具 =====
window.ST = (function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 搜索用的规范化：全角转半角、去空格和标点、ヶ→ケ、去掉「站 / 駅 / station」
  // 繁体 / 日文新字体 → 简体（只收站名里常见的字），让「时代广场」能搜到「時報廣場」，「东新宿」能搜到「東新宿」
  const TRAD = '場廣広車號線東島灣湾橋園門頓爾蘭華聖羅倫維學館醫會國歐灘濱浜龍鐵鉄區寶達鄉進遠際機處長雲陽齊麗豐豊業樂楽莊葉萬薩藝衛觀許貝賓賽輪農邊郵鎮開關関隊雙頭馬魯鳥鹽麥黃黄點時報帶個來為歷運動員圖図書經経濟貿聯環綠緑紅藍駅銀蔵濃戸見両錦糸絲亀龜飯漢応應勝築鶯稲渋澀沢澤黒駒塚総總発發対對県縣営營鋼説読讀様樣曠灤嶺韓審寧鳳盧蘇賈陳張劉趙孫鄭謝馮鄧蕭楊範師塔臺台雞麵鍾鐘顧紀圓廠齒蘆蓮霧礦碼亞亜傳伝嚴厳實実壽寿藥薬雜雑舊旧選擇択戰戦舉挙櫻桜鶴鷹鳩鷺蠣鎌隣鄰驛軒輕軽嶋嶌條条窪溝澗瀨瀬濠竜樹層竇', SIMP = '场广广车号线东岛湾湾桥园门顿尔兰华圣罗伦维学馆医会国欧滩滨滨龙铁铁区宝达乡进远际机处长云阳齐丽丰丰业乐乐庄叶万萨艺卫观许贝宾赛轮农边邮镇开关关队双头马鲁鸟盐麦黄黄点时报带个来为历运动员图图书经经济贸联环绿绿红蓝站银藏浓户见两锦丝丝龟龟饭汉应应胜筑莺稻涩涩泽泽黑驹冢总总发发对对县县营营钢说读读样样旷滦岭韩审宁凤卢苏贾陈张刘赵孙郑谢冯邓萧杨范师塔台台鸡面钟钟顾纪圆厂齿芦莲雾矿码亚亚传传严严实实寿寿药药杂杂旧旧选择择战战举举樱樱鹤鹰鸠鹭蛎镰邻邻站轩轻轻岛岛条条洼沟涧濑濑濠龙树层窦';
  const T2S = Object.fromEntries([...TRAD].map((c, i) => [c, SIMP[i]]));
  const norm = s => String(s ?? '').normalize('NFKC').toLowerCase()
    .replace(/(\d+)(st|nd|rd|th)\b/g, '$1')
    .replace(/[ヶヵ]/g, c => (c === 'ヶ' ? 'ケ' : 'カ'))
    .replace(/[^\x00-\x7f]/g, c => T2S[c] || c)
    .replace(/[\s·・\-–—‐'’.,()（）「」]/g, '')
    .replace(/(station|站|駅|车站|車站)$/, '');
  // 线路短名：去掉城市 / 公司前缀
  const short = label => String(label)
    .replace(/^(北京|上海)地铁\s*/, '').replace(/^東京メトロ/, '').replace(/^NYC Subway\s*/, '').replace(/\s+line$/, '');
  // 太暗的线路色在深色背景上提亮
  function colour(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#c7c7cc';
    const n = parseInt(m[1], 16), L = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    return L < 0.22 ? '#d1d1d6' : '#' + m[1];
  }
  const badge = (label, hex) => `<span class="lb"><i style="background:${colour(hex)}"></i>${esc(short(label))}</span>`;
  const dist = m => (m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1) + ' km' : Math.round(m / 10) * 10 + ' m');
  const CITY_ORDER = ['bj', 'sh', 'tk', 'ny', 'ln'];
  const cityOf = id => id.split('-')[0];
  return { esc, norm, short, colour, badge, dist, CITY_ORDER, cityOf };
})();
