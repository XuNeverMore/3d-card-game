/**
 * 程序插画舞台预设（2D 背景）——模拟器里可直接点选的一组舞台贴图。
 *
 * 每个预设指向 inkArt.ts 里的一个程序插画系列，复用同一套 draw 函数：
 * 浏览器卡面、卡背、舞台背景、PNG 导出共用绘制代码。
 *
 * stageTexture 里存的不是大段 Data URI，而是一个短 scheme：stage:<presetId>。
 * Simulator 识别该 scheme 后用离屏 canvas 现画一张 THREE.Texture；
 * 动态预设按模拟器的播放帧绘制，录制与预览共用同一相位。
 */
import { drawInkArt } from './inkArt';
import type { InkArtConfig, PaletteId } from '../core/schema';

export interface StagePreset {
  id: string;
  name: string;
  hint: string;
  /** 复用的程序插画系列 id */
  series: string;
  variant: string;
  palette: PaletteId;
  /** 是否随 phase 逐帧流动 */
  animated: boolean;
  /** 缩略图色板提示（控件背景色） */
  accent: string;
}

export const STAGE_PRESETS: StagePreset[] = [
  { id: 'ink-wash', name: '水墨远山', hint: '山间云气缓移，薄雾起伏，水纹掠过近岸',
    series: 'ink-wash', variant: 'distant', palette: 'ink', animated: true, accent: '#7f93a8' },
  { id: 'polar-star-trails', name: '极地星轨', hint: '星轨绕天极缓慢转动，适合夜景沉思',
    series: 'polar-star-trails', variant: 'default', palette: 'slate', animated: true, accent: '#6fa8ff' },
  { id: 'bamboo-moon', name: '幽竹月庭', hint: '圆月白墙、竹影摇曳，适合文戏对话',
    series: 'bamboo-moon', variant: 'default', palette: 'jade', animated: false, accent: '#4ee0b0' },
  { id: 'palace-snow', name: '宫阙雪夜', hint: '宫殿飞檐、宫灯落雪，适合宫廷权谋',
    series: 'palace-snow', variant: 'default', palette: 'slate', animated: false, accent: '#9aa8bb' },
  { id: 'river-boat', name: '江畔孤舟', hint: '远山江面、孤舟渔火，适合离别独白',
    series: 'river-boat', variant: 'default', palette: 'jade', animated: false, accent: '#7fb6a4' },
  { id: 'desert-dunes', name: '大漠流沙', hint: '沙丘层叠、风纹横移、驼队缓行，适合远行与戍边',
    series: 'desert-dunes', variant: 'default', palette: 'gold', animated: true, accent: '#d8a25c' },
];

/** 舞台贴图的长边像素：16:9 即 1280×720，竖版按画幅收窄短边，保证不被拉伸 */
export const STAGE_TEXTURE_LONG_SIDE = 1280;

/**
 * 按画幅算舞台贴图的画布尺寸（长边固定 1280）。
 * 贴图会被 three 铺满整个视口，尺寸若与画幅不一致就会被拉伸，
 * 所以这里必须跟着画幅走：16:9 → 1280×720，9:16 → 720×1280，4:3 → 1280×960。
 */
export function stageCanvasSize(aspect?: number): { width: number; height: number } {
  const ratio = aspect && Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const long = STAGE_TEXTURE_LONG_SIDE;
  const short = Math.max(2, Math.round(long / Math.max(ratio, 1 / ratio)));
  return ratio >= 1 ? { width: long, height: short } : { width: short, height: long };
}

export const STAGE_SCHEME = 'stage:';

/** 把预设 id 转成可存进 stageTexture 的短字符串 */
export const stageSource = (id: string) => STAGE_SCHEME + id;

/** 解析 stageTexture：是程序插画则返回预设，否则 null */
export function parseStageSource(value: string | null | undefined): StagePreset | null {
  if (!value || !value.startsWith(STAGE_SCHEME)) return null;
  const id = value.slice(STAGE_SCHEME.length);
  return STAGE_PRESETS.find((p) => p.id === id) ?? null;
}

export const presetById = (id: string) => STAGE_PRESETS.find((p) => p.id === id) ?? null;

/** 生成绘制配置 */
export function configOf(preset: StagePreset): InkArtConfig {
  return { series: preset.series, variant: preset.variant, palette: preset.palette };
}

/** 往 ctx 上画某个舞台的一帧；phase 单位秒，静态传 0 */
export function paintStage(
  ctx: CanvasRenderingContext2D,
  preset: StagePreset,
  w: number,
  h: number,
  phase = 0,
) {
  drawInkArt(ctx, configOf(preset), { w, h, phase, frame: 'scene' });
}

/** 控件缩略图：画一张小图并返回 data URL */
export function stageThumb(preset: StagePreset, w = 160, h = 90): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  paintStage(ctx, preset, w, h, preset.animated ? 0.9 : 0);
  return canvas.toDataURL('image/png');
}
