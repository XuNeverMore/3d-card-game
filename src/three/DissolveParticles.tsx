import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CARD_ASPECT, CARD_CORNER_RATIO, CARD_WORLD_H, CARD_WORLD_W } from '../core/cardMetrics';
import { mulberry32 } from '../core/random';
import { auraNoise } from '../fx/auraNoise';
import { dissolveField } from '../fx/dissolveField';

const vertexShader = `
  uniform float uPhase;
  uniform float uPixelScale;
  uniform sampler2D uFront;
  uniform sampler2D uBack;
  attribute vec3 aSeed;
  varying vec3 vColor;
  varying float vFade;
  const vec2 metric = vec2(1.0, ${(1 / CARD_ASPECT).toFixed(6)});
  ${auraNoise}
  ${dissolveField}

  void main() {
    vec2 source = position.xy / vec2(${CARD_WORLD_W.toFixed(6)}, ${CARD_WORLD_H.toFixed(6)}) + 0.5;
    float age = uPhase - releasePhase(source);
    float life = mix(0.16, 0.32, aSeed.x);
    if (age < 0.0 || age >= life) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 1.0;
      vFade = 0.0;
      vColor = vec3(0.0);
      return;
    }
    float t = age / life;
    float facing = sign(isOrthographic ? modelViewMatrix[2].z : dot(modelViewMatrix[2].xyz, -modelViewMatrix[3].xyz));
    vec4 pigment = facing >= 0.0 ? texture2D(uFront, source) : texture2D(uBack, vec2(1.0 - source.x, source.y));
    float angle = 6.28318 * aSeed.y;
    float sway = sin(9.0 * source.y + 6.0 * t + angle * 0.32);
    // 才脱离卡面的粒子带着原来的颜色，细粒随气流升得更快。
    vec3 drift = vec3(
      (0.16 * sway + 0.18 * cos(angle) + 0.15 * (source.x - 0.5)) * t,
      (0.20 + 0.25 * aSeed.x) * t + 0.28 * t * t,
      0.13 * sin(angle) * t + facing * 0.009
    );
    vec4 mv = modelViewMatrix * vec4(position + ${CARD_WORLD_W.toFixed(6)} * drift, 1.0);
    gl_Position = projectionMatrix * mv;
    float scale = length(modelViewMatrix[0].xyz);
    float diameter = mix(0.006, 0.024, aSeed.z * aSeed.z) * (1.0 - 0.65 * t);
    gl_PointSize = max(1.0, diameter * scale * uPixelScale * projectionMatrix[1][1] / (isOrthographic ? 1.0 : max(0.001, -mv.z)));
    vColor = pigment.rgb * (1.02 + 0.35 * aSeed.z) + vec3(0.016, 0.014, 0.012);
    vFade = pigment.a * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.36, 1.0, t));
  }
`;
const fragmentShader = `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vFade;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float alpha = (1.0 - smoothstep(0.22, 0.5, r)) * vFade * uOpacity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function sampleCard() {
  const random = mulberry32(3217);
  const positions: number[] = [], seeds: number[] = [];
  const cols = 76, rows = Math.round(cols / CARD_ASPECT);
  const corner = CARD_WORLD_W * CARD_CORNER_RATIO;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = ((col + random()) / cols - 0.5) * CARD_WORLD_W;
      const y = ((row + random()) / rows - 0.5) * CARD_WORLD_H;
      const dx = Math.max(0, Math.abs(x) - CARD_WORLD_W / 2 + corner);
      const dy = Math.max(0, Math.abs(y) - CARD_WORLD_H / 2 + corner);
      if (dx * dx + dy * dy > corner * corner) continue;
      positions.push(x, y, 0);
      seeds.push(random(), random(), random());
    }
  }
  return { positions: new Float32Array(positions), seeds: new Float32Array(seeds) };
}

export function DissolveParticles({ phase, front, back, opacity }: {
  phase: { value: number }; front: THREE.CanvasTexture; back: THREE.CanvasTexture; opacity: number;
}) {
  const samples = useMemo(sampleCard, []);
  const points = useRef<THREE.Points>(null);
  const material = useRef<THREE.ShaderMaterial>(null);
  const height = useThree((state) => state.size.height);
  const dpr = useThree((state) => state.viewport.dpr);
  const uniforms = useMemo(() => ({
    uPhase: { value: 0 }, uFront: { value: front }, uBack: { value: back },
    uPixelScale: { value: height * dpr / 2 }, uOpacity: { value: opacity },
  }), [front, back, height, dpr, opacity]);
  useFrame(() => {
    if (!points.current || !material.current) return;
    points.current.visible = phase.value >= 0.055 && phase.value < 0.99 && opacity > 0;
    material.current.uniforms.uPhase.value = phase.value;
  });
  return (
    <points ref={points} frustumCulled={false} raycast={() => {}} renderOrder={1}
      onBeforeRender={(_, scene) => {
        if (material.current) material.current.uniforms.uOpacity.value = scene.overrideMaterial ? 0 : opacity;
      }}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[samples.positions, 3]} />
        <bufferAttribute attach="attributes-aSeed" args={[samples.seeds, 3]} />
      </bufferGeometry>
      <shaderMaterial ref={material} uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
        transparent depthWrite={false} allowOverride={false} />
    </points>
  );
}
