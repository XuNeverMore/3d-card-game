import { useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CARD_WORLD_W } from '../core/cardMetrics';
import { numParam, type FxParamValues } from '../fx/params';
import { CardEffectTime, FrameBusContext } from './bus';
import { createDevourGeometry } from './devourGeometry';

const vertexShader = `
  uniform float uTime;
  uniform float uMaxLife;
  attribute vec4 aMotion;
  varying float vGray;
  varying float vFade;
  void main() {
    float age = max(0.0, uTime - aMotion.z);
    float seed = aMotion.w;
    float phase = seed * 35.0;
    float life = uMaxLife * mix(0.55, 1.0, seed);
    float progress = clamp(age / life, 0.0, 1.0);
    vec2 local = position.xy - aMotion.xy;
    float spin = age * (seed - 0.5) * 9.0;
    local = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * local;
    float tumble = cos(age * (4.0 + 5.0 * seed));
    local.y *= tumble;
    local *= (1.0 - smoothstep(0.0, 0.72, progress) * 0.72) * (1.0 - progress);

    // 薄片从原卡面碎片的位置起飞，同向的阵风中叠加细小的起伏。
    float curl = sin(age * 4.0 + phase) - sin(phase);
    vec2 wind = vec2(age * (0.23 + seed * 0.32) + 0.10 * age * age + 0.018 * curl,
                     age * (0.19 + fract(seed * 17.0) * 0.25) + 0.07 * age * age - 0.017 * curl);
    vec3 p = vec3(aMotion.xy + local + ${CARD_WORLD_W.toFixed(6)} * wind,
                  ${CARD_WORLD_W.toFixed(6)} * (age * 0.08 * sin(phase) + 0.014 * curl));
    vGray = mix(0.07, 0.58, fract(seed * 29.0)) * (0.65 + 0.35 * abs(tumble));
    vFade = 1.0 - smoothstep(0.45, 1.0, progress);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = `
  uniform float uOpacity;
  varying float vGray;
  varying float vFade;
  void main() {
    float alpha = uOpacity * vFade;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(vec3(vGray), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function DevouredCard({ paused, opacity, params }: { paused: boolean; opacity: number; params?: FxParamValues }) {
  const bus = useContext(FrameBusContext);
  const time = useContext(CardEffectTime);
  const elapsed = useRef(0);
  const speed = numParam(params, 'speed', 1);
  const field = useMemo(createDevourGeometry, []);
  const material = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({
    uTime: { value: 0 }, uOpacity: { value: 1 }, uMaxLife: { value: field.maxLife },
  }), [field]);
  useFrame((_, dt) => {
    // 速度倍率只缩放特效自身的时间，不影响时间轴。
    if (time !== undefined) elapsed.current = (time * speed) % field.cycle;
    else if (!paused) elapsed.current = (elapsed.current + (bus.delta ?? dt) * speed) % field.cycle;
    field.update(elapsed.current);
    if (material.current) material.current.uniforms.uTime.value = elapsed.current;
  }, -1);
  useEffect(() => () => { field.paper.dispose(); field.ash.dispose(); }, [field]);
  return (
    <>
      <primitive object={field.paper} attach="geometry" />
      <mesh geometry={field.ash} frustumCulled={false} raycast={() => {}}
        onBeforeRender={(_, scene) => {
          if (!material.current) return;
          material.current.uniforms.uOpacity.value = scene.overrideMaterial ? 0 : opacity;
          material.current.uniformsNeedUpdate = true;
        }}>
        <shaderMaterial ref={material} uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
          transparent depthWrite={false} allowOverride={false} forceSinglePass side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}
