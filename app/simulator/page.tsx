'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Simulator } from '../../src/simulator/Simulator';
import { palaceSave, palaceShots } from '../../src/simulator/palacePresets';

/**
 * 舞台模拟器演示页
 *
 * 独立于「项目/时间轴」体系，纯客户端渲染。
 * 打开后即可导入卡牌、调整环境、运镜、添加特效与文字。
 */
export default function SimulatorPage() {
  return (
    <div style={{ height: '100vh', width: '100vw', overflow: 'hidden', margin: 0 }}>
      <Suspense fallback={<span role="status">正在载入舞台…</span>}><SimulatorRoute /></Suspense>
    </div>
  );
}

function SimulatorRoute() {
  const id = useSearchParams().get('preset');
  const shot = palaceShots.find(item => item.id === id);
  return <Simulator key={shot?.id ?? 'workspace'} presetTitle={shot?.title}
    initialState={shot ? palaceSave(shot) : undefined}/>;
}
