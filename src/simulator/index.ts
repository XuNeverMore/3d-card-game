/**
 * 舞台模拟器（Stage Simulator）统一导出
 *
 * 其他项目可直接拷贝 `src/simulator/` 目录，然后：
 *   import { Simulator, useSimulator } from '@/src/simulator';
 *   import type { SimulatorState, SimCard, SimText, SimEffect } from '@/src/simulator';
 */

export { Simulator, type SimulatorProps } from './Simulator';
export { useSimulator, simulatorReducer } from './useSimulator';
export type { SimulatorState } from './types';
export type {
  SimCard, SimStageEnv, SimCamera, SimText, SimEffect,
  SimulatorAction,
} from './types';
