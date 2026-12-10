/**
 * FXLab 运行时契约的最小本地副本。
 * 目标项目没有特效目录/manifest 体系，这里只保留移植模块需要的类型形状。
 */

export interface ParamDef {
  key: string;
  label: string;
  type: string;
  default: unknown;
  maxLength?: number;
  group?: string;
  description?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export interface EffectManifest {
  [key: string]: unknown;
}

export interface EffectContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  time: number;
  params: Record<string, unknown>;
  utils: { layout: { safe: { x: number; y: number; w: number; h: number } } };
}

export interface EffectModule {
  render: (context: EffectContext) => void;
  debugBounds?: (context: EffectContext) => unknown[];
}
