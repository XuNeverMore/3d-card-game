/**
 * 卡牌「上下浮动」动效的相位推进。
 *
 * 相位按时间轴时间**增量**推进：拖动「浮动速率」滑块时不会跳相；
 * 时间轴跳转（拖时间轴、暂停后恢复）时用绝对时间重建相位，保证同一帧永远同一姿态，
 * 预览、录制与逐帧导出才对得上。纯函数，便于单测与离线渲染复用。
 */

/** 速率 1× 时的基准角速度（rad/s）：约 4 秒一个来回 */
export const FLOAT_BASE_RATE = 1.6;

/** 单帧时间轴前进超过这个秒数按「跳转」处理 */
const SEEK_THRESHOLD = 0.5;

export interface FloatPhase {
  /** 当前相位（弧度） */
  phase: number;
  /** 上一次推进对应的时间轴时间（秒） */
  time: number;
}

export function createFloatPhase(): FloatPhase {
  return { phase: 0, time: 0 };
}

/** 求当前帧的相位；调用方负责把 state.time 更新为 time。 */
export function floatPhaseAt(state: FloatPhase, time: number, rate: number): number {
  const speed = Number.isFinite(rate) ? Math.max(0, rate) : 0;
  // 速率为零就是彻底静止：时间跳转也不重建，免得突然位移一下
  if (speed === 0) return state.phase;
  const step = time - state.time;
  if (!(step > 0) || step > SEEK_THRESHOLD) return time * FLOAT_BASE_RATE * speed;
  return state.phase + step * FLOAT_BASE_RATE * speed;
}

/** 当前帧相对时间轴位姿的上下偏移（世界单位）；weight 用于特效切换时渐入渐出。 */
export function floatOffset(phase: number, amplitude: number, weight: number): number {
  const a = Number.isFinite(amplitude) ? Math.abs(amplitude) : 0;
  const w = Number.isFinite(weight) ? Math.min(1, Math.max(0, weight)) : 0;
  return Math.sin(phase) * a * w;
}
