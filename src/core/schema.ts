/**
 * 史卡 STAGECRAFT — 核心数据模型
 * 这是整个系统唯一的"真相来源"：卡牌、剧本、舞台、主题都用纯 JSON 描述。
 * 视频画面只是这份 JSON 的一个渲染结果，因此同一份牌组可以被反复渲染、复用、分享给 agent。
 */

import { ASPECT_RATIO } from './aspect';

export const SCHEMA_VERSION = 1 as const;

/* ---------------------------------- 卡牌 ---------------------------------- */

export const CARD_KINDS = ['person', 'event', 'place', 'faction', 'artifact', 'concept'] as const;
export type CardKind = (typeof CARD_KINDS)[number];

export const CARD_KIND_META: Record<CardKind, { label: string; icon: string; desc: string }> = {
  person: { label: '人物', icon: '侠', desc: '历史人物、将领、君主、谋士' },
  event: { label: '事件', icon: '变', desc: '战役、政变、盟约、灾难' },
  place: { label: '地点', icon: '境', desc: '城池、关隘、战场、江河' },
  faction: { label: '势力', icon: '旗', desc: '王朝、军队、部族、公司' },
  artifact: { label: '器物', icon: '器', desc: '兵器、玉玺、舰船、文书' },
  concept: { label: '概念', icon: '势', desc: '风气、制度、天时、人心' },
};

export interface CardStat {
  label: string;
  value: string;
}

export interface Card {
  /** 稳定 ID（slug，小写字母数字下划线），剧本通过它引用卡牌 */
  id: string;
  kind: CardKind;
  name: string;
  /** 副标题：官职 / 称号 */
  subtitle?: string;
  /** 所属势力（1~4 字，如「魏」「蜀」「曹魏」）；会刻在卡背星盘中央，不属于任何势力则留空 */
  faction?: string;
  /** 年代，例如「东汉 · 208 年」 */
  era?: string;
  /** 关键词标签 */
  tags?: string[];
  /** 卡面一句话（12~34 字最佳） */
  summary?: string;
  /** 放大查看时的详细简介（markdown 纯文本） */
  details?: string;
  /** 卡面底部的数值条，最多 3 条 */
  stats?: CardStat[];
  /** 立绘 / 图像地址（/assets/xxx.png 或 https URL），留空则使用程序化纹章 */
  portrait?: string;
  video?: string;
  /** 强调色覆盖 */
  color?: string;
  /** 该卡出场时默认天气 / 地形（可选） */
  weather?: WeatherId;
  terrain?: TerrainId;
  /** 自定义底部铭文 */
  caption?: string;
  /** 卡面装饰样式 ID（引用 CardStyle）；留空则用程序化边框 */
  styleId?: string;
  /** 正面主视觉使用程序插画（有 portrait 时 portrait 优先） */
  frontInk?: InkArtConfig;
  /** 卡背图案使用程序插画（有样式卡背图时样式优先） */
  backInk?: InkArtConfig;
}

/* ---------------------------------- 舞台 ---------------------------------- */

export const WEATHERS = ['clear', 'rain', 'storm', 'snow', 'fog', 'sand', 'embers'] as const;
export type WeatherId = (typeof WEATHERS)[number];
export const WEATHER_META: Record<WeatherId, { label: string; hint: string }> = {
  clear: { label: '晴空', hint: '无天气，适合开场与大场面' },
  rain: { label: '落雨', hint: '细密雨丝与湿冷反光' },
  storm: { label: '风雨', hint: '暴雨 + 闪电 + 强风' },
  snow: { label: '飞雪', hint: '雪片与冷调雾' },
  fog: { label: '浓雾', hint: '低能见度，适合埋伏与悬念' },
  sand: { label: '沙暴', hint: '席卷沙尘，适合西北战场' },
  embers: { label: '余烬', hint: '空中飘浮的火星与灰烬' },
};

export const TERRAINS = ['plain', 'ridge', 'river', 'sea', 'desert', 'city'] as const;
export type TerrainId = (typeof TERRAINS)[number];
export const TERRAIN_META: Record<TerrainId, { label: string; hint: string }> = {
  plain: { label: '平原', hint: '旷野与缓坡' },
  ridge: { label: '山岭', hint: '群峰与关隘' },
  river: { label: '江岸', hint: '水道与滩涂' },
  sea: { label: '海面', hint: '战舰与浪涌' },
  desert: { label: '沙海', hint: '沙丘与孤城' },
  city: { label: '城池', hint: '城墙与街市' },
};

export const TIMES = ['dawn', 'day', 'dusk', 'night'] as const;
export type TimeOfDay = (typeof TIMES)[number];
export const TIME_META: Record<TimeOfDay, { label: string }> = {
  dawn: { label: '拂晓' },
  day: { label: '白昼' },
  dusk: { label: '黄昏' },
  night: { label: '长夜' },
};

export const PALETTES = ['ink', 'ember', 'jade', 'gold', 'slate', 'violet'] as const;
export type PaletteId = (typeof PALETTES)[number];

/** 程序插画配置：可 JSON 序列化，挂在卡片正反面或舞台背景上 */
export interface InkArtConfig {
  series: string;
  variant: string;
  palette: PaletteId;
  /** 自定义主色 #rrggbb；有值时覆盖 palette 主色 */
  customColor?: string;
  /** 是否逐帧流动 */
  animated?: boolean;
}
export const PALETTE_META: Record<PaletteId, { label: string; accent: string; glow: string }> = {
  ink: { label: '水墨', accent: '#d8cbb0', glow: '#7f93a8' },
  ember: { label: '赤焰', accent: '#e0894f', glow: '#ff6b3d' },
  jade: { label: '青玉', accent: '#7fb6a4', glow: '#4ee0b0' },
  gold: { label: '鎏金', accent: '#e6c478', glow: '#ffd37a' },
  slate: { label: '玄铁', accent: '#9aa8bb', glow: '#6fa8ff' },
  violet: { label: '紫夜', accent: '#b79ce0', glow: '#a679ff' },
};

export const LAYOUTS = ['arc', 'line', 'circle', 'twin', 'scatter'] as const;
export type LayoutId = (typeof LAYOUTS)[number];
export const LAYOUT_META: Record<LayoutId, { label: string }> = {
  arc: { label: '弧形叙事' },
  line: { label: '阵列' },
  circle: { label: '环阵' },
  twin: { label: '对垒' },
  scatter: { label: '散落' },
};

export const CAMERA_PRESETS = ['overhead', 'hero', 'march', 'duel', 'chronicle', 'crown'] as const;
export type CameraId = (typeof CAMERA_PRESETS)[number];
export const CAMERA_META: Record<CameraId, { label: string; hint: string }> = {
  overhead: { label: '俯瞰', hint: '垂直俯视整张沙盘' },
  hero: { label: '英雄', hint: '低机位仰视卡牌，压迫感强' },
  march: { label: '行军', hint: '侧向平移，像镜头掠过队列' },
  duel: { label: '对垒', hint: '两卡对峙的正反打视角' },
  chronicle: { label: '编年', hint: '中景斜俯视，稳定叙事' },
  crown: { label: '全景', hint: '高处鸟瞰 + 轻微环绕' },
};

export interface Stage {
  layout: LayoutId;
  camera: CameraId;
  weather: WeatherId;
  terrain: TerrainId;
  timeOfDay: TimeOfDay;
  palette: PaletteId;
  /** 自动排布时的间距 */
  spacing?: number;
  /** 卡牌缩放 */
  cardScale?: number;
  showLabels?: boolean;
  vignette?: number;
  /** 画幅比例：录制与导出的构图基准 */
  aspect?: AspectId;
  /** 舞台背景使用程序插画（全屏铺底，位于地形之下） */
  backdropInk?: InkArtConfig;
}

export const ASPECTS = ['16:9', '9:16', '4:5', '1:1'] as const;
export type AspectId = (typeof ASPECTS)[number];

export const ASPECT_META: Record<AspectId, { label: string; ratio: number; hint: string }> = {
  '16:9': { label: '横屏 16:9', ratio: ASPECT_RATIO['16:9'], hint: 'B 站 / 视频号 / YouTube' },
  '9:16': { label: '竖屏 9:16', ratio: ASPECT_RATIO['9:16'], hint: '抖音 / 快手 / Reels' },
  '4:5': { label: '方图 4:5', ratio: ASPECT_RATIO['4:5'], hint: '小红书 / Instagram' },
  '1:1': { label: '正方 1:1', ratio: ASPECT_RATIO['1:1'], hint: '信息流封面' },
};

/* ---------------------------------- 主题 ---------------------------------- */

export interface Theme {
  name: string;
  palette: PaletteId;
  /** ink 水墨 / scroll 卷轴 / bronze 铜铸 / night 夜幕 */
  preset: 'ink' | 'scroll' | 'bronze' | 'night';
  accent: string;
  paper: string;
  fontHeading: string;
  fontBody: string;
}

export const DEFAULT_THEME: Theme = {
  name: '水墨·竹简',
  palette: 'ink',
  preset: 'ink',
  accent: '#c9a86a',
  paper: '#efe6d2',
  fontHeading: '"Noto Serif SC", "Songti SC", serif',
  fontBody: '"Noto Sans SC", "PingFang SC", sans-serif',
};

/* ---------------------------------- 剧本 ---------------------------------- */

export type Transition = 'fade' | 'cut' | 'sweep' | 'rise';
export type CardPose = 'enter' | 'focus' | 'stack' | 'aside' | 'return' | 'slam';
export type CaptionStyle = 'subtitle' | 'quote' | 'chapter';

export interface BeatBase {
  voiceover?: string;
  id: string;
  /** 秒。0.3 ~ 60 */
  duration: number;
  caption?: string;
  captionStyle?: CaptionStyle;
  transition?: Transition;
  /** 导演备注，不渲染 */
  note?: string;
}

export type Beat =
  | (BeatBase & { type: 'prologue'; title: string; subtitle?: string })
  | (BeatBase & { type: 'scene'; weather?: WeatherId; terrain?: TerrainId; timeOfDay?: TimeOfDay; palette?: PaletteId; camera?: CameraId })
  | (BeatBase & { type: 'card'; cardId: string; pose: CardPose; camera?: CameraId; detail?: boolean })
  | (BeatBase & { type: 'caption'; text: string; style?: CaptionStyle })
  | (BeatBase & { type: 'effect'; effect: EffectId; target?: string; intensity?: number; color?: string })
  | (BeatBase & { type: 'layout'; preset: LayoutId })
  | (BeatBase & { type: 'move'; cardId: string; x: number; z: number; rot?: number })
  | (BeatBase & { type: 'outro'; title: string; subtitle?: string; lines?: string[] });

export type BeatType = Beat['type'];

export interface Script {
  id: string;
  title: string;
  logline?: string;
  beats: Beat[];
  options?: {
    captions?: boolean;
    autoCamera?: boolean;
    /** 每秒帧数提示，录制时参考 */
    fps?: number;
  };
}

/* -------------------------------- 特效目录 -------------------------------- */

export const EFFECTS = [
  'rain', 'storm', 'fog', 'snow', 'fire', 'embers',
  'smoke', 'dust', 'leaves', 'motes', 'lightning', 'banners',
] as const;
export type EffectId = (typeof EFFECTS)[number];

export const EFFECT_META: Record<EffectId, { label: string; kind: string; hint: string }> = {
  rain: { label: '下雨', kind: '天气', hint: '细密雨丝，地面湿润反光' },
  storm: { label: '暴风雨', kind: '天气', hint: '斜雨 + 闪电 + 风压' },
  fog: { label: '雾气', kind: '天气', hint: '贴地流动的雾层' },
  snow: { label: '下雪', kind: '天气', hint: '缓慢飘落的雪片' },
  fire: { label: '战场火焰', kind: '战场', hint: '可指定卡牌为燃烧点' },
  embers: { label: '余烬火星', kind: '战场', hint: '上升的橙色火星' },
  smoke: { label: '浓烟', kind: '战场', hint: '上升翻滚的烟柱' },
  dust: { label: '沙尘', kind: '环境', hint: '贴地飞掠的尘土' },
  leaves: { label: '落叶', kind: '环境', hint: '旋转飘落的叶片' },
  motes: { label: '光尘', kind: '环境', hint: '缓缓浮动的金色微尘' },
  lightning: { label: '闪电', kind: '天气', hint: '瞬时天光与雷击' },
  banners: { label: '战旗', kind: '战场', hint: '四周翻飞的旌旗' },
};

/* --------------------------------- 牌组 --------------------------------- */

export interface Deck {
  id: string;
  title: string;
  subtitle?: string;
  era?: string;
  theme: Theme;
  stage: Stage;
  cards: Card[];
}

/* -------------------------------- 卡面装饰 -------------------------------- */

/** 右下角装饰物：独立透明 PNG，贴卡面右下角，样式级统一配置大小与显隐 */
export interface CardDecoration {
  /** 图片地址（/api/card-media/...） */
  asset: string;
  /** 宽度占卡面宽度比例 0.15~0.8 */
  scale: number;
  /** 是否显示 */
  visible: boolean;
  /** 水平位置：装饰物右缘距卡右缘的比例（0=贴右缘，越大越往左）；默认 0 */
  offsetX?: number;
  /** 垂直位置：装饰物底缘距卡底缘的比例（0=贴底缘，越大越往上）；默认 0 */
  offsetY?: number;
}

/**
 * 姓名印章的印文样式：复用 /text-editor「文本」页的全部文字属性，但不含文案、
 * 位置与动画。尺寸类字段沿用文字编辑器的口径 —— 卡面短边（=卡宽）的百分比。
 *
 * 内边距 padX/padY 只决定印文到印章边框的留白，不参与字号与字距计算。
 */
export interface NameSealText {
  fontId: string;
  fontFamily: string;
  fontVariant: 'normal' | 'italic';
  color: string;
  /** 字号：卡面短边 1–100% */
  size: number;
  weight: number;
  direction: 'horizontal' | 'vertical';
  align: 'left' | 'center' | 'right';
  /** 字间距：卡面短边百分比；竖排时加到纵向步进上 */
  letterSpacing: number;
  stroke: boolean;
  strokeColor: string;
  strokeWidth: number;
  shadow: boolean;
  shadowColor: string;
  shadowOpacity: number;
  shadowX: number;
  shadowY: number;
  shadowBlur: number;
  textBg: boolean;
  textBgColor: string;
  textBgPadding: number;
  textBgRadius: number;
}

/** 姓名印章位置、内边距与印文样式：位置量全部以卡宽比例表示 */
export interface NameSealPlacement {
  /** 印章右缘距内金线右边的距离（0=贴内金线，越大越往左），可在卡面内容区内任意取值 */
  insetX: number;
  /** 印章上缘距内金线上边的距离（0=贴内金线，越大越往下）；以卡宽为单位，故可超过 1 */
  insetY: number;
  /** 印文到印章左右边框的内边距；只改变印章宽度，不影响字号与字距 */
  padX: number;
  /** 印文到印章上下边框的内边距；只改变印章高度，不影响字号与字距 */
  padY: number;
  /** 印文样式；旧样式缺字段时按 DEFAULT_NAME_SEAL_TEXT 渲染 */
  text?: NameSealText;
}

/** 保持旧卡面观感的印文默认值：竖排朱印、米金字、轻阴影 */
export const DEFAULT_NAME_SEAL_TEXT: NameSealText = {
  fontId: 'noto-serif-sc',
  fontFamily: 'Noto Serif SC',
  fontVariant: 'normal',
  color: '#f7e6cf',
  size: 7.1,
  weight: 700,
  direction: 'vertical',
  align: 'left',
  letterSpacing: 0,
  stroke: false,
  strokeColor: '#0b0d13',
  strokeWidth: 0.6,
  shadow: true,
  shadowColor: '#000000',
  shadowOpacity: 65,
  shadowX: 0,
  shadowY: 0,
  shadowBlur: 0.8,
  textBg: false,
  textBgColor: '#7c6cff',
  textBgPadding: 1.5,
  textBgRadius: 1,
};

const clampTextNum = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

const safeTextColor = (v: unknown, fallback: string) =>
  typeof v === 'string' && v.length <= 40 && /^(#|rgba?\()/i.test(v.trim()) ? v.trim() : fallback;

/** 规范化印文配置：新旧样式、API 输入、渲染链路共用同一套兜底值 */
export function normalizeNameSealText(input?: Partial<NameSealText> | null): NameSealText {
  if (!input || typeof input !== 'object') return { ...DEFAULT_NAME_SEAL_TEXT };
  const raw = input as Record<string, unknown>;
  const d = DEFAULT_NAME_SEAL_TEXT;
  const enumOf = <T extends string>(key: string, allowed: readonly T[], fallback: T): T =>
    typeof raw[key] === 'string' && (allowed as readonly string[]).includes(raw[key] as string)
      ? raw[key] as T : fallback;
  return {
    fontId: typeof raw.fontId === 'string' && raw.fontId.length <= 60 ? raw.fontId : d.fontId,
    fontFamily: typeof raw.fontFamily === 'string' && raw.fontFamily.length <= 80 ? raw.fontFamily : d.fontFamily,
    fontVariant: enumOf('fontVariant', ['normal', 'italic'] as const, d.fontVariant),
    color: safeTextColor(raw.color, d.color),
    size: clampTextNum(raw.size, 1, 100, d.size),
    weight: clampTextNum(raw.weight, 100, 900, d.weight),
    direction: enumOf('direction', ['horizontal', 'vertical'] as const, d.direction),
    align: enumOf('align', ['left', 'center', 'right'] as const, d.align),
    letterSpacing: clampTextNum(raw.letterSpacing, -5, 20, d.letterSpacing),
    stroke: typeof raw.stroke === 'boolean' ? raw.stroke : d.stroke,
    strokeColor: safeTextColor(raw.strokeColor, d.strokeColor),
    strokeWidth: clampTextNum(raw.strokeWidth, 0, 4, d.strokeWidth),
    shadow: typeof raw.shadow === 'boolean' ? raw.shadow : d.shadow,
    shadowColor: safeTextColor(raw.shadowColor, d.shadowColor),
    shadowOpacity: clampTextNum(raw.shadowOpacity, 0, 100, d.shadowOpacity),
    shadowX: clampTextNum(raw.shadowX, -10, 10, d.shadowX),
    shadowY: clampTextNum(raw.shadowY, -10, 10, d.shadowY),
    shadowBlur: clampTextNum(raw.shadowBlur, 0, 12, d.shadowBlur),
    textBg: typeof raw.textBg === 'boolean' ? raw.textBg : d.textBg,
    textBgColor: safeTextColor(raw.textBgColor, d.textBgColor),
    textBgPadding: clampTextNum(raw.textBgPadding, 0, 8, d.textBgPadding),
    textBgRadius: clampTextNum(raw.textBgRadius, 0, 8, d.textBgRadius),
  };
}

/* --------------------------------- 卡背 --------------------------------- */

/**
 * 卡背的「代码预设」直接取自程序插画系列（src/cards/inkArt.ts），不依赖外部素材。
 * polar-star-trails 已从卡背专属预设归类为程序插画的一支，旧数据 id 保持不变。
 */
export const BACK_PRESETS = ['polar-star-trails', 'ink-wash', 'ink-battlefield'] as const;
export type BackPresetId = (typeof BACK_PRESETS)[number];

export const BACK_PRESET_META: Record<BackPresetId, { label: string; hint: string; animated: boolean }> = {
  'polar-star-trails': {
    label: '极地星轨',
    hint: '极地夜空长曝光：同心圆弧缓慢转动，星野环绕天极，雪原与极光压在底部',
    animated: true,
  },
  'ink-wash': {
    label: '水墨山水',
    hint: '远山、雾带、淡日与水波；程序化水墨，不占素材',
    animated: false,
  },
  'ink-battlefield': {
    label: '战后战场',
    hint: '残阳、平原剑阵与战后余火；程序化水墨，不占素材',
    animated: false,
  },
};

/** 卡背来源：图片 / 预设 / 未设置（走程序化默认卡背） */
export type BackMode = 'image' | 'preset';

/**
 * 卡背样式：与卡面样式（CardStyle）完全独立的一份数据。
 *
 * 一张卡用哪张卡背，只由它的「所属势力」决定 —— 每个势力建一份卡背，
 * 名字直接用势力名（魏 / 蜀 / 吴…）。没有势力、或该势力没建卡背时用「通用」那份。
 * 这样一叠牌翻过来，背面自动按势力分开，不需要逐张设置。
 */
export interface BackStyle {
  id: string;
  /** 卡背名：直接用势力名；通用卡背为「通用」 */
  name: string;
  /** 归属势力；通用卡背为空 */
  faction?: string;
  /** 卡背来源：代码预设 / 上传图片 */
  mode: BackMode;
  /** 代码预设 id（mode = 'preset'） */
  preset?: BackPresetId;
  /** 上传的卡背图地址（mode = 'image'） */
  image?: string;
  /** 星盘盘面色；空则用该势力的代表色（FACTION_COLORS） */
  disk?: string;
  /** 是否在星盘中央刻势力字；缺省 true（通用卡背没有势力，自然不刻） */
  showFaction?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const DEFAULT_BACK_NAME = '通用';

/**
 * 按势力挑卡背：精确同名 → 包含关系（「曹魏」拿到魏的卡背）→ 通用卡背。
 * 返回 null 表示一份卡背都没有（调用方回落到程序化卡背）。
 */
export function matchBackStyle<T extends { faction?: string; name?: string }>(
  faction: string | null | undefined,
  list: readonly T[],
): T | null {
  const text = (faction ?? '').trim();
  if (text) {
    const exact = list.find((b) => b.faction === text || b.name === text);
    if (exact) return exact;
    const loose = list.find((b) => b.faction && text.includes(b.faction));
    if (loose) return loose;
  }
  return list.find((b) => !b.faction || b.name === DEFAULT_BACK_NAME) ?? null;
}

/** 卡背实际使用的盘面色：显式配置 > 势力代表色 > 默认金 */
export function backDiskColor(back?: BackStyle | null): string {
  if (back?.disk && isHexColor(back.disk)) return back.disk;
  return resolveFactionDisk(back?.faction ?? null, null);
}

/** 卡背实际使用的画面来源：上传的图 / 代码预设 / 程序化默认 */
export function resolveBackSource(back?: BackStyle | null):
  { mode: 'image'; url: string } | { mode: 'preset'; preset: BackPresetId } | { mode: 'default' } {
  if (!back) return { mode: 'default' };
  const hasImage = typeof back.image === 'string' && back.image.length > 0;
  const hasPreset = isBackPresetId(back.preset);
  if (back.mode === 'image' && hasImage) return { mode: 'image', url: back.image! };
  if (back.mode === 'preset' && hasPreset) return { mode: 'preset', preset: back.preset! };
  if (hasImage) return { mode: 'image', url: back.image! };
  if (hasPreset) return { mode: 'preset', preset: back.preset! };
  return { mode: 'default' };
}

/**
 * 势力字段的常用值。只是输入时的快捷选项，允许填任意文本
 * （三国之外的题材可能是「幕府」「骑士团」「北洋」）。
 */
export const FACTION_SUGGESTIONS = ['魏', '蜀', '吴', '群', '汉', '晋'] as const;

/**
 * 各势力的代表色：现在是「星盘盘面」的颜色（字统一为白色）。
 * 取色沿用三国题材最通行的约定（魏蓝、蜀赤、吴青、群素银、汉朱、晋紫）。
 */
export const FACTION_COLORS: Record<string, string> = {
  魏: '#a8ccf2',
  蜀: '#ff9d5c',
  吴: '#9ee85c',
  群: '#d4d4d8',
  汉: '#f2705a',
  晋: '#cda2f2',
};
/** 没有专属色的势力（自定义名，如「西凉」「幕府」）回落成这个盘色 */
export const DEFAULT_FACTION_COLOR = '#f0c96a';

/** 势力名过长会撑破星盘内环，超出部分截断 */
export const MAX_FACTION_CHARS = 4;

/** 星盘盘面色：按势力逐项覆盖（键为势力名，值 #rgb / #rrggbb） */
export type FactionDiskColors = Record<string, string>;

export const isHexColor = (v: unknown): v is string =>
  typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);

/**
 * 取某张卡星盘盘面的颜色：先按全名，再按包含关系（「曹魏」拿到魏的盘色），
 * 都没配就用势力代表色，未知势力回落成金色。
 */
export function resolveFactionDisk(
  faction?: string | null,
  override?: FactionDiskColors | null,
): string {
  const text = faction ?? '';
  if (override) {
    if (isHexColor(override[text])) return override[text];
    for (const k of FACTION_SUGGESTIONS) {
      if (text.includes(k) && isHexColor(override[k])) return override[k];
    }
  }
  if (isHexColor(FACTION_COLORS[text])) return FACTION_COLORS[text];
  for (const k of FACTION_SUGGESTIONS) {
    if (text.includes(k)) return FACTION_COLORS[k];
  }
  return DEFAULT_FACTION_COLOR;
}

export const isBackPresetId = (v: unknown): v is BackPresetId =>
  typeof v === 'string' && (BACK_PRESETS as readonly string[]).includes(v);

/** 一套卡面装饰样式：正面框（透明开窗）+ 卡背 + 右下角装饰物 + 姓名印章位置 */
export interface CardStyle {
  id: string;
  name: string;
  /** 说明文字 */
  description?: string;
  /* ------------------------------ 正面 ------------------------------ */
  /** 正面框图片地址（透明开窗叠在立绘上）；空则沿用程序化边框 */
  frontFrame?: string;
  /** 右下角装饰物 */
  decoration?: CardDecoration;
  /** 姓名印章位置；缺省时 insetX/insetY 均为 DEFAULT_NAME_SEAL_INSET */
  nameSeal?: NameSealPlacement;
  /* ------------------------------ 背面（已废弃） ------------------------------
   * 卡背已拆成独立的 BackStyle：一套卡背按势力归属，卡只按自己的 faction 去匹配。
   * 下面这些字段只为旧数据保留（不删用户素材），渲染链路不再读取它们。
   */
  /** @deprecated 旧卡背图；已迁移到 BackStyle */
  back?: string;
  /** @deprecated 旧卡背预设；已迁移到 BackStyle */
  backPreset?: BackPresetId;
  /** @deprecated 旧卡背来源；已迁移到 BackStyle */
  backMode?: BackMode;
  /** @deprecated 旧「是否刻势力字」开关；已迁移到 BackStyle.showFaction */
  backFaction?: boolean;
  /** @deprecated 旧逐势力盘色表；已迁移到 BackStyle.disk */
  factionDisk?: FactionDiskColors;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * 解析一套样式实际使用的卡背来源。
 * 页面预览、3D 贴图、服务端导出都从这里取值，保证"一个样式只有一张卡背"。
 */
export function resolveBackFace(style?: CardStyle | null):
  { mode: 'image'; url: string } | { mode: 'preset'; preset: BackPresetId } | { mode: 'default' } {
  if (!style) return { mode: 'default' };
  const hasImage = typeof style.back === 'string' && style.back.length > 0;
  const hasPreset = isBackPresetId(style.backPreset);
  if (style.backMode === 'preset' && hasPreset) return { mode: 'preset', preset: style.backPreset! };
  if (style.backMode === 'image' && hasImage) return { mode: 'image', url: style.back! };
  // 没有显式来源时按"图片优先、预设兜底"的老数据兼容
  if (hasImage) return { mode: 'image', url: style.back! };
  if (hasPreset) return { mode: 'preset', preset: style.backPreset! };
  return { mode: 'default' };
}

/**
 * 卡面只从「卡面样式」读取与渲染（项目规范）：
 * 每张卡的 `styleId` 必须指向 `styles` 里的一条 CardStyle，边框 / 装饰物 / 姓名印章位置全部由它提供。
 * 卡上没有引用（旧数据、脚本直写 JSON、AI 生成的牌组）时，一律落到这套默认样式，
 * 而不是绕过样式走一套硬编码的兜底参数 —— 否则同一张卡会在不同入口长出不同的脸。
 */
export const DEFAULT_CARD_STYLE_NAME = '通用';

/** 从样式表里挑默认样式：「通用」优先，没有就取第一条；样式表为空才返回 undefined */
export function pickDefaultCardStyleId(styles?: { id: string; name?: string }[] | null): string | undefined {
  if (!styles?.length) return undefined;
  return (styles.find((s) => s.name === DEFAULT_CARD_STYLE_NAME) ?? styles[0]).id;
}

export const DEFAULT_DECORATION_SCALE = 0.42;
/** 姓名印章到内金线的默认留白（卡宽比例），上/右同值 */
export const DEFAULT_NAME_SEAL_INSET = 0.009;
/** 姓名印章留白上限（卡宽比例）。印章可在卡面内容区内任意摆放，绘制时按卡面边界夹取，
 * 这里只是数据兜底（Y 轴以卡宽为单位，卡高为 1.5 倍卡宽，所以上限大于 1） */
export const MAX_NAME_SEAL_INSET = 1.5;
/** 印文到印章左右边框的默认内边距 */
export const DEFAULT_NAME_SEAL_PAD_X = 0.014;
/** 印文到印章上下边框的默认内边距 */
export const DEFAULT_NAME_SEAL_PAD_Y = 0.016;
/** 印章内边距范围（卡宽比例） */
export const MIN_NAME_SEAL_PAD = 0.006;
export const MAX_NAME_SEAL_PAD = 0.06;

export interface Project {
  schemaVersion: number;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  deck: Deck;
  script: Script;
  /** 封面：第一张人物卡或自定义 */
  cover?: string;
}

/* ------------------------------- 默认常量 ------------------------------- */

export const DEFAULT_STAGE: Stage = {
  layout: 'arc',
  camera: 'chronicle',
  weather: 'clear',
  terrain: 'plain',
  timeOfDay: 'dusk',
  palette: 'ink',
  spacing: 1,
  cardScale: 1,
  showLabels: true,
  vignette: 0.55,
  aspect: '16:9',
};

export const BEAT_META: Record<BeatType, { label: string; color: string }> = {
  prologue: { label: '片头', color: '#c9a86a' },
  scene: { label: '场景', color: '#7fb6a4' },
  card: { label: '卡牌', color: '#e0b070' },
  caption: { label: '旁白', color: '#a9b4c4' },
  effect: { label: '特效', color: '#e0894f' },
  layout: { label: '调度', color: '#8fa8d8' },
  move: { label: '走位', color: '#a89ad8' },
  outro: { label: '片尾', color: '#c9a86a' },
};

export const POSE_META: Record<CardPose, { label: string; hint: string }> = {
  slam: { label: '砸落', hint: '卡牌从高空砸在沙盘上，适合强登场' },
  enter: { label: '入场', hint: '卡牌从侧面滑入自己的位置' },
  focus: { label: '放大', hint: '飞到镜头前，展开详细讲解面板' },
  stack: { label: '叠放', hint: '围绕主角收拢成牌阵' },
  aside: { label: '让位', hint: '退到画面侧边，给旁白留空间' },
  return: { label: '归位', hint: '回到沙盘布局中' },
};

export const CAPTION_STYLE_META: Record<CaptionStyle, { label: string }> = {
  subtitle: { label: '字幕' },
  quote: { label: '引文' },
  chapter: { label: '章节' },
};
