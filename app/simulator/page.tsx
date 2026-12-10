'use client';

import { Simulator } from '../../src/simulator/Simulator';

/**
 * 舞台模拟器演示页
 *
 * 独立于「项目/时间轴」体系，纯客户端渲染。
 * 打开后即可导入卡牌、调整环境、运镜、添加特效与文字。
 */
export default function SimulatorPage() {
  return (
    <div style={{ height: '100vh', width: '100vw', overflow: 'hidden', margin: 0 }}>
      <Simulator />
    </div>
  );
}
