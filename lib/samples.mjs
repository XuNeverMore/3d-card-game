/**
 * 内置样例牌组：赤壁之战
 * 它同时是最好的"格式示范"——agent 输出应当长得像这样。
 */

const cards = [
  {
    id: 'caocao',
    kind: 'person',
    name: '曹操',
    subtitle: '汉丞相 · 魏王',
    era: '东汉 · 155–220 年',
    tags: ['枭雄', '北方', '统帅'],
    summary: '挟天子以令诸侯，一统北方后挥师南下，志在江表。',
    details:
      '曹操，字孟德，沛国谯县人。东汉末年，他迎献帝都许，以天子之名号令四方，先后剪除吕布、袁术、袁绍，北征乌桓，用十余年时间统一北方。\n\n建安十三年（208 年），曹操率军南下，收降荆州水军，号称八十万众。他自信可一举荡平江东，却在赤壁的火光里第一次尝到惨败。\n\n那句「周公吐哺，天下归心」，既是求贤之志，也是他一生权力与骄傲的注脚。',
    stats: [{ label: '统率', value: '94' }, { label: '兵力', value: '20万' }, { label: '野心', value: '极高' }],
    color: '#7c4a3a',
  },
  {
    id: 'liubei',
    kind: 'person',
    name: '刘备',
    subtitle: '左将军 · 汉室宗亲',
    era: '东汉 · 161–223 年',
    tags: ['仁德', '兴复汉室'],
    summary: '半生漂泊，屡败屡起。赤壁一战，他终于有了立锥之地。',
    details:
      '刘备，字玄德，自称中山靖王之后。他早年贩履织席，先后投奔公孙瓒、陶谦、曹操、袁绍、刘表，几度失城丧妻，却始终不肯放弃「兴复汉室」四个字。\n\n三顾茅庐请出诸葛亮，是他一生的转折。赤壁之战中，他与孙权结盟，以弱势之兵借江东水军之力，击退曹军，随后取荆南四郡，终于站稳脚跟。\n\n后人说「得人心者得天下」，刘备的一生，本身就是这句话的注脚。',
    stats: [{ label: '仁德', value: '98' }, { label: '兵力', value: '2万' }],
    color: '#8a6a2f',
  },
  {
    id: 'sunquan',
    kind: 'person',
    name: '孙权',
    subtitle: '吴侯 · 江东之主',
    era: '东汉 · 182–252 年',
    tags: ['江东', '守成', '决断'],
    summary: '年少继承父兄基业，刀已架在脖子上时，他选择拔剑。',
    details:
      '孙权，字仲谋，孙坚次子、孙策之弟。十九岁承继江东，身边是张昭、周瑜、程普这些父兄旧部。\n\n曹操南下时，江东文武多有主降者。孙权拔刀斫案，定下抗曹之志，任周瑜为大都督，与刘备结盟于赤壁。这一战奠定了他称帝的基础。\n\n他善于用人，也善于等待：在魏蜀之间周旋数十年，江东之土始终未失。',
    stats: [{ label: '决断', value: '88' }, { label: '水军', value: '3万' }],
    color: '#3f5c6b',
  },
  {
    id: 'zhouyu',
    kind: 'person',
    name: '周瑜',
    subtitle: '前部大督 · 水军都督',
    era: '东汉 · 175–210 年',
    tags: ['江东', '水战', '火攻'],
    summary: '二十四岁为中郎将，赤壁江上，一把火烧掉了曹操的南征。',
    details:
      '周瑜，字公瑾，庐江舒县人。他精音律，时人谣曰「曲有误，周郎顾」；更精兵法，二十四岁便随孙策平定江东。\n\n赤壁之战时，周瑜三十四岁。他力主抗曹，运用黄盖诈降之计，以数十艘蒙冲斗舰满载薪草膏油，借东南风纵火，一举焚毁曹军连环船阵。\n\n两年后他病逝于巴丘，年仅三十六岁。「既生瑜，何生亮」是后人的演绎，而真实的周瑜，气度恢弘，雅量高致。',
    stats: [{ label: '水战', value: '96' }, { label: '谋略', value: '91' }, { label: '年龄', value: '34' }],
    color: '#4a6b7a',
  },
  {
    id: 'zhugeliang',
    kind: 'person',
    name: '诸葛亮',
    subtitle: '军师中郎将',
    era: '东汉 · 181–234 年',
    tags: ['隆中对', '外交'],
    summary: '隆中一对，先定三分；赤壁之前，他只身赴吴，说动孙权。',
    details:
      '诸葛亮，字孔明，琅琊阳都人，隐居隆中十年，自比管仲、乐毅。\n\n刘备三顾之后，他献「隆中对」：跨有荆益，西和诸戎，南抚夷越，外结孙权，内修政理，待天下有变则两路北伐。赤壁之战，正是这套战略的第一次落地——他出使柴桑，以「若不能当，何不遂事之乎」激孙权，促成孙刘联盟。\n\n此后二十余年，他受托孤之重，六出祁山，鞠躬尽瘁。',
    stats: [{ label: '谋略', value: '100' }, { label: '外交', value: '95' }],
    color: '#4f6b54',
  },
  {
    id: 'huanggai',
    kind: 'person',
    name: '黄盖',
    subtitle: '丹阳都尉 · 苦肉计',
    era: '东汉 · 生卒年不详',
    tags: ['老将', '诈降', '火船'],
    summary: '历仕三世的江东老将，自愿受杖，只为一封诈降书。',
    details:
      '黄盖，字公覆，零陵泉陵人。孙坚起兵时便随其征战，历仕孙坚、孙策、孙权三世，是江东最老的将领之一。\n\n赤壁之战中，他向周瑜献火攻之计，并自请诈降。为使曹操相信，他在军前被杖责至几近昏死，随后遣人送降书。决战之日，他率十艘蒙冲斗舰直趋曹营，船至中流纵火，火借风势，曹军水寨顷刻化为灰烬。\n\n那一夜，江面被照得通红。',
    stats: [{ label: '勇烈', value: '93' }, { label: '火船', value: '10艘' }],
    color: '#8a4f3a',
  },
  {
    id: 'chibi',
    kind: 'event',
    name: '赤壁之战',
    subtitle: '建安十三年 · 208 年冬',
    era: '208 年',
    tags: ['火攻', '以少胜多', '三分天下'],
    summary: '东南风起，火船齐发，二十万曹军一夕崩解。',
    details:
      '建安十三年冬，曹操率军顺江而下，与孙刘联军遇于赤壁。曹军多北方士卒，不习水战，遂将战船首尾相连以求平稳。\n\n周瑜采纳黄盖之计：以诈降船队载薪草膏油逼近曹营，纵火。时值东南风急，火势蔓延至岸上营垒，曹军人马烧溺死者甚众。曹操引军自华容道退走，遇泥泞难行，死伤大半。\n\n此战之后，曹操再无力南下，孙权稳固江东，刘备取得荆州，三国鼎立之势遂成。',
    stats: [{ label: '影响', value: '99' }, { label: '时长', value: '1夜' }],
    color: '#b24a2f',
  },
  {
    id: 'changjiang',
    kind: 'place',
    name: '长江',
    subtitle: '天堑 · 赤壁江段',
    era: '赤壁 · 今湖北赤壁市',
    tags: ['天险', '水战'],
    summary: '南北之间的那道水线，把骑兵挡在了北岸。',
    details:
      '长江自西向东横贯荆楚，江面宽阔、水文复杂。对北方骑兵而言，它是无法逾越的天堑；对江东而言，它是最可靠的城墙。\n\n赤壁江段南岸多山，北岸平缓，冬季多西北风，偶有东南风逆吹。正是那一阵反常的东南风，把黄盖的火船送进了曹军水寨。',
    stats: [{ label: '天险', value: '★★★★★' }],
    color: '#3d5b6b',
  },
  {
    id: 'liansuochuan',
    kind: 'artifact',
    name: '连环战船',
    subtitle: '曹操水寨',
    era: '208 年',
    tags: ['铁索', '水寨'],
    summary: '以铁索连舟，稳如平地；也因此在火中无处可逃。',
    details:
      '曹军多为北方人，登船即晕。有人献策：以铁索将战船首尾相连，上铺木板，人马行走如履平地。曹操大喜，遂成连环水寨。\n\n这解决了晕船，却也锁死了船阵机动的可能。当火船撞入、东南风起，相连的战船无法解索散开，火势沿着铁索一路烧尽整片水寨。\n\n兵法所谓「利之所在，害亦随之」，莫过于此。',
    stats: [{ label: '稳定', value: '95' }, { label: '机动', value: '5' }],
    color: '#5a5a60',
  },
  {
    id: 'dongnanfeng',
    kind: 'concept',
    name: '东南风',
    subtitle: '天时',
    era: '208 年冬',
    tags: ['天时', '火攻'],
    summary: '隆冬时节逆吹的一阵风，改写了整个中国的走向。',
    details:
      '长江中游冬季多西北风，东南风极为罕见。周瑜、黄盖久居江上，熟悉水文气象，判断近日风向将变，才敢定下火攻。\n\n《三国演义》把它写成诸葛亮「借东风」，仪式感十足；而在史书中，这更接近一次精准的气象判断与赌博。\n\n历史常常如此：大势由无数偶然构成，而抓住偶然的人，被称为英雄。',
    stats: [{ label: '稀有', value: '一世一遇' }],
    color: '#6b5a7a',
  },
  {
    id: 'jiangdongjun',
    kind: 'faction',
    name: '江东水军',
    subtitle: '孙氏基业',
    era: '208 年',
    tags: ['水军', '蒙冲斗舰'],
    summary: '父兄两代经营的水上劲旅，赤壁江面真正的主角。',
    details:
      '孙坚、孙策两代人在江东经营水军，至孙权时已有蒙冲、斗舰、走舸等各类战船，水手熟悉江面风向与暗礁。\n\n赤壁之战中，东吴投入约三万水军，是联军的主力。正是这支军队在火攻后追杀曹军，把一场击退战变成了崩解战。',
    stats: [{ label: '兵力', value: '3万' }, { label: '战力', value: '93' }],
    color: '#3f5068',
  },
];

const beats = [
  { id: 'b1', type: 'prologue', title: '赤壁', subtitle: '建安十三年 · 公元 208 年', duration: 5, transition: 'fade', voiceover: '/audio/chibi/chibi_b01.mp3' },
  { id: 'b2', type: 'scene', weather: 'fog', terrain: 'river', timeOfDay: 'dawn', palette: 'slate', camera: 'crown', duration: 3.5, caption: '长江之上，晨雾未散。', voiceover: '/audio/chibi/chibi_b02.mp3' },
  { id: 'b3', type: 'card', cardId: 'caocao', pose: 'slam', detail: true, duration: 9, caption: '曹操平定北方，挥师南下。拿下荆州后，他把目光投向了长江对岸。', voiceover: '/audio/chibi/chibi_b03.mp3' },
  { id: 'b4', type: 'caption', text: '「今治水军八十万众，方与将军会猎于吴。」', style: 'quote', duration: 5, voiceover: '/audio/chibi/chibi_b04.mp3' },
  { id: 'b5', type: 'scene', weather: 'rain', timeOfDay: 'dusk', palette: 'ember', duration: 3 },
  { id: 'b6', type: 'card', cardId: 'sunquan', pose: 'enter', duration: 5, caption: '曹军逼近，江东群臣中，主张投降的声音越来越多。', voiceover: '/audio/chibi/chibi_b06.mp3' },
  { id: 'b7', type: 'card', cardId: 'zhouyu', pose: 'enter', detail: true, duration: 8.5, caption: '周瑜力主抗曹。孙权拔刀斫案，江东至此定下迎战的决心。', voiceover: '/audio/chibi/chibi_b07.mp3' },
  { id: 'b8', type: 'effect', effect: 'banners', duration: 3.5 },
  { id: 'b9', type: 'layout', preset: 'twin', duration: 2.5 },
  { id: 'b10', type: 'card', cardId: 'liubei', pose: 'enter', duration: 4.5, caption: '刘备派诸葛亮出使柴桑，孙刘两家就此联手。', voiceover: '/audio/chibi/chibi_b10.mp3' },
  { id: 'b11', type: 'card', cardId: 'zhugeliang', pose: 'stack', detail: true, duration: 8, caption: '联手抗曹，是诸葛亮早在隆中就提出的方略。如今，两军要在赤壁并肩迎敌。', voiceover: '/audio/chibi/chibi_b11.mp3' },
  { id: 'b12', type: 'scene', weather: 'storm', timeOfDay: 'night', palette: 'ember', camera: 'chronicle', duration: 3 },
  { id: 'b13', type: 'card', cardId: 'liansuochuan', pose: 'enter', duration: 5, caption: '曹军把战船连在一起。船稳了，也难以散开。', voiceover: '/audio/chibi/chibi_b13.mp3' },
  { id: 'b14', type: 'card', cardId: 'huanggai', pose: 'enter', detail: true, duration: 8, caption: '老将黄盖向周瑜献上火攻一计。很快，一封降书送到了曹操手中。', voiceover: '/audio/chibi/chibi_b14.mp3' },
  { id: 'b15', type: 'card', cardId: 'dongnanfeng', pose: 'enter', duration: 5, caption: '隆冬的江面上，风向变了。东南风起。', voiceover: '/audio/chibi/chibi_b15.mp3' },
  { id: 'b16', type: 'effect', effect: 'fire', target: 'liansuochuan', intensity: 1.2, duration: 6 },
  { id: 'b17', type: 'card', cardId: 'chibi', pose: 'focus', duration: 10, caption: '火借风势，从战船烧到岸上的营寨。曹军抵挡不住，曹操带兵向北撤退。', voiceover: '/audio/chibi/chibi_b17.mp3' },
  { id: 'b18', type: 'scene', weather: 'embers', timeOfDay: 'night', palette: 'ember', duration: 3 },
  { id: 'b19', type: 'card', cardId: 'jiangdongjun', pose: 'enter', duration: 4, caption: '赤壁一战，江东守住了长江防线。', voiceover: '/audio/chibi/chibi_b19.mp3' },
  { id: 'b20', type: 'card', cardId: 'changjiang', pose: 'enter', duration: 4.5, caption: '长江依旧东流，江两岸的局势已经变了。', voiceover: '/audio/chibi/chibi_b20.mp3' },
  { id: 'b21', type: 'layout', preset: 'arc', duration: 2.5 },
  { id: 'b22', type: 'caption', text: '曹操退回北方，孙权守住江东，刘备也有了立足之地。', style: 'quote', duration: 5, voiceover: '/audio/chibi/chibi_b22.mp3' },
  { id: 'b23', type: 'outro', title: '赤壁', subtitle: '大江东去，浪淘尽，千古风流人物。', lines: ['208 年 · 冬', '孙刘联军 5 万 · 曹军 20 余万', '中国历史的分水岭'], duration: 8, voiceover: '/audio/chibi/chibi_b23.mp3' },
];


/* ------------------------------ 样例二：郑和下西洋 ------------------------------ */

const zhengHeCards = [
  {
    id: 'zhenghe', kind: 'person', name: '郑和', subtitle: '钦差总兵太监', era: '明 · 1371–1433 年',
    tags: ['航海', '外交', '船队'], summary: '七下西洋，把大明的旗帜插到非洲东岸。',
    details: '郑和，本姓马，云南昆阳人，回族。十岁被明军掳入宫中为宦者，后随燕王朱棣起兵有功，赐姓郑。\n\n永乐三年（1405 年）起，他率两百余艘海船、两万七千余人七次远航，最远抵达东非麻林（今肯尼亚马林迪）。船队带去丝绸、瓷器，带回香料、象牙与长颈鹿。\n\n他不以征服为目的，而以"宣德化、柔远人"为使命，是中国历史上最和平的一次远洋。',
    stats: [{ label: '船队', value: '200+' }, { label: '航次', value: '7' }, { label: '最远', value: '东非' }],
    color: '#2f5f6b',
  },
  {
    id: 'baochuan', kind: 'artifact', name: '宝船', subtitle: '九桅十二帆', era: '1405 年',
    tags: ['巨舰', '水密舱'], summary: '长四十四丈的巨舰，比哥伦布的船大上数倍。',
    details: '《明史·郑和传》载宝船"修四十四丈，广十八丈"。按明尺折算，长约 130 米、宽约 54 米，有九桅十二帆，设水密隔舱。\n\n这样一艘木质帆船，在今天看来仍近乎奇迹。学界对其尺寸有争议，但郑和船队规模冠绝当时世界，是没有疑问的。',
    stats: [{ label: '长度', value: '≈130m' }, { label: '桅杆', value: '9' }],
    color: '#3d5a44',
  },
  {
    id: 'yongle', kind: 'person', name: '永乐帝', subtitle: '明成祖 · 朱棣', era: '明 · 1360–1424 年',
    tags: ['靖难', '迁都', '永乐大典'], summary: '夺侄之位、迁都北京，用一场远航证明自己的合法性。',
    details: '朱棣以"靖难"之名起兵，四年而取天下。他迁都北京、修《永乐大典》、五征漠北，也把巨额财富投进了下西洋。\n\n有史家认为，郑和的船队一面宣威，一面也在海外搜寻建文帝的下落——政治焦虑与帝国雄心，常常是同一种东西。',
    stats: [{ label: '在位', value: '22年' }, { label: '远征', value: '5次' }],
    color: '#7a5a2a',
  },
  {
    id: 'malacca', kind: 'place', name: '满剌加', subtitle: '今马六甲', era: '1405 年',
    tags: ['咽喉', '中转港'], summary: '东西洋之间最窄的一道门，谁控制它谁就控制海路。',
    details: '满剌加扼守马六甲海峡，是印度洋与南海之间唯一的咽喉。郑和船队在此设立官厂（仓库与中转站），屯粮、修船、分船队。\n\n大明没有把它变成殖民地，而是册封其王、立碑为记——这是另一种帝国逻辑。',
    stats: [{ label: '地位', value: '咽喉' }],
    color: '#4a6b57',
  },
  {
    id: 'giraffe', kind: 'concept', name: '麒麟', subtitle: '长颈鹿 · 1414 年', era: '1414 年',
    tags: ['祥瑞', '朝贡'], summary: '榜葛剌进贡的长颈鹿，被当作传说中的麒麟。',
    details: '永乐十二年（1414 年），榜葛剌（今孟加拉）使者献上长颈鹿。因发音近似"麒麟"，满朝以为祥瑞降世，翰林院作《瑞应麒麟图》。\n\n一只非洲的动物，就这样成了帝国正当性的注脚。',
    stats: [{ label: '象征', value: '天命' }],
    color: '#6b5a7a',
  },
  {
    id: 'hanghai', kind: 'event', name: '七下西洋', subtitle: '1405–1433 年', era: '明 · 永乐至宣德',
    tags: ['远航', '朝贡贸易'], summary: '二十八年，七次远航，最后以一封奏折收场。',
    details: '从 1405 年到 1433 年，郑和船队七次出海，访问三十余国。宣德八年，郑和病逝于归途（一说古里）。\n\n此后明廷以"费钱粮数十万"为由停止远航，宝船图纸散佚，中国转向海禁。六十多年后，达伽马绕过好望角抵达印度——世界从此换了一副面孔。',
    stats: [{ label: '跨度', value: '28年' }, { label: '访问', value: '30+国' }],
    color: '#a3442f',
  },
  {
    id: 'haijin', kind: 'concept', name: '海禁', subtitle: '片板不许下海', era: '明 · 洪武起',
    tags: ['国策', '闭关'], summary: '把海洋关在门外，也把未来关在了门外。',
    details: '明初即行海禁，"片板不许下海"。下西洋是国家垄断的例外，民间贸易却被严厉禁止。\n\n当远航的成本无法用朝贡贸易覆盖，停止就成了必然。一个曾经拥有最强大舰队的国家，主动退出了海洋。',
    stats: [{ label: '影响', value: '深远' }],
    color: '#3f5068',
  },
];

const zhengHeBeats = [
  { id: 'z1', type: 'prologue', title: '郑和下西洋', subtitle: '永乐三年 · 1405 年', duration: 5 },
  { id: 'z2', type: 'scene', weather: 'clear', terrain: 'sea', timeOfDay: 'dawn', palette: 'jade', camera: 'crown', duration: 3.5, caption: '刘家港，两百余艘海船整装待发。' },
  { id: 'z3', type: 'card', cardId: 'yongle', pose: 'slam', detail: true, duration: 8, caption: '一个以藩王身份夺位的皇帝，需要一场空前的远航。' },
  { id: 'z4', type: 'card', cardId: 'zhenghe', pose: 'enter', detail: true, duration: 9, caption: '郑和，三十四岁，钦差总兵太监。' },
  { id: 'z5', type: 'card', cardId: 'baochuan', pose: 'enter', duration: 5, caption: '九桅十二帆，长四十四丈。' },
  { id: 'z6', type: 'effect', effect: 'motes', duration: 4 },
  { id: 'z7', type: 'layout', preset: 'line', duration: 2.5 },
  { id: 'z8', type: 'card', cardId: 'malacca', pose: 'enter', duration: 5, caption: '满剌加：东西洋之间最窄的一道门。' },
  { id: 'z9', type: 'card', cardId: 'giraffe', pose: 'focus', duration: 7, caption: '一只长颈鹿被当作麒麟，写进了帝国的祥瑞。' },
  { id: 'z10', type: 'scene', weather: 'fog', timeOfDay: 'dusk', palette: 'slate', duration: 3 },
  { id: 'z11', type: 'card', cardId: 'hanghai', pose: 'enter', detail: true, duration: 8, caption: '二十八年间，七次远航，三十余国。' },
  { id: 'z12', type: 'card', cardId: 'haijin', pose: 'aside', duration: 6, caption: '宣德之后，远航停止，海图焚毁。' },
  { id: 'z13', type: 'layout', preset: 'arc', duration: 2.5 },
  { id: 'z14', type: 'caption', text: '六十余年后，达伽马绕过好望角抵达印度。', style: 'quote', duration: 5 },
  { id: 'z15', type: 'outro', title: '郑和之后，再无郑和', subtitle: '梁启超', lines: ['1405–1433', '七下西洋 · 三十余国', '中国最后一次面向海洋'], duration: 8 },
];

export const samples = [
  {
    id: 'chibi',
    blurb: '含 16 段配音 · 火攻、连环船、东南风，一场改变中国走向的夜战',
    project: {
      schemaVersion: 1,
      id: 'sample-chibi',
      title: '赤壁：一夜火，三分天下',
      deck: {
        id: 'deck-chibi',
        title: '赤壁之战',
        subtitle: '建安十三年 · 208 年冬',
        era: '东汉末年',
        theme: {
          name: '灰烬·江雾',
          palette: 'ember',
          preset: 'ink',
          accent: '#d4794a',
          paper: '#e9dfcb',
          fontHeading: '"Noto Serif SC", serif',
          fontBody: '"Noto Sans SC", sans-serif',
        },
        stage: { layout: 'arc', camera: 'chronicle', weather: 'fog', terrain: 'river', timeOfDay: 'dusk', palette: 'ink', spacing: 1, cardScale: 1, showLabels: true, vignette: 0.55 },
        cards,
      },
      script: { id: 'script-chibi', title: '赤壁：一夜火，三分天下', logline: '当铁索锁住战船，风就成了唯一的胜负手。', beats, options: { captions: true, autoCamera: true, fps: 30 } },
    },
  },
  {
    id: 'zhenghe',
    blurb: '7 张卡 · 宝船、麒麟、海禁与一个帝国转身的背影',
    project: {
      schemaVersion: 1,
      id: 'sample-zhenghe',
      title: '郑和下西洋：中国最后一次面向海洋',
      deck: {
        id: 'deck-zhenghe',
        title: '郑和下西洋',
        subtitle: '永乐三年 · 1405 年',
        era: '明初',
        theme: { name: '青瓷·碧海', palette: 'jade', preset: 'ink', accent: '#7fb6a4', paper: '#e9e4d4', fontHeading: '"Noto Serif SC", serif', fontBody: '"Noto Sans SC", sans-serif' },
        stage: { layout: 'arc', camera: 'chronicle', weather: 'clear', terrain: 'sea', timeOfDay: 'dawn', palette: 'jade', spacing: 1, cardScale: 1, showLabels: true, vignette: 0.5 },
        cards: zhengHeCards,
      },
      script: { id: 'script-zhenghe', title: '郑和下西洋', logline: '当帝国主动转过身去，海洋就把机会交给了别人。', beats: zhengHeBeats, options: { captions: true, autoCamera: true, fps: 30 } },
    },
  },
];

export function sampleById(id) {
  return samples.find((s) => s.id === id) ?? null;
}
