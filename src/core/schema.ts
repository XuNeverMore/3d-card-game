/**
 * 史卡 STAGECRAFT — 核心数据模型
 * 这是整个系统唯一的"真相来源"：卡牌、剧本、舞台、主题都用纯 JSON 描述。
 * 视频画面只是这份 JSON 的一个渲染结果，因此同一份牌组可以被反复渲染、复用、分享给 agent。
 */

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
}

export const ASPECTS = ['16:9', '9:16', '4:5', '1:1'] as const;
export type AspectId = (typeof ASPECTS)[number];

export const ASPECT_META: Record<AspectId, { label: string; ratio: number; hint: string }> = {
  '16:9': { label: '横屏 16:9', ratio: 16 / 9, hint: 'B 站 / 视频号 / YouTube' },
  '9:16': { label: '竖屏 9:16', ratio: 9 / 16, hint: '抖音 / 快手 / Reels' },
  '4:5': { label: '方图 4:5', ratio: 4 / 5, hint: '小红书 / Instagram' },
  '1:1': { label: '正方 1:1', ratio: 1, hint: '信息流封面' },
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

/** 姓名印章位置与内边距：全部以卡宽比例表示 */
export interface NameSealPlacement {
  /** 印章右缘距内金线右边的距离（0=贴内金线，越大越往左） */
  insetX: number;
  /** 印章上缘距内金线上边的距离（0=贴内金线，越大越往下） */
  insetY: number;
  /** 印文到印章左右边框的内边距；越大字越小 */
  padX: number;
  /** 印文到印章上下边框的内边距；越大印章越高 */
  padY: number;
}

/** 一套卡面装饰样式：正面框（透明开窗）+ 卡背 + 右下角装饰物 + 姓名印章位置 */
export interface CardStyle {
  id: string;
  name: string;
  /** 说明文字 */
  description?: string;
  /** 正面框图片地址（透明开窗叠在立绘上）；空则沿用程序化边框 */
  frontFrame?: string;
  /** 卡背图片地址；空则沿用程序化卡背 */
  back?: string;
  /** 右下角装饰物 */
  decoration?: CardDecoration;
  /** 姓名印章位置；缺省时 insetX/insetY 均为 DEFAULT_NAME_SEAL_INSET */
  nameSeal?: NameSealPlacement;
  createdAt?: string;
  updatedAt?: string;
}

export const DEFAULT_DECORATION_SCALE = 0.42;
/** 姓名印章到内金线的默认留白（卡宽比例），上/右同值 */
export const DEFAULT_NAME_SEAL_INSET = 0.009;
/** 姓名印章留白上限，防止拖出卡面 */
export const MAX_NAME_SEAL_INSET = 0.5;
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
