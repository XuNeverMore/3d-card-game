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
import type { CardFxId } from '../fx/catalog';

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
  cardFxReplayKey?: number;
}

/* --------------------------------- 舞台环境 --------------------------------- */

export interface SimStageEnv {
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

export interface SimText {
  id: string;
  text: string;
  x: number;   // 屏幕百分比 0..1
  y: number;   // 屏幕百分比 0..1
  z?: number;  // 三维深度（相机方向），0 = 贴近相机
  fontSize: number;  // px
  color: string;
  fontFamily: string;
  fontWeight: 'normal' | 'bold' | '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900';
  align: 'left' | 'center' | 'right';
  opacity: number;
  visible: boolean;
}

/* --------------------------------- 特效 --------------------------------- */

export interface SimEffect {
  id: string;
  effect: EffectId;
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
  | { type: 'EDIT_ANIMATION'; update: (a: Animation) => Animation }
  | { type: 'ADD_CARD'; card: SimCard }
  | { type: 'REMOVE_CARD'; id: string }
  | { type: 'SET_CARD'; id: string; patch: Partial<Omit<SimCard, 'id' | 'card' | 'selected'>> }
  | { type: 'SELECT_CARD'; id: string | null }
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
