import { useContext, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CARD_CORNER_RATIO, CARD_WORLD_H, CARD_WORLD_W } from '../core/cardMetrics';
import { auraNoise } from '../fx/auraNoise';
import type { FlameFxId } from '../fx/catalog';
import { numParam, type FxParamValues } from '../fx/params';
import { CardEffectTime, FrameBusContext } from './bus';

// 以卡宽为单位，顶部给火尖和余烬留出更多空间。
const sideMargin = 0.34;
const topMargin = 0.48;
const bottomMargin = 0.18;
const centerY = (topMargin - bottomMargin) / 2;
type RGB = [number, number, number];
type FlamePalette = [outer: RGB, body: RGB, hot: RGB, core: RGB, spark: RGB];
// 线性 RGB，高亮可以超过 1，交给舞台的辉光处理。
const palettes: Record<FlameFxId, FlamePalette> = {
  'blue-aura': [[0.012, 0.045, 0.66], [0.018, 0.38, 1.5], [0.30, 1.20, 1.80], [1.28, 1.85, 2.05], [0.6, 1.5, 1.95]],
  'rage-burst': [[0.66, 0.00765, 0.00096], [1.5, 0.0646, 0.00144], [1.8, 0.204, 0.024], [2.05, 0.3145, 0.1024], [1.95, 0.255, 0.048]],
  'black-blue-flame': [[0.001, 0.002, 0.007], [0.003, 0.011, 0.065], [0.012, 0.055, 0.42], [0.045, 0.19, 1.1], [0.06, 0.23, 0.9]],
  'green-cyan-flame': [[0.002, 0.12, 0.025], [0.01, 0.66, 0.12], [0.025, 1.22, 0.82], [0.31, 1.8, 1.62], [0.16, 1.5, 1.22]],
  'purple-red-flame': [[0.12, 0.004, 0.34], [0.46, 0.012, 0.68], [1.26, 0.022, 0.26], [1.84, 0.18, 0.24], [1.49, 0.06, 0.34]],
  'white-gray-flame': [[0.065, 0.065, 0.065], [0.34, 0.34, 0.34], [0.92, 0.92, 0.92], [1.85, 1.85, 1.85], [1.45, 1.45, 1.45]],
};

const vertexShader = `
  varying vec2 vCardPos;
  void main() {
    vCardPos = position.xy / ${CARD_WORLD_W.toFixed(6)} + vec2(0.0, ${centerY.toFixed(6)});
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uIntensity;
  uniform vec3 uPalette[5];
  varying vec2 vCardPos;
  const float halfHeight = ${(CARD_WORLD_H / CARD_WORLD_W / 2).toFixed(6)};
  const float radius = ${CARD_CORNER_RATIO.toFixed(6)};
  ${auraNoise}

  void main() {
    vec2 p = vCardPos;
    vec2 q = abs(p) - vec2(0.5, halfHeight) + radius;
    float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
    if (edge < 0.0) discard;

    // 火舌沿左右牌边向上卷，在顶部逐渐拉长，底边只保留短焰。
    float above = smoothstep(halfHeight - 0.09, halfHeight + 0.08, p.y)
      * (1.0 - smoothstep(0.47, 0.66, abs(p.x)));
    float side = smoothstep(-halfHeight - 0.02, -halfHeight + 0.12, p.y);
    float reach = (mix(0.085, 0.19, side) + 0.18 * above) * uIntensity;
    vec2 flow = p * vec2(11.0, 4.1) - vec2(0.0, uTime * 2.25);
    float curl = fbm(flow * 0.64 + vec2(uTime * 0.18, 4.3));
    flow.x += (curl - 0.46) * (2.2 + 8.0 * edge);
    float plume = fbm(flow);
    float heat = 0.19 + 1.62 * plume - edge / reach;
    float body = smoothstep(0.12, 0.49, heat);
    float core = exp(-edge * 90.0) * (0.65 + 0.35 * plume);
    float halo = exp(-edge * 17.0) * 0.21;

    vec3 color = mix(uPalette[0], uPalette[1], smoothstep(0.22, 0.68, heat));
    color = mix(color, uPalette[2], smoothstep(0.62, 1.0, heat));
    color = mix(color, uPalette[3], core);
    float alpha = min(1.0, body * 0.90 + core + halo);

    // 稀疏火星独立上浮，接近火冠边缘时熄灭。
    vec2 grid = p * vec2(19.0, 14.0) - vec2(sin(p.y * 8.0 - uTime) * 0.18, uTime * 3.1);
    vec2 cell = floor(grid);
    vec2 seed = vec2(hash(cell), hash(cell + 5.7));
    vec2 offset = fract(grid) - mix(vec2(0.18), vec2(0.82), seed);
    float spark = (1.0 - smoothstep(0.025, 0.105, length(offset * vec2(1.0, 0.60))))
      * step(0.73, seed.x) * smoothstep(0.25, 0.65, edge / reach)
      * (1.0 - smoothstep(0.78, 1.25, edge / reach));
    color = mix(color, uPalette[4], spark);
    alpha = max(alpha, spark);
    // 软化光晕外缘，任何角度都看不到矩形画框。
    alpha *= 1.0 - smoothstep(1.0, 1.25, edge / reach);
    gl_FragColor = vec4(color, alpha * uOpacity * clamp(uIntensity, 0.8, 1.25));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function AuraFlames({ paused, opacity, effect, params }: {
  paused: boolean; opacity: number; effect: FlameFxId; params?: FxParamValues;
}) {
  const frameBus = useContext(FrameBusContext);
  const time = useContext(CardEffectTime);
  const material = useRef<THREE.ShaderMaterial>(null);
  const speed = numParam(params, 'speed', 1);
  const intensity = numParam(params, 'intensity', 1);
  const initialUniforms = useMemo(() => ({
    uTime: { value: 0 }, uOpacity: { value: 1 }, uIntensity: { value: 1 },
    uPalette: { value: new Float32Array(palettes[effect].flat()) },
  }), [effect]);
  useFrame((_, dt) => {
    if (!material.current) return;
    const { uniforms } = material.current;
    if (time !== undefined) uniforms.uTime.value = time * speed;
    else if (!paused) uniforms.uTime.value += (frameBus.delta ?? dt) * speed;
    uniforms.uOpacity.value = opacity;
    uniforms.uIntensity.value = intensity;
  });
  return (
    <mesh position-y={centerY * CARD_WORLD_W}>
      <planeGeometry args={[
        CARD_WORLD_W * (1 + 2 * sideMargin),
        CARD_WORLD_H + CARD_WORLD_W * (topMargin + bottomMargin),
      ]} />
      <shaderMaterial ref={material} uniforms={initialUniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
        transparent depthWrite={false} side={THREE.DoubleSide} forceSinglePass />
    </mesh>
  );
}
