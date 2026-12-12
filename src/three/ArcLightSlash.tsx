'use client';

/**
 * 刀光（arc-light）：一道金色刀光自左上斜掠至右下，末端收锋如刀尖并迸出星火。
 * 只挥一次：时间钳到周期末端后即保持熄灭，不会循环重扫。
 * 速度可调：`speed` 倍率只缩放进阶（1 刀 1.75/speed 秒），不影响时间轴与其他卡牌。
 * 光刃是贴在卡面正面的叠加层，随卡牌的位置、旋转与缩放走；
 * 只加色不遮挡卡面，用于「一击横扫」的武戏镜头。
 *
 * 造型不写实：只用一段上拱的弧线加沿程收窄的宽度，近似「刀锋掠过」。
 */
import { useContext, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CARD_WORLD_H, CARD_WORLD_W, CARD_THICKNESS } from '../core/cardMetrics';
import { numParam, type FxParamValues } from '../fx/params';
import { ARC_LIGHT_SEC } from '../fx/duration';
import { CardEffectTime, FrameBusContext } from './bus';

const vertexShader = `
  varying vec2 vCardPos;
  void main() {
    vCardPos = position.xy / ${CARD_WORLD_W.toFixed(6)};
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  precision highp float;
  varying vec2 vCardPos;
  uniform float uTime;
  uniform float uOpacity;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    vec2 p = vCardPos;

    // 一刀 1.75 秒，只挥一次：钳在周期末端保持熄灭，避免循环重扫时左上角再亮一次。
    float period = ${ARC_LIGHT_SEC.toFixed(2)};
    float t = clamp(uTime / period, 0.0, 1.0);

    // 刀身走向：左上是刀柄端，右下是刀尖端
    vec2 a = vec2(-1.08, 1.04);
    vec2 b = vec2(1.08, -1.04);
    vec2 center = mix(a, b, t);
    vec2 dir = normalize(b - a);
    vec2 nrm = vec2(-dir.y, dir.x);
    vec2 rel = p - center;
    float s = dot(rel, dir);
    float w = dot(rel, nrm);

    // 光刃是一段上拱的弧，而非直线。
    float len = 0.92;
    float bow = 0.20;
    float curve = bow * (1.0 - pow(clamp(abs(s) / len, 0.0, 1.0), 2.0));
    float perp = w - curve;
    // 注意：smoothstep 要求 edge0 < edge1，反写会得到未定义结果（部分 GPU 上恒为 0）。
    float within = 1.0 - smoothstep(len * 0.55, len, abs(s));

    // 刀形近似：沿 s 从柄端(-)到刀尖(+)逐渐收窄，尖端最细
    float taper = mix(1.0, 0.38, smoothstep(-len * 0.55, len * 0.55, s));

    float core = exp(-abs(perp) / taper * 46.0) * within;
    float glow = exp(-abs(perp) / taper * 9.0) * 0.55 * within;
    // 锋端亮点：刀尖处最亮。
    float tip = exp(-length(vec2(s - len * 0.78, perp)) * 13.0) * 0.95;

    // 沿刃拖尾的星火。
    vec2 cell = vec2(floor(s * 17.0 - uTime * 7.0), floor((perp + 0.6) * 9.0));
    float rnd = hash(cell);
    vec2 sp = vec2(fract(s * 17.0 - uTime * 7.0), fract((perp + 0.6) * 9.0)) - 0.5;
    float spark = (1.0 - smoothstep(0.03, 0.24, length(sp * vec2(1.0, 1.7))))
      * step(0.8, rnd) * exp(-abs(perp) * 7.0) * within;

    // 快挥：起手快、收势干脆，不留长尾。
    float env = smoothstep(0.0, 0.07, t) * (1.0 - smoothstep(0.62, 0.9, t));
    float alpha = clamp((core + glow + tip + spark * 0.85) * env * uOpacity, 0.0, 1.0);

    vec3 col = vec3(1.0, 0.9, 0.62) * core
      + vec3(1.0, 0.52, 0.14) * glow
      + vec3(1.0, 0.99, 0.88) * (tip + spark * 0.9);
    col = min(col, vec3(1.7));
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function ArcLightSlash({ paused, opacity, params }: { paused: boolean; opacity: number; params?: FxParamValues }) {
  const frameBus = useContext(FrameBusContext);
  const time = useContext(CardEffectTime);
  const elapsed = useRef(0);
  const material = useRef<THREE.ShaderMaterial>(null);
  const initialUniforms = useMemo(() => ({ uTime: { value: 0 }, uOpacity: { value: 1 } }), []);
  const speed = numParam(params, 'speed', 1);
  useFrame((_, dt) => {
    if (!material.current) return;
    const { uniforms } = material.current;
    if (time !== undefined) elapsed.current = (time * speed) % ARC_LIGHT_SEC;
    else if (!paused) elapsed.current = (elapsed.current + (frameBus.delta ?? dt) * speed) % ARC_LIGHT_SEC;
    uniforms.uTime.value = elapsed.current;
    uniforms.uOpacity.value = opacity;
  });
  return (
    <mesh position-z={CARD_THICKNESS / 2 + 0.012} renderOrder={10001}>
      <planeGeometry args={[CARD_WORLD_W * 1.9, CARD_WORLD_H + CARD_WORLD_W * 0.9]} />
      <shaderMaterial ref={material} uniforms={initialUniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
        transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} forceSinglePass />
    </mesh>
  );
}
