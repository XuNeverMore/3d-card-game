import { useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CARD_WORLD_H, CARD_WORLD_W } from '../core/cardMetrics';
import type { ExitFxId } from '../fx/catalog';
import { mirrorGeometry, mirrorVertex, moveMirrorShard } from '../fx/mirrorGeometry';
import { exitShader } from '../fx/exitShaders';
import { exitProgress } from '../fx/exitStages';
import type { FxParamValues } from '../fx/params';
import { CardEffectTime, FrameBusContext } from './bus';
import { getCardSealRect } from './cardTexture';
import { DissolveParticles } from './DissolveParticles';

const durations: Record<ExitFxId, number> = {
  'particle-dissolve': 4.6,
  'ink-fade': 6.8, 'lamp-out': 6.2, 'ebbing-tide': 6.4, 'falling-star': 5.8, 'snapped-strings': 5.0,
  shatter: 4.8, 'blade-cut': 3.0,
};

type Props = {
  unlit?: boolean;
  effect: ExitFxId; front: THREE.CanvasTexture; back: THREE.CanvasTexture;
  name: string; styleId?: string; paused: boolean; opacity: number; params?: FxParamValues;
};

export function CardExit({ effect, front, back, name, styleId, paused, opacity, params, unlit }: Props) {
  const Surface = unlit ? 'meshBasicMaterial' : 'meshStandardMaterial';
  const bus = useContext(FrameBusContext);
  const time = useContext(CardEffectTime);
  const phase = useMemo(() => ({ value: 0 }), []);
  const elapsed = useRef(0);
  const mirror = useMemo(() => effect === 'shatter' ? mirrorGeometry() : null, [effect]);
  useEffect(() => () => mirror?.dispose(), [mirror]);
  const plane = useRef<THREE.BufferGeometry>(null);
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
    // 速度倍率只缩放退场动画自身的时间，不影响时间轴。
    if (time !== undefined) elapsed.current = time;
    else if (!paused && phase.value < 1) elapsed.current += (bus.delta ?? dt);
    phase.value = exitProgress(effect, elapsed.current / durations[effect], params);
    plane.current?.setDrawRange(0, phase.value === 1 ? 0 : Infinity);
  }, -1);

  // 颜色、方向光投影、接触阴影按同一帧判定透明区域，退场后不留整张卡的方影。
  const compile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = (mirror ? mirrorVertex : '') + 'varying vec2 vCardUV;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n' + (mirror ? moveMirrorShard : 'vCardUV = (uv - 0.5) * 1.65 + 0.5;'));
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
      {mirror ? <primitive object={mirror} attach="geometry" ref={plane} /> :
        <planeGeometry ref={plane as React.RefObject<THREE.PlaneGeometry>} args={[CARD_WORLD_W * 1.65, CARD_WORLD_H * 1.65]} />}
      <Surface key={front.uuid} attach="material" side={THREE.DoubleSide} forceSinglePass
        {...(unlit ? {} : {roughness:0.42, metalness:0.18})} fog={false} transparent opacity={opacity} allowOverride={false}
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
