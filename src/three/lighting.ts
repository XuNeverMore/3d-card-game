/**
 * 舞台用光的唯一真相来源（纯数据，不依赖 three）。
 *
 * 放在单独模块里，是为了让「离线预览脚本」与「单元测试」都能直接读到同一份数值：
 * Scene.tsx 只负责把这里的光照参数插值到 Three 的灯上，不再自己维护一套常量。
 *
 * 设计基调：**自然日光**。过去全场只有 0.28 环境光 + 很浓的雾，
 * 沙盘在暗背景里几乎看不见；现在亮度主要交给天光（半球光）与主光，
 * 环境光只负责「没有死黑」，雾色跟着天光走、密度很薄。
 */
import type { PaletteId, TimeOfDay } from '../core/schema';

export interface PaletteLight {
  /** 主光颜色（太阳） */
  key: string;
  /** 天光颜色（半球光上方） */
  sky: string;
  /** 地面反射光（半球光下方） */
  ground: string;
  /** 冷补光 */
  fill: string;
  /** 轮廓光 */
  rim: string;
  /** 雾色 / 远景底色 */
  fog: string;
}

/**
 * 调色板只改「色温与气质」：主光、天光、雾都偏同一个家族，
 * 但每一套都保持在白天的亮度区间，不会再出现某个色系天生就黑的情况。
 */
export const PALETTE_LIGHT: Record<PaletteId, PaletteLight> = {
  ink: { key: '#fff3dd', sky: '#b9c8d8', ground: '#8d7f66', fill: '#c7d6e6', rim: '#dceaf5', fog: '#c8c4b4' },
  ember: { key: '#ffd7a6', sky: '#e0b295', ground: '#8a5c40', fill: '#d9a67f', rim: '#ffc58a', fog: '#d6b39a' },
  jade: { key: '#e9f7f0', sky: '#a9d2c4', ground: '#6f8f7c', fill: '#bfe4d4', rim: '#d8f6e8', fog: '#bcd2c8' },
  gold: { key: '#fff0c8', sky: '#e6d3a8', ground: '#8f7c52', fill: '#e8d5a6', rim: '#ffe2a6', fog: '#d8c9a8' },
  slate: { key: '#eef4ff', sky: '#b3c3d9', ground: '#77808c', fill: '#c9d8ee', rim: '#dfeaff', fog: '#c2c8d0' },
  violet: { key: '#f3e9ff', sky: '#c4b3dd', ground: '#82708f', fill: '#d8c8f0', rim: '#e8dcff', fog: '#c8bed6' },
};

export interface TimeLight {
  /** 主光强度 */
  intensity: number;
  color: string;
  /** 天光强度（半球光） */
  sky: number;
  /** 雾密度（自然光场景要薄） */
  fogDensity: number;
  sun: [number, number, number];
  /** 轮廓光强度 */
  rim: number;
  /** 冷补光强度 */
  fill: number;
}

export const TIME_LIGHT: Record<TimeOfDay, TimeLight> = {
  dawn: { intensity: 3.2, color: '#ffd2a0', sky: 0.95, fogDensity: 0.009, sun: [-7.5, 6.4, 5.2], rim: 1.15, fill: 0.78 },
  day: { intensity: 4.0, color: '#fff6e6', sky: 1.1, fogDensity: 0.0055, sun: [-5.5, 10.5, 4.5], rim: 1.15, fill: 0.78 },
  dusk: { intensity: 3.5, color: '#ffc493', sky: 0.88, fogDensity: 0.009, sun: [-8.5, 4.6, -2.6], rim: 1.15, fill: 0.78 },
  night: { intensity: 1.5, color: '#aec2ec', sky: 0.5, fogDensity: 0.015, sun: [5.5, 7, -6], rim: 1.5, fill: 0.42 },
};

/** 环境光强度（只负责「没有死黑」） */
export const SCENE_AMBIENT = 0.32;

/** 天气对雾的加成（自然光场景里也要克制，浓雾天气同样不能把地貌糊死） */
export const WEATHER_FOG: Record<string, number> = {
  clear: 0,
  rain: 0.018,
  storm: 0.026,
  snow: 0.022,
  // 雾天取本地更薄的一档：配合 GroundFog 降透明度和卡面材质 fog=false，避免遮住放大的卡
  fog: 0.026,
  sand: 0.032,
  embers: 0.01,
};
