import type { FrameState } from '../core/timeline';

/** 每帧一算，供所有 3D 子系统共享，避免重复 stateAt 与多余的 React 渲染 */
export const frameBus: { state: FrameState | null; time: number } = { state: null, time: 0 };
