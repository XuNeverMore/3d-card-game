import { useContext, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CARD_WORLD_H, CARD_WORLD_W } from '../core/cardMetrics';
import type { ExitFxId } from '../fx/catalog';
import { exitShader } from '../fx/exitShaders';
import { CardEffectTime, FrameBusContext } from './bus';
import { getCardSealRect } from './cardTexture';
import { DissolveParticles } from './DissolveParticles';

const durations: Record<ExitFxId, number> = {
  'particle-dissolve': 4.6,
  'ink-fade': 6.8, 'lamp-out': 6.2, 'ebbing-tide': 6.4, 'falling-star': 5.8, 'snapped-strings': 5.0,
};

type Props = {
  effect: ExitFxId; front: THREE.CanvasTexture; back: THREE.CanvasTexture;
  name: string; styleId?: string; paused: boolean; opacity: number;
};

export function CardExit({ effect, front, back, name, styleId, paused, opacity }: Props) {
  const bus = useContext(FrameBusContext);
  const time = useContext(CardEffectTime);
  const phase = useMemo(() => ({ value: 0 }), []);
  const plane = useRef<THREE.PlaneGeometry>(null);
  const uniforms = useMemo(() => {
    const { width, height } = front.image;
    const seal = getCardSealRect(name, styleId, width, height);
    return {
      uFront: { value: front }, uBack: { value: back }, uPhase: phase,
      uSeal: { value: new THREE.Vector4(seal.x / width, 1 - (seal.y + seal.h) / height,
        (seal.x + seal.w) / width, 1 - seal.y / height) },
      uContact: { value: false },
    };
  }, [front, back, name, styleId, phase]);
  useFrame((_, dt) => {
    if (time !== undefined) {
      phase.value = Math.min(1, time / durations[effect]);
      plane.current?.setDrawRange(0, phase.value === 1 ? 0 : Infinity);
    } else if (!paused && phase.value < 1) {
      phase.value = Math.min(1, phase.value + (bus.delta ?? dt) / durations[effect]);
      if (phase.value === 1) plane.current?.setDrawRange(0, 0);
    }
  }, -1);

  // 颜色、方向光投影、接触阴影按同一帧判定透明区域，退场后不留整张卡的方影。
  const compile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec2 vCardUV;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vCardUV = (uv - 0.5) * 1.65 + 0.5;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {',
      exitShader(effect) + '\nuniform bool uContact;\nvoid main() {');
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 frame = exitFrame(vCardUV, uPhase);
      diffuseColor *= frame;
      if (diffuseColor.a < 0.006) discard;
    `).replace('#include <opaque_fragment>', `
      if (uContact) outgoingLight = vec3(0.0);
      #include <opaque_fragment>
    `);
  };
  // 贴图异步重绘时重绑 uniform，同时保留本实例的播放相位。
  return (
    <>
      <planeGeometry ref={plane} args={[CARD_WORLD_W * 1.65, CARD_WORLD_H * 1.65]} />
      <meshStandardMaterial key={front.uuid} attach="material" side={THREE.DoubleSide} forceSinglePass
        roughness={0.42} metalness={0.18} fog={false} transparent opacity={opacity} allowOverride={false}
        onBeforeCompile={compile} customProgramCacheKey={() => effect}
        onBeforeRender={(_, scene) => { uniforms.uContact.value = Boolean(scene.overrideMaterial); }} />
      <meshDepthMaterial key={`depth-${front.uuid}`} attach="customDepthMaterial" side={THREE.DoubleSide}
        depthPacking={THREE.RGBADepthPacking} onBeforeCompile={compile} customProgramCacheKey={() => effect} />
      {effect === 'particle-dissolve' && (
        <DissolveParticles phase={phase} front={front} back={back} opacity={opacity} />
      )}
    </>
  );
}
