/**
 * 模拟器舞台支持的画幅：id → 名称 / 录制分辨率。
 * 比例本身只有一份，放在 `src/core/aspect.ts`；这里只管「模拟器允许选哪些」以及成片尺寸。
 */
import { aspectRatio } from '../core/aspect';

export { aspectRatio } from '../core/aspect';

export const ASPECTS = ['16:9', '9:16', '4:3', '3:4'] as const;
export type Aspect = typeof ASPECTS[number];

export const ASPECT_META: Record<Aspect, { label: string; hint: string; size: readonly [number, number] }> = {
  '16:9': { label: '横屏 16:9', hint: 'B 站 / 视频号 / YouTube', size: [1920, 1080] },
  '9:16': { label: '竖屏 9:16', hint: '抖音 / 快手 / Reels', size: [1080, 1920] },
  '4:3': { label: '横屏 4:3', hint: '老电视 / 课件 / 平板', size: [1440, 1080] },
  '3:4': { label: '竖屏 3:4', hint: '小红书图文 / 绘本 / 海报', size: [1080, 1440] },
};

/** 只认白名单里的画幅，其余（旧存档、手写 JSON）一律回落到 16:9 */
export function parseAspect(value: unknown): Aspect {
  return ASPECTS.includes(value as Aspect) ? (value as Aspect) : '16:9';
}

/** 录制/导出的画布尺寸（短边 1080） */
export function videoSize(value?: unknown): readonly [number, number] {
  return ASPECT_META[parseAspect(value)].size;
}

/** 舞台容器在 CSS 里的宽度约束：`min(100cqw, N cqh)`，N = 画幅比例 × 100 */
export function stageWidthCss(value?: unknown): string {
  return `min(100cqw, ${(aspectRatio(parseAspect(value)) * 100).toFixed(4)}cqh)`;
}
