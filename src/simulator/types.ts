/**
 * 舞台模拟器（Stage Simulator）类型定义
 *
 * 本模块完全独立于「项目/时间轴」体系，只保留舞台渲染所需的最小数据。
 * 目的：把 CardMesh / terrain / lighting / effects 等 3D 核心封装成一个可复用的
 * React 组件，供其他项目直接引入，用于卡牌预览、特效试看、运镜调试等场景。
 */

import type {
  Card, PaletteId, TerrainId, TimeOfDay, WeatherId, EffectId,
} from '../core/schema';
import { emptyAnimation, type Animation } from './animation';
import type { AnimConfig } from '../lib/animation/types';
import type { CardFxId } from '../fx/catalog';
import type { FxParamValues } from '../fx/params';

// 向外再导出一次，供控制面板等直接从 ./types 一站式引入
export type { TerrainId, WeatherId, TimeOfDay, PaletteId, EffectId };

/* --------------------------------- 卡牌实例 --------------------------------- */

/** 舞台上的一张卡牌实例（与项目卡分离，只保留可调度字段） */
export interface SimCard {
  id: string;
  /** 卡牌数据（可从导入/上传获得） */
  card: Card;
  /** 世界坐标 */
  x: number;
  y: number;
  z: number;
  /** 欧拉角（弧度） */
  rx: number;
  ry: number;
  rz: number;
  /** 缩放 */
  s: number;
  /** 不透明度 0..1 */
  o: number;
  /** 是否选中（用于编辑面板高亮） */
  selected: boolean;
  /** 卡牌自身特效（来自 src/fx/catalog.ts 的 CARD_FX，与舞台特效分离） */
  cardFx?: CardFxId;
  /** 卡牌特效的播放速度倍率，1 为原速（缺省按 1 处理） */
  cardFxSpeed?: number;
  /** 卡牌特效的自定义颜色（hex，缺省按特效默认色处理，如沙化的沙黄） */
  cardFxColor?: string;
  /**
   * 卡牌特效的可调参数（key 见 src/fx/params.ts）。
   * 未设置的项按「用户保存的默认值 → 参数表默认值」补齐，越界值在解析时收敛。
   */
  cardFxParams?: FxParamValues;
  cardFxReplayKey?: number;
}

/* --------------------------------- 舞台环境 --------------------------------- */

export interface SimStageEnv {
  renderMode?: '2d' | '3d';
  /** 地形类型 */
  terrain: TerrainId;
  /** 天气 */
  weather: WeatherId;
  /** 时段（决定光照） */
  timeOfDay: TimeOfDay;
  /** 调色板（决定卡牌/光照色调） */
  palette: PaletteId;
  /** 舞台贴图 URL（空则用程序化底色） */
  stageTexture?: string;
  /** 舞台贴图混合强度 0..1 */
  stageTextureMix: number;
  /** 从镜头朝向舞台的平行光 */
  cameraFillEnabled?: boolean;
  cameraFillIntensity?: number;
  cameraFillColor?: string;
  /** 对已渲染舞台做保色提亮，单位 EV。 */
  exposureEV?: number;
}

/* --------------------------------- 相机/运镜 --------------------------------- */

export interface SimCamera {
  /** 相机位置 */
  px: number;
  py: number;
  pz: number;
  /** 注视点 */
  tx: number;
  ty: number;
  tz: number;
  /** 视场角 */
  fov: number;
  /** 是否启用轨道控制器（鼠标拖拽旋转） */
  orbit: boolean;
}

/* --------------------------------- 文字元素 --------------------------------- */

export interface ClipRange { startFrame: number; endFrame: number }

/**
 * 舞台文字元素：与文字编辑器的模板配置共用全部样式字段。
 * 尺寸字段一律按「画面短边的百分比」表达；x/y 为画面百分比 0..100。
 * 旧存档的 fontSize(px) / fontWeight / opacity 保留为可选字段，载入时迁移。
 */
export interface SimText {
  id: string;
  clip?: ClipRange;
  z?: number;  // 三维深度（相机方向），0 = 贴近相机
  visible: boolean;
  text: string;
  fontId: string;
  fontFamily: string;
  fontVariant: 'normal' | 'italic';
  color: string;
  /** 字号：画面短边百分比 1..100 */
  size: number;
  x: number;   // 屏幕百分比 0..100
  y: number;   // 屏幕百分比 0..100
  weight: number;
  direction: 'horizontal' | 'vertical';
  align: 'left' | 'center' | 'right';
  /** 字间距：短边百分比，可为负值 */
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
  /** 模板动画：入场 / 出场与停留时长（模拟器本身的时间轴仍独立） */
  hold: number;
  anim: AnimConfig;
  /** 套用模板时记录来源 id；配置已是副本，后续修改不回写模板 */
  templateId?: string;
  /** @deprecated 旧存档字段，载入时迁移 */
  fontSize?: number;
  /** @deprecated */
  fontWeight?: string;
  /** @deprecated */
  opacity?: number;
}

export const DEFAULT_SIM_TEXT: Omit<SimText, 'id' | 'clip'> = {
  visible: true,
  text: '新文字',
  fontId: 'noto-sans-sc',
  fontFamily: 'Noto Sans SC',
  fontVariant: 'normal',
  color: '#efe6d6',
  size: 12,
  x: 50,
  y: 50,
  weight: 500,
  direction: 'horizontal',
  align: 'center',
  letterSpacing: 0,
  stroke: false,
  strokeColor: '#0b0d13',
  strokeWidth: 0.6,
  shadow: false,
  shadowColor: '#000000',
  shadowOpacity: 60,
  shadowX: 0.5,
  shadowY: 0.5,
  shadowBlur: 2,
  textBg: false,
  textBgColor: '#7c6cff',
  textBgPadding: 1.5,
  textBgRadius: 1,
  hold: 1.4,
  anim: {
    enter: { kind: 'fade', direction: 'up', distance: 1, scale: 0.6, duration: 0.6, easing: 'ease-out' },
    exit: { kind: 'fade', direction: 'up', distance: 1, scale: 0.6, duration: 0.6, easing: 'ease-in' },
  },
};

/* --------------------------------- 特效 --------------------------------- */

export interface SimEffect {
  id: string;
  effect: EffectId;
  /** 帧区间含起点、不含终点。旧存档省略时覆盖整个时间轴。 */
  clip?: ClipRange;
  /** 强度 0..1 */
  strength: number;
  /** 目标卡牌 id（空则全场/居中） */
  target?: string;
  /** 特效颜色覆盖 */
  color?: string;
  visible: boolean;
}

/* --------------------------------- 模拟器完整状态 --------------------------------- */

export interface SimulatorState {
  /** 透明图层的位置以底边中心为锚点，高度使用舞台世界单位。 */
  layers?: SimImageLayer[];
  animation?: Animation;
  /** 舞台上的卡牌 */
  cards: SimCard[];
  /** 菜单中的卡牌库（已从牌库导入，尚未拖入舞台） */
  libraryCards: SimCard[];
  env: SimStageEnv;
  camera: SimCamera;
  texts: SimText[];
  effects: SimEffect[];
  /** 播放/暂停（影响特效动画与水面波动） */
  playing: boolean;
  /** 播放速度倍率 */
  speed: number;
  /** 已选中的卡牌 id */
  selectedCardId: string | null;
  /** 是否显示控制面板 */
  showControls: boolean;
  /** 当前卡牌缩放预设值（拖入舞台/统一缩放时使用） */
  scalePreset: number;
}

/* --------------------------------- 默认值 --------------------------------- */

export const CAMERA_FILL_DEFAULTS = {
  cameraFillEnabled:false, cameraFillIntensity:1.5, cameraFillColor:'#ffffff',
};

export const DEFAULT_SIM_STATE: SimulatorState = {
  cards: [],
  libraryCards: [],
  animation: emptyAnimation(),
  env: {
    terrain: 'plain',
    weather: 'clear',
    timeOfDay: 'day',
    palette: 'ink',
    stageTexture: undefined,
    stageTextureMix: 0.5,
    renderMode: '3d',
    ...CAMERA_FILL_DEFAULTS,
    exposureEV: 0,
  },
  camera: {
    px: 0, py: 12, pz: 14,
    tx: 0, ty: 0, tz: 0,
    fov: 34,
    orbit: true,
  },
  texts: [],
  effects: [],
  playing: true,
  speed: 1,
  selectedCardId: null,
  showControls: true,
  scalePreset: 1,
};

/* --------------------------------- 事件类型 --------------------------------- */

export type SimulatorAction =
  | { type: 'SET_LAYER'; id: string; patch: Partial<SimImageLayer> }
  | { type: 'ADD_LAYER'; layer: SimImageLayer }
  | { type: 'REMOVE_LAYER'; id: string }
  | { type: 'EDIT_ANIMATION'; update: (a: Animation) => Animation }
  | { type: 'ADD_CARD'; card: SimCard }
  | { type: 'REMOVE_CARD'; id: string }
  | { type: 'SET_CARD'; id: string; patch: Partial<Omit<SimCard, 'id' | 'card' | 'selected'>> }
  | { type: 'SELECT_CARD'; id: string | null }
  | { type: 'SELECT_CARDS'; ids: string[] }
  | { type: 'ADD_TO_LIBRARY'; card: SimCard }
  | { type: 'ADD_MANY_TO_LIBRARY'; cards: SimCard[] }
  | { type: 'DRAG_TO_STAGE'; cardId: string }
  | { type: 'REMOVE_FROM_STAGE'; id: string }
  | { type: 'SET_SCALE_PRESET'; value: number }
  | { type: 'LOAD_STATE'; state: SimulatorState }
  | { type: 'SET_ENV'; patch: Partial<SimStageEnv> }
  | { type: 'SET_CAMERA'; patch: Partial<SimCamera> }
  | { type: 'ADD_TEXT'; text: SimText }
  | { type: 'REMOVE_TEXT'; id: string }
  | { type: 'SET_TEXT'; id: string; patch: Partial<SimText> }
  | { type: 'ADD_EFFECT'; effect: SimEffect }
  | { type: 'REMOVE_EFFECT'; id: string }
  | { type: 'SET_EFFECT'; id: string; patch: Partial<SimEffect> }
  | { type: 'SET_PLAYING'; playing: boolean }
  | { type: 'SET_SPEED'; speed: number }
  | { type: 'RESET' };

export interface SimImageLayer {
  id: string;
  name: string;
  src: string;
  x: number;
  y: number;
  z: number;
  height: number;
  opacity: number;
  groundShadow?: boolean;
}
