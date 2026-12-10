import type { ExitFxId } from './catalog';

interface Stage {
  end: number;
  key?: string;
  label?: string;
}

// end 是原动画的归一化结束位置。没有 key 的区间为固定节拍。
const stage = (end: number, key: string, label: string): Stage => ({ end, key, label });
export const exitStages: Record<ExitFxId, Stage[]> = {
  shatter: [{ end: 0.035 }, stage(0.33, 'crackSpeed', '裂纹速度'), { end: 0.42 }, stage(1, 'fallSpeed', '坠落速度')],
  'ink-fade': [stage(0.12, 'dropSpeed', '水滴下落速度'), stage(0.76, 'spreadSpeed', '墨迹扩散速度'), stage(1, 'sealSpeed', '印章淡出速度')],
  'lamp-out': [stage(0.64, 'dimSpeed', '收光速度'), stage(0.72, 'extinguishSpeed', '熄灭速度'), stage(1, 'smokeSpeed', '余烟消散速度')],
  'ebbing-tide': [stage(0.79, 'retreatSpeed', '退潮速度'), stage(1, 'wakeSpeed', '余波消散速度')],
  'falling-star': [stage(0.54, 'duskSpeed', '星图显现速度'), stage(0.69, 'fadeSpeed', '群星隐去速度'), stage(1, 'fallSpeed', '星体坠落速度')],
  'snapped-strings': [stage(0.57, 'snapSpeed', '断弦速度'), stage(1, 'splitSpeed', '残影分离速度')],
  'blade-cut': [stage(0.22, 'cutSpeed', '斩开速度'), stage(1, 'fallSpeed', '断片抛落速度')],
  'particle-dissolve': [stage(0.67, 'releaseSpeed', '粒子脱落速度'), stage(1, 'driftSpeed', '余粒消散速度')],
};

export function exitProgress(id: ExitFxId, elapsed: number, params?: Record<string, number | string>) {
  let start = 0;
  let remaining = Math.max(0, elapsed);
  for (const { end, key } of exitStages[id]) {
    const rate = key ? Number(params?.[key] ?? 1) : 1;
    const duration = (end - start) / rate;
    if (remaining < duration) return start + remaining * rate;
    remaining -= duration;
    start = end;
  }
  return 1;
}
