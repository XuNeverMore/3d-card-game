import { Canvas } from '@react-three/fiber';
import type { ComponentProps } from 'react';
import { SceneSimulator } from './SceneSimulator';

/** 正式舞台与特效预览共用的画布。存档与编辑器 UI 由外层管理。 */
export function SimulatorStage(props: ComponentProps<typeof SceneSimulator>) {
  const { camera } = props.state;
  return (
    <Canvas
      shadows
      dpr={[1, 1.8]}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
      camera={{ position: [camera.px, camera.py, camera.pz], fov: camera.fov }}
    >
      <SceneSimulator {...props} />
    </Canvas>
  );
}
