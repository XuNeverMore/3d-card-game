import { useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CARD_WORLD_W, CARD_WORLD_H, CARD_THICKNESS, CARD_CORNER_RATIO } from '../core/cardMetrics';
import { CARD_W, CX, CY, burnRadius, makeAsh, smoothstep } from '../fx/burnPattern';
import { burnFireField } from '../fx/burnFlames';
import { numParam, type FxParamValues } from '../fx/params';
import { BURN_CYCLE } from '../fx/duration';
import { CardEffectTime, FrameBusContext } from './bus';
import { createBurnGeometry } from './burnGeometry';

const pixel = CARD_WORLD_W / CARD_W;
const vertexShader = `
  varying vec2 vPaper;
  void main() {
    vPaper = position.xy / ${pixel.toFixed(9)} * vec2(1.0, -1.0);
    // 火线贴近当前可见的一面，前后使用相同的纸面坐标。
    float facing = sign(dot(modelViewMatrix[2].xyz, -modelViewMatrix[3].xyz));
    vec3 p = position + vec3(0.0, 0.0, facing * ${(CARD_THICKNESS * 0.57).toFixed(7)});
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const fragmentShader = `
  varying vec2 vPaper;
  uniform float uRadius;
  uniform float uTime;
  uniform float uOpacity;
  ${burnFireField}
  void main() {
    if (uOpacity <= 0.0) discard;
    float r = length(vPaper);
    float angle = r > 0.001 ? atan(vPaper.y, vPaper.x) : 0.0;
    float edge = r - uRadius * edgeScale(angle);
    if (abs(edge) > 84.0) discard;
    float grain = noise(vPaper * 0.34);
    float ignition = smoothstep(0.30, 0.85, uTime);
    vec4 fire = sampleBurnFire(vPaper + vec2(${CX.toFixed(1)}, ${CY.toFixed(1)}), uTime, uRadius, ignition);
    // 褐色热损伤、炭黑纤维、发亮的薄边依次过渡到烧穿的空洞。
    float corner = ${(CARD_W * CARD_CORNER_RATIO).toFixed(5)};
    vec2 q = abs(vPaper) - vec2(112.0, 168.0) + corner;
    float paper = 1.0 - smoothstep(-0.6, 0.0, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner);
    float charAlpha = paper * smoothstep(-0.7, 0.2, edge)
      * (1.0 - smoothstep(4.0, 19.0, edge + grain * 3.0)) * ignition;
    vec3 charcoal = mix(vec3(0.016, 0.007, 0.004), vec3(0.22, 0.072, 0.019),
      smoothstep(3.0, 17.0, edge) + 0.10 * grain);
    float glowingEdge = exp(-abs(edge) * 0.38) * (0.65 + 0.35 * grain);
    charcoal += vec3(1.8, 0.23, 0.015) * glowingEdge;
    float alpha = fire.a + charAlpha * (1.0 - fire.a);
    if (alpha < 0.002) discard;
    vec3 color = (fire.rgb * 1.6 * fire.a + charcoal * charAlpha * (1.0 - fire.a)) / alpha;
    gl_FragColor = vec4(color, alpha * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** 挂在 CardMesh 本体上。替换几何时继续使用原来的卡面材质与纹理。 */
export function BurningCard({ paused, opacity, params }: { paused: boolean; opacity: number; params?: FxParamValues }) {
  const bus = useContext(FrameBusContext);
  const localTime = useContext(CardEffectTime);
  const elapsed = useRef(0);
  const speed = numParam(params, 'speed', 1);
  const paper = useMemo(createBurnGeometry, []);
  const ash = useMemo(() => makeAsh(0.70), []);
  const flakes = useRef<THREE.InstancedMesh>(null);
  const flame = useRef<THREE.Mesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uRadius: { value: 0 }, uOpacity: { value: 1 } }), []);
  useEffect(() => () => paper.geometry.dispose(), [paper]);

  useFrame((_, dt) => {
    // 速度倍率只缩放特效自身的时间，不影响时间轴。
    if (localTime !== undefined) elapsed.current = (localTime * speed) % BURN_CYCLE;
    else if (!paused) elapsed.current = (elapsed.current + (bus.delta ?? dt) * speed) % BURN_CYCLE;
    const time = elapsed.current;
    const radius = burnRadius(time / BURN_CYCLE);
    paper.update(radius);
    if (flame.current) {
      flame.current.visible = time > 0.30 && paper.geometry.drawRange.count > 0;
      const material = flame.current.material as THREE.ShaderMaterial;
      material.uniforms.uTime.value = time;
      material.uniforms.uRadius.value = radius;
    }
    const mesh = flakes.current;
    if (!mesh) return;
    let count = 0;
    for (const flake of ash) {
      const age = time - flake.release * BURN_CYCLE;
      if (age <= 0 || age >= flake.life) continue;
      const fade = smoothstep(0, 0.08, age) * (1 - smoothstep(flake.life * 0.48, flake.life, age));
      const sway = Math.sin(age * 4 + flake.phase);
      transform.position.set(
        (flake.x - CX + (flake.drift + sway * 8) * age) * pixel,
        (CY - flake.y + age * (flake.speed + age * 12)) * pixel,
        (1.5 + age * 8) * Math.cos(flake.phase) * pixel,
      );
      transform.rotation.set(age * 3 + flake.phase, age * 2, flake.phase + age);
      const size = flake.size * pixel * Math.sqrt(fade);
      transform.scale.set(size * 1.5, size, size);
      transform.updateMatrix();
      mesh.setMatrixAt(count, transform.matrix);
      const heat = flake.ember ? Math.max(0, 1 - age / 0.65) : 0;
      const gray = 0.11 + 0.13 * (1 + Math.sin(flake.phase));
      tint.setRGB(gray + heat * 2.0, gray * 0.88 + heat * 0.40, gray * 0.78);
      mesh.setColorAt(count++, tint);
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, -1);
  return (
    <>
      <primitive object={paper.geometry} attach="geometry" />
      <mesh ref={flame} renderOrder={1} raycast={() => {}}
        onBeforeRender={(_, scene, _camera, _geometry, mat) => {
          // 接触阴影由有厚度的剩余卡纸投射，透明火焰画框不参与。
          (mat as THREE.ShaderMaterial).uniforms.uOpacity.value = scene.overrideMaterial ? 0 : opacity;
          (mat as THREE.ShaderMaterial).uniformsNeedUpdate = true;
        }}>
        <planeGeometry args={[CARD_WORLD_W + 2 * 56 * pixel, CARD_WORLD_H + 2 * 80 * pixel]} />
        <shaderMaterial uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
          allowOverride={false} transparent depthWrite={false} forceSinglePass side={THREE.DoubleSide} />
      </mesh>
      <instancedMesh ref={flakes} args={[undefined, undefined, ash.length]} frustumCulled={false} raycast={() => {}}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial side={THREE.DoubleSide} transparent opacity={opacity} depthWrite={false} forceSinglePass />
      </instancedMesh>
    </>
  );
}
