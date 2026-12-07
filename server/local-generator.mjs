/**
 * 离线脚本解析器（无 agent 时的保底方案）
 * 规则化地从中日文剧本中抽取"人物 / 事件 / 地点 / 势力 / 器物 / 概念"，
 * 并生成一份结构正确的分镜，保证在没有任何 API 的情况下也能立刻看到成片。
 * 它也是 agent 输出的对照基线：生成结果永远要过同一套校验。
 */

const PERSON_HINTS = /(曹操|刘备|孙权|诸葛亮|周瑜|关羽|张飞|赵云|司马懿|吕布|董卓|袁绍|韩信|项羽|刘邦|项羽|嬴政|秦始皇|汉武帝|卫青|霍去病|张骞|王昭君|杨玉环|武则天|李世民|李隆基|安禄山|郭子仪|李白|杜甫|岳飞|韩世忠|完颜宗弼|成吉思汗|忽必烈|朱元璋|刘伯温|徐达|常遇春|张居正|戚继光|郑和|王阳明|李自成|吴三桂|康熙|乾隆|林则徐|曾国藩|李鸿章|左宗棠|梁启超|孙文|孙中山|袁世凯|鲁迅|拿破仑|俾斯麦|凯撒|亚历山大|汉尼拔)/g;
const EVENT_HINTS = /(之战|之役|之变|起义|兵变|政变|和约|条约|变法|改革|远征|北伐|南征|东征|围城|会战|大火|瘟疫|大旱|饥荒|革命|独立|建国|灭亡|迁都|封禅)/g;
const PLACE_HINTS = /(长安|洛阳|许昌|邺城|赤壁|官渡|合肥|襄阳|荆州|益州|汉中|成都|建业|洛阳|长安|崖山|山海关|漠北|西域|河西走廊|敦煌|玉门关|阳关|虎牢关|函谷关|潼关|淝水|垓下|巨鹿|邯郸|大梁|临淄|会稽|钱塘|京师|北京|南京|江宁|天津|威海卫|黄海|渤海|台州|泉州|广州|虎门|卢沟桥|宛平|延安)/g;
const FACTION_HINTS = /(汉室|朝廷|宦官|外戚|士族|魏军|蜀军|吴军|曹军|袁军|叛军|义军|水军|骑兵|金军|宋军|元军|明军|清军|北洋|同盟会|共产党|国民党|联合国)/g;
const ARTIFACT_HINTS = /(玉玺|虎符|兵书|长枪|青龙偃月刀|方天画戟|羽扇|战船|楼船|铁索|箭矢|火船|火炮|鸟铳|红衣大炮|旗帜|诏书|密诏|血书|战报|地图|军旗)/g;

const WEATHER_WORDS = [
  { re: /(暴雨|大雨|雨夜|暴雨|雨)/, weather: 'rain' },
  { re: /(雷电|雷雨|暴风雨|狂风|风暴)/, weather: 'storm' },
  { re: /(大雪|风雪|雪夜|雪)/, weather: 'snow' },
  { re: /(大雾|浓雾|雾气|雾)/, weather: 'fog' },
  { re: /(沙暴|黄沙|风沙|沙尘)/, weather: 'sand' },
  { re: /(大火|火光|焚烧|烈焰|燃烧)/, weather: 'embers' },
];
const TERRAIN_WORDS = [
  { re: /(江|河|水|渡|岸|赤壁)/, terrain: 'river' },
  { re: /(海|舰|船|海口|海湾)/, terrain: 'sea' },
  { re: /(山|岭|关|隘|峰|谷)/, terrain: 'ridge' },
  { re: /(沙|漠|戈壁|草原)/, terrain: 'desert' },
  { re: /(城|宫|都|京|街|墙)/, terrain: 'city' },
];

const PALETTE_WORDS = [
  { re: /(火|血|战|杀|攻)/, palette: 'ember' },
  { re: /(夜|阴谋|刺|暗|密)/, palette: 'violet' },
  { re: /(雪|水|江|海|冷)/, palette: 'slate' },
  { re: /(玉|竹|山|林|茶)/, palette: 'jade' },
  { re: /(金|皇|帝|登基|盛世)/, palette: 'gold' },
];

export function localGenerate(scriptText, options = {}) {
  const text = String(scriptText || '').slice(0, 20000);
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const title = options.title || guessTitle(text, lines);

  const seen = new Set();
  const cards = [];
  const add = (name, kind, extra = {}) => {
    const clean = name.replace(/[，。、！？；：""''（）()《》\s]/g, '');
    if (!clean || clean.length > 12 || seen.has(clean)) return null;
    seen.add(clean);
    const card = {
      id: toId(clean),
      kind,
      name: clean,
      subtitle: extra.subtitle,
      era: extra.era,
      tags: [],
      summary: extra.summary || summarize(clean, kind, text),
      details: extra.details || detailFor(clean, kind, text),
      stats: extra.stats || statsFor(kind, clean),
      color: colorFor(kind),
    };
    cards.push(card);
    return card;
  };

  // 人物优先，名字在前 12 位更可能是主角
  for (const m of uniqueMatches(text, PERSON_HINTS).slice(0, 8)) add(m, 'person');
  for (const m of uniqueMatches(text, EVENT_HINTS).slice(0, 5)) {
    const name = m.length > 6 ? m.slice(-4) : m;
    add(name, 'event');
  }
  for (const m of uniqueMatches(text, PLACE_HINTS).slice(0, 4)) add(m, 'place');
  for (const m of uniqueMatches(text, FACTION_HINTS).slice(0, 3)) add(m, 'faction');
  for (const m of uniqueMatches(text, ARTIFACT_HINTS).slice(0, 3)) add(m, 'artifact');
  if (cards.length < 5) {
    // 从短句里补标题式卡片
    for (const line of lines.slice(0, 8)) {
      const seg = line.replace(/^[0-9.、\s]+/, '').split(/[，。；：:]/)[0];
      if (seg && seg.length >= 2 && seg.length <= 10) add(seg, 'concept', { summary: line.slice(0, 32) });
      if (cards.length >= 6) break;
    }
  }
  if (cards.length === 0) add(title.slice(0, 8), 'concept');

  const weather = pickWord(WEATHER_WORDS, text)?.weather ?? 'clear';
  const terrain = pickWord(TERRAIN_WORDS, text)?.terrain ?? 'plain';
  const palette = pickWord(PALETTE_WORDS, text)?.palette ?? 'ink';

  const beats = [];
  let n = 1;
  const push = (b) => {
    beats.push({ id: `b${n++}`, transition: 'fade', ...b });
  };

  push({ type: 'prologue', title, subtitle: guessSubtitle(text), duration: 5 });
  push({ type: 'scene', weather, terrain, palette, timeOfDay: 'dusk', camera: 'crown', duration: 3 });

  cards.forEach((card, i) => {
    const isLead = i < 2;
    push({
      type: 'card',
      cardId: card.id,
      pose: isLead ? 'focus' : i % 4 === 3 ? 'stack' : 'enter',
      detail: isLead,
      caption: card.summary,
      duration: isLead ? 7.5 : 4.5,
      camera: isLead ? undefined : i % 3 === 0 ? 'hero' : undefined,
    });
    if (i === 2) push({ type: 'effect', effect: weather === 'clear' ? 'motes' : weather, duration: 4 });
    if (i === 4 && cards.length > 6) push({ type: 'layout', preset: 'twin', duration: 2.5 });
  });

  const lastPerson = cards.find((c) => c.kind === 'person');
  push({ type: 'caption', text: guessLogline(text) || `${title}：一页史书，千钧之重。`, style: 'quote', duration: 4.5 });
  if (lastPerson) push({ type: 'card', cardId: lastPerson.id, pose: 'return', duration: 3 });
  push({ type: 'outro', title: '未完待续', subtitle: title, lines: cards.slice(0, 3).map((c) => c.name), duration: 6 });

  return {
    deck: {
      title,
      subtitle: guessSubtitle(text),
      era: guessEra(text),
      theme: { name: '水墨·竹简', palette, preset: 'ink', accent: '#c9a86a', paper: '#efe6d2' },
      stage: { layout: 'arc', camera: 'chronicle', weather, terrain, timeOfDay: 'dusk', palette },
      cards,
    },
    script: {
      title,
      logline: guessLogline(text),
      beats,
    },
  };
}

function uniqueMatches(text, re) {
  const found = text.match(re) ?? [];
  return [...new Set(found)];
}

function pickWord(list, text) {
  return list.find((w) => w.re.test(text));
}

function toId(name) {
  // 中文名转稳定 ASCII id
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `c${(h >>> 0).toString(36)}`;
}

function guessTitle(text, lines) {
  const m = text.match(/《([^》]{2,20})》/);
  if (m) return m[1];
  const first = lines.find((l) => l.length <= 20 && !/[。！？]$/.test(l));
  if (first) return first.replace(/^[#*\-\s]+/, '').slice(0, 18);
  return '未命名史卡';
}

function guessSubtitle(text) {
  const m = text.match(/([东西南]?[汉唐宋元明清]|三国|春秋|战国|秦|民国|近代)[^，。\n]{0,8}/);
  return m ? m[0].slice(0, 16) : '一段历史的切片';
}

function guessEra(text) {
  const m = text.match(/(公元前?\s?\d{1,4}\s?年|\d{3,4}\s?年)/);
  return m ? m[0] : undefined;
}

function guessLogline(text) {
  const line = text.split(/[。！？\n]/).map((s) => s.trim()).find((s) => s.length >= 8 && s.length <= 60);
  return line;
}

function summarize(name, kind, text) {
  const kindWord = { person: '人物', event: '事件', place: '地点', faction: '势力', artifact: '器物', concept: '概念' }[kind];
  const sentence = text.split(/[。！？\n]/).find((s) => s.includes(name) && s.length <= 60);
  if (sentence) return sentence.replace(/\s+/g, '').slice(0, 40);
  return `${kindWord}卡 · ${name}`;
}

function detailFor(name, kind, text) {
  const related = text
    .split(/[。！？\n]/)
    .map((s) => s.trim())
    .filter((s) => s.includes(name))
    .slice(0, 3);
  if (related.length) return related.join('。') + '。';
  return `${name}（${kind === 'person' ? '人物' : '史料节点'}）。此卡的详细简介待补充：在卡牌编辑器中展开「详细简介」即可补完，或在生成时接入 agent 自动撰写。`;
}

function statsFor(kind, name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 1000;
  if (kind === 'person') return [{ label: '统率', value: String(55 + (h % 45)) }, { label: '谋略', value: String(50 + ((h >> 3) % 50)) }];
  if (kind === 'event') return [{ label: '影响', value: String(60 + (h % 40)) }, { label: '持续', value: `${1 + (h % 9)}年` }];
  if (kind === 'place') return [{ label: '地势', value: ['平原', '山岭', '水网', '关隘'][h % 4] }];
  if (kind === 'faction') return [{ label: '兵力', value: `${10 + (h % 90)}万` }];
  return [{ label: '稀有度', value: ['常见', '珍稀', '传世'][h % 3] }];
}

function colorFor(kind) {
  return { person: '#8a5a3b', event: '#a3442f', place: '#4a6b57', faction: '#3f5068', artifact: '#8d7a44', concept: '#6b5a7a' }[kind];
}
