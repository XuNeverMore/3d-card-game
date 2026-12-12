/**
 * 画幅（宽高比）的唯一一份映射表。
 *
 * 取景框计算、舞台容器尺寸、录制分辨率都从这里取，避免各模块各自写
 * `aspect === '9:16' ? 9/16 : 16/9` 这种二元判断 —— 加一种画幅要改一整串地方。
 * 只放 id → 比例，纯数据、无 React / Node 依赖，浏览器与脚本都能用。
 */
export const ASPECT_RATIO: Record<string, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '4:3': 4 / 3,
  '3:4': 3 / 4,
  '4:5': 4 / 5,
  '1:1': 1,
};

export const DEFAULT_ASPECT_ID = '16:9';

/** id 或直接的数值比例 → 数值比例；未知 id 与非法数值一律退回 16:9 */
export function aspectRatio(value?: string | number | null): number {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : ASPECT_RATIO[DEFAULT_ASPECT_ID];
  return (value && ASPECT_RATIO[value]) || ASPECT_RATIO[DEFAULT_ASPECT_ID];
}
