/**
 * 特效目录：页面列表、筛选与调用示例都从这里生成。
 *
 * 新增特效只需要两步：
 *   1) 场景粒子特效：在 core/schema.ts 的 EFFECTS / EFFECT_META 注册，目录会自动收录；
 *   2) 卡牌自身特效：在 CARD_FX 里加一项，并在 CardFxAura 中配置粒子外观。
 */
import { EFFECTS, EFFECT_META, type EffectId } from '../core/schema';

export const FOCUS_DETAIL_ID = 'focus-detail' as const;
export const PARTICLE_DISSOLVE_ID = 'particle-dissolve' as const;
export const SAND_SWEEP_ID = 'sand-sweep' as const;
export const BURN_AWAY_ID = 'burn-away' as const;
export const DEVOUR_ID = 'devour' as const;
export const ICE_SHATTER_ID = 'ice-shatter' as const;
export const BLOOD_SPLASH_ID = 'blood-splash' as const;
export const BLOOD_FLOW_ID = 'blood-flow' as const;
export const ARROW_PIERCE_ID = 'arrow-pierce' as const;
export const FLOAT_ID = 'float' as const;
export const BLUE_AURA_ID = 'blue-aura' as const;
export const RAGE_BURST_ID = 'rage-burst' as const;
export const ARC_LIGHT_ID = 'arc-light' as const;
const FLAME_PRESETS = [
  { id: BLUE_AURA_ID, label: '蓝焰斗气', hint: '蓝白焰芯贴着牌边燃起，两侧火舌向上翻卷，细小火星从焰尖飘散' },
  { id: RAGE_BURST_ID, label: '怒气爆发', hint: '火红色烈焰沿牌边向上翻卷，细小火星从焰尖飘散' },
  { id: 'black-blue-flame', label: '黑蓝色火焰', hint: '墨黑外焰包住深蓝火舌，钴蓝色焰芯沿牌边闪动' },
  { id: 'green-cyan-flame', label: '绿青色火焰', hint: '翠绿火舌卷向青色焰芯，亮青色火星向上飘散' },
  { id: 'purple-red-flame', label: '紫红色火焰', hint: '深紫外焰衬出绯红焰芯，玫红火星从焰尖升起' },
  { id: 'white-gray-flame', label: '白灰色火焰', hint: '银灰火舌围绕亮白焰芯，细小白色火星沿牌边升起' },
] as const;
export type FlameFxId = typeof FLAME_PRESETS[number]['id'];
const EXIT_PRESETS = [
  { id: PARTICLE_DISSOLVE_ID, label: '粒子消散', hint: '细小空隙从牌面散点蔓延，画像和印章化作原色微粒，回旋上浮后渐隐' },
  { id: 'ink-fade', label: '墨散', hint: '水滴落入画像，墨迹沿纸纹洇开，姓名印章最后淡去' },
  { id: 'lamp-out', label: '灯尽', hint: '一盏暖光从牌缘收向肖像，临熄时轻颤，留下一缕烟' },
  { id: 'ebbing-tide', label: '潮退', hint: '水线从牌顶退到底边，残留的倒影碎成一道涟漪' },
  { id: 'falling-star', label: '星陨', hint: '画像暗成星图，群星依次隐去，最后一颗拖着光痕斜坠' },
  { id: 'snapped-strings', label: '断弦', hint: '细弦逐根崩开，画像随之错位，两半残影分离消失' },
  { id: 'shatter', label: '碎裂', hint: '裂点炸开细芒，放射与同心裂纹爬满牌面，随后碎成玻璃片外崩、翻转坠落' },
  { id: 'blade-cut', label: '斩断', hint: '刃口亮起白金色切痕，牌面沿斜线裂成两半，上半挑飞、下半坠下' },
] as const;
export type ExitFxId = typeof EXIT_PRESETS[number]['id'];
export type CardFxId = typeof FOCUS_DETAIL_ID | typeof PARTICLE_DISSOLVE_ID | typeof SAND_SWEEP_ID | typeof BURN_AWAY_ID | typeof DEVOUR_ID | typeof ICE_SHATTER_ID | typeof BLOOD_SPLASH_ID | typeof BLOOD_FLOW_ID | typeof ARROW_PIERCE_ID | typeof ARC_LIGHT_ID | typeof FLOAT_ID | FlameFxId | ExitFxId;
export function isExitFx(id: CardFxId): id is ExitFxId {
  return EXIT_PRESETS.some((preset) => preset.id === id);
}
export function isFlameFx(id: CardFxId): id is FlameFxId {
  return FLAME_PRESETS.some((preset) => preset.id === id);
}
/** 支持「特效速度」倍率的卡牌特效（渲染侧会读取 cardFxSpeed）。 */
export const SPEED_CARD_FX = [ARC_LIGHT_ID] as const;
export function supportsCardFxSpeed(id: CardFxId | undefined): boolean {
  return !!id && (SPEED_CARD_FX as readonly CardFxId[]).includes(id);
}
export const CARD_FX_SPEED_RANGE = { min: 0.25, max: 3, step: 0.05 } as const;

/** 支持「沙粒颜色」自定义的卡牌特效（渲染侧会读取 cardFxColor）。 */
export const COLOR_CARD_FX = [SAND_SWEEP_ID] as const;
export function supportsCardFxColor(id: CardFxId | undefined): boolean {
  return !!id && (COLOR_CARD_FX as readonly CardFxId[]).includes(id);
}
/** 沙粒默认色：偏亮的沙黄，未设置 cardFxColor 时用它 */
export const CARD_FX_DEFAULT_COLOR: Record<string, string> = {
  [SAND_SWEEP_ID]: '#d9b96b',
};
export type FxId = EffectId | CardFxId;
export type FxGroup = 'card' | 'weather' | 'battle' | 'ambient';

export interface FxMeta {
  id: FxId;
  label: string;
  group: FxGroup;
  hint: string;
  detail: string;
  symbolism: string;
  scene: string;
  usage: string;
}

export const FX_GROUP_META: Record<FxGroup, { label: string; hint: string }> = {
  card: { label: '卡牌特效', hint: '作用于单张卡牌的状态与退场动画' },
  weather: { label: '天气', hint: '改变舞台氛围，也可作为单幕的瞬时特效' },
  battle: { label: '战场', hint: '火焰、烟柱、战旗等，可指定卡牌为发射点' },
  ambient: { label: '环境', hint: '贴地或漂浮的环境粒子，用于铺陈气氛' },
};

const KIND_GROUP: Record<string, FxGroup> = {
  天气: 'weather',
  战场: 'battle',
  环境: 'ambient',
};

/** 场景特效的完整说明，补充 EFFECT_META 里的一行提示 */
const SCENE_DETAILS: Record<EffectId, string> = {
  rain: '细密雨丝自上而下穿过舞台，强度越高雨越密；常与雾、暗色天光叠用。',
  storm: '在降雨基础上叠加斜吹的风压与偶发闪电，适合危机推进的段落。',
  fog: '贴地流动的雾层，遮住卡牌底部与地形边界，让画面更有纵深。',
  snow: '缓慢飘落的雪片，速度低、覆盖广，适合静默或肃杀的场景。',
  fire: '可指定某张卡作为燃烧点，火苗跳动并伴随上升余烬；火焰跟随卡牌位置。',
  embers: '橙色火星从地面缓缓升起，用于战斗后的余温与暗场过渡。',
  smoke: '翻滚上升的烟柱，可与火焰同挂在一张卡上，形成燃烧现场。',
  dust: '贴地飞掠的尘土，低角度镜头下最能看出颗粒速度。',
  leaves: '带旋转的落叶飘过画面，适合秋景、行军与时间流逝。',
  motes: '金色微尘在光柱里缓慢浮动，给静态镜头增加呼吸感。',
  lightning: '瞬时照亮整个舞台的雷击，天然适合作为转场重音。',
  banners: '四周翻飞的旌旗，随舞台边缘排布，强化战场规模感。',
};

/** 卡牌自身的特效（与场景粒子分开，便于将来独立扩展） */
const CARD_PRESETS: { id: CardFxId; label: string; group: 'card'; hint: string }[] = [
  {
    id: FOCUS_DETAIL_ID,
    label: '放大查看介绍',
    group: 'card',
    hint: '浅金色微光沿牌边缓缓散开',
  },
  {
    id: SAND_SWEEP_ID,
    label: '沙化',
    group: 'card',
    hint: '卡面自左向右被风蚀成沙，沙粒带原色向右飞出画面',
  },
  {
    id: BURN_AWAY_ID,
    label: '烧尽',
    group: 'card',
    hint: '卡面从中央燃穿，焦黑边缘随火线向四角推进，余烬与纸灰翻卷升起',
  },
  {
    id: DEVOUR_ID,
    label: '噬尽',
    group: 'card',
    hint: '三处蚀孔同时蔓延，触及的卡面化成纸灰，向右上方翻飞消散',
  },
  {
    id: ICE_SHATTER_ID,
    label: '结冰破碎',
    group: 'card',
    hint: '冰蓝与白色晶点从四边向外扩散',
  },
  {
    id: BLOOD_SPLASH_ID,
    label: '溅血',
    group: 'card',
    hint: '深红与亮红色微粒从牌边快速溅开',
  },
  {
    id: BLOOD_FLOW_ID,
    label: '流血',
    group: 'card',
    hint: '暗红色粒子沿轮廓缓慢飘移',
  },
  {
    id: ARROW_PIERCE_ID,
    label: '中箭',
    group: 'card',
    hint: '银灰与浅金色粒子从牌边快速迸出',
  },
  {
    id: ARC_LIGHT_ID,
    label: '刀光',
    group: 'card',
    hint: '一道金色刀光自左上斜掠至右下，锋端收细，命中处迸出星火',
  },
  {
    id: FLOAT_ID,
    label: '上下浮动',
    group: 'card',
    hint: '卡牌像悬在半空一样轻轻起伏，幅度与速率可按卡调整',
  },
  ...FLAME_PRESETS.map((preset) => ({ ...preset, group: 'card' as const })),
  ...EXIT_PRESETS.map((preset) => ({ ...preset, group: 'card' as const })),
];

/** 供编排时选用。每个注册项都须给出象征含义与具体镜头。 */
const narrative: Record<FxId, [symbolism: string, scene: string]> = {
  'ink-fade': ['被遗忘，记忆中只余一个名字。', '故人回忆收尾，或无名将士从史册中淡去。'],
  'lamp-out': ['生命走到尽头。', '老将临终、病榻诀别，或讲述人物生平的最后一幕。'],
  'ebbing-tide': ['大势已去，昔日声势退成余波。', '王朝落幕、军队撤离，或一个阵营退出历史舞台。'],
  'falling-star': ['将星陨落，个人传奇谢幕。', '主将战死、英雄绝唱，或群像中送别一员。'],
  'snapped-strings': ['维系两人的关系逐步断绝。', '同盟破裂、君臣决裂，或知己永别。'],
  shatter: ['支撑整体的结构在一瞬间崩解。', '城破、阵线崩溃，或一段基业被彻底打碎。'],
  'blade-cut': ['一刀两断，胜负已分。', '名将阵斩敌将、旗号被劈落，或盟约当场割裂。'],
  'focus-detail': ['聚光于此人，提示身份或线索。', '主角初登场，或讲解关键人物前停顿一拍。'],
  'particle-dissolve': ['形迹渐散，记忆松动。', '梦境将醒、幻影显形，或从回忆切回现实。'],
  'sand-sweep': ['岁月侵蚀，繁华归于尘土。', '古城遗址、失落文明，或跨越数代的时间转场。'],
  'burn-away': ['有形之物被彻底毁去。', '焚毁密信、销毁盟约，或城破后的最后记录。'],
  devour: ['侵蚀从内部发生，最终吞没整体。', '阵营内部分崩、诅咒蔓延，或人物记忆被抹去。'],
  'ice-shatter': ['僵局破裂，长久维持的平衡失守。', '封印破开、冰封解除，或冷战后的首次交锋。'],
  'blood-splash': ['骤然受创的一瞬。', '突袭命中、近身交锋，或牺牲发生的重音。'],
  'blood-flow': ['伤势延续，力量逐渐流失。', '负伤坚持、围困消耗，或撤退途中交代伤情。'],
  'arrow-pierce': ['来自远处的打击，命运突然转向。', '伏击揭晓、城头中箭，或战报传来噩耗。'],
  'arc-light': ['雷霆一击、横扫千军，胜负在一道光中判定。', '名将横扫劲敌、一击破阵，或强者出场的压制镜头。'],
  float: ['悬而未决，气势仍在酝酿。', '人物登场前的悬停、谋士沉吟，或让静止的卡阵有一点呼吸感。'],
  'blue-aura': ['克制而集中的意志。', '临阵蓄力、统帅定计，或守军稳住阵脚。'],
  'rage-burst': ['压抑许久的怒意爆发。', '复仇反击、背水一战，或人物情绪失控。'],
  'black-blue-flame': ['隐忍、阴影与潜伏的危险。', '夜袭前夕、刺客现身，或暗线人物揭晓。'],
  'green-cyan-flame': ['生机复苏，力量重聚。', '伤后归队、援军抵达，或复苏仪式。'],
  'purple-red-flame': ['野心与执念交织。', '争位、禁术发动，或角色跨过道德边界。'],
  'white-gray-flame': ['祭奠、肃穆与放下。', '灵前宣誓、送别战友，或旧怨消解。'],
  rain: ['悲意绵延，局势尚无定论。', '雨夜送行、城外等待，或败军归营。'],
  storm: ['危机逼近，秩序动摇。', '渡江遇险、大军压境，或政变前夜。'],
  fog: ['真相未明，前路难辨。', '迷阵、斥候探路，或刻意隐去敌我位置。'],
  snow: ['沉寂、寒意与漫长等待。', '冬季行军、孤城守岁，或多年后重访旧地。'],
  fire: ['战事蔓延，眼下的威胁迫近。', '营寨失火、火攻开始，或城门失守。'],
  embers: ['冲突已过，余痛未消。', '战后清点、废墟独白，或大火熄灭后的夜景。'],
  smoke: ['灾变留下痕迹，也遮蔽视线。', '烽烟示警、远望战场，或混战中掩护撤离。'],
  dust: ['大队人马逼近，局势躁动。', '骑兵入场、沙地追击，或荒道急行。'],
  leaves: ['时节更替，人与故地渐远。', '秋日辞行、庭院独守，或几年后的重逢。'],
  motes: ['片刻安宁，记忆被轻轻唤起。', '档案揭幕、旧物特写，或人物沉思。'],
  lightning: ['突变与顿悟。', '身份揭晓、伏兵出现，或重大决定落下的一拍。'],
  banners: ['归属、军威与共同意志。', '点兵、两军列阵，或新主帅接掌军权。'],
};

export const CARD_FX: FxMeta[] = CARD_PRESETS.map((fx) => ({
  ...fx,
  detail: `${fx.hint}。`,
  symbolism: narrative[fx.id][0],
  scene: narrative[fx.id][1],
  usage: `setCard(instanceId, { cardFx: '${fx.id}' })`,
}));

export const FX_CATALOG: FxMeta[] = [
  ...CARD_FX,
  ...EFFECTS.map((id): FxMeta => {
    const meta = EFFECT_META[id];
    return {
      id,
      label: meta.label,
      group: KIND_GROUP[meta.kind] ?? 'ambient',
      hint: meta.hint,
      detail: SCENE_DETAILS[id],
      symbolism: narrative[id][0],
      scene: narrative[id][1],
      usage: `addEffect({ effect: '${id}', strength: 1, visible: true })`,
    };
  }),
];

export function isCardFx(id: FxId): id is CardFxId {
  return CARD_FX.some((fx) => fx.id === id);
}

export function isSceneFx(id: FxId): id is EffectId {
  return isCardFx(id) ? false : EFFECTS.includes(id as EffectId);
}

export function findFx(id: FxId): FxMeta | undefined {
  return FX_CATALOG.find((fx) => fx.id === id);
}
