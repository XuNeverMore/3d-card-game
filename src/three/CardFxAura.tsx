'use client';

/**
 * 舞台模拟器专用卡牌特效规范：粒子只从卡牌轮廓外发射，绝不采样、覆盖或隐藏卡面。
 * 粒子坐标以卡牌局部原点为基准，因此会自然跟随卡牌的位置、旋转与缩放。
 */
import { useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CardEffectTime, FrameBusContext } from './bus';
import { ARC_LIGHT_ID, BURN_AWAY_ID, DEVOUR_ID, FLOAT_ID, isFlameFx, type ExitFxId, type FlameFxId, type CardFxId } from '../fx/catalog';
import { numParam, type FxParamValues } from '../fx/params';
import { AuraFlames } from './AuraFlames';
import { CARD_WORLD_H, CARD_WORLD_W, CARD_THICKNESS } from '../core/cardMetrics';

const COUNT = 180;
const HALF_W = CARD_WORLD_W / 2;
const HALF_H = CARD_WORLD_H / 2;

type FxLook = { colors: [string, string]; spread: number; speed: number; size: [number, number] };
type AuraFxId = Exclude<CardFxId, typeof BURN_AWAY_ID | typeof DEVOUR_ID | typeof ARC_LIGHT_ID | typeof FLOAT_ID | ExitFxId>;
type ParticleFxId = Exclude<AuraFxId, FlameFxId>;
const LOOKS: Record<ParticleFxId, FxLook> = {
  'focus-detail': { colors: ['#ffe4a0', '#fff7d9'], spread: 0.22, speed: 0.42, size: [2.2, 4.4] },
  'sand-sweep': { colors: ['#c89c5c', '#f0d59a'], spread: 0.5, speed: 0.72, size: [2.8, 5.8] },
  'ice-shatter': { colors: ['#61c8f4', '#e0fbff'], spread: 0.48, speed: 0.88, size: [2.4, 5.8] },
  'blood-splash': { colors: ['#8f1020', '#ed4d50'], spread: 0.4, speed: 0.86, size: [2.6, 6] },
  'blood-flow': { colors: ['#750b18', '#c3313a'], spread: 0.33, speed: 0.52, size: [2.4, 5.2] },
  'arrow-pierce': { colors: ['#8b929a', '#f4cf82'], spread: 0.46, speed: 1.15, size: [2, 4.8] },
};

interface ParticleSeed {
  side: number;
  along: number;
  phase: number;
  speed: number;
  spread: number;
  depthSide: number;
  color: THREE.Color;
  size: number;
  alpha: number;
}

function random(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function CardFxAura({ effect, paused = false, opacity = 1, params }: {
  effect: AuraFxId; paused?: boolean; opacity?: number; params?: FxParamValues;
}) {
  if (isFlameFx(effect)) {
    return <AuraFlames paused={paused} opacity={opacity} effect={effect} params={params} />;
  }
  return <ParticleAura effect={effect} paused={paused} opacity={opacity} params={params} />;
}

function ParticleAura({ effect, paused, opacity, params }: {
  effect: ParticleFxId; paused: boolean; opacity: number; params?: FxParamValues;
}) {
  const frameBus = useContext(FrameBusContext);
  const time = useContext(CardEffectTime);
  const elapsed = useRef(0);
  const height = useThree((state) => state.size.height);
  const dpr = useThree((state) => state.viewport.dpr);
  const look = LOOKS[effect];
  const speed = numParam(params, 'speed', 1);
  const sizeMul = numParam(params, 'size', 1);
  const count = Math.max(40, Math.round(COUNT * numParam(params, 'density', 1)));
  const seeds = useMemo<ParticleSeed[]>(() => {
    const rand = random(effect.split('').reduce((n, ch) => n + ch.charCodeAt(0), 0x65a3));
    const c0 = new THREE.Color(look.colors[0]);
    const c1 = new THREE.Color(look.colors[1]);
    return Array.from({ length: count }, () => ({
      side: Math.floor(rand() * 4),
      along: 0.06 + rand() * 0.88,
      phase: rand(),
      speed: look.speed * (0.7 + rand() * 0.8),
      spread: look.spread * (0.45 + rand() * 0.75),
      depthSide: rand() < 0.5 ? -1 : 1,
      color: c0.clone().lerp(c1, rand()),
      size: look.size[0] + rand() * (look.size[1] - look.size[0]),
      alpha: 0.42 + rand() * 0.58,
    }));
  }, [effect, look, count]);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(count), 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const sizes = g.getAttribute('aSize') as THREE.BufferAttribute;
    const colors = g.getAttribute('aColor') as THREE.BufferAttribute;
    seeds.forEach((seed, i) => {
      sizes.setX(i, seed.size);
      colors.setXYZ(i, seed.color.r, seed.color.g, seed.color.b);
    });
    sizes.needsUpdate = true;
    colors.needsUpdate = true;
    return g;
  }, [seeds]);

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { pointScale: { value: 1 }, uSizeMul: { value: 1 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float pointScale;
      uniform float uSizeMul;
      attribute float aAlpha;
      attribute float aSize;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float objectScale = length(modelViewMatrix[0].xyz);
        gl_PointSize = aSize * uSizeMul * objectScale * pointScale * projectionMatrix[1][1] / (isOrthographic ? 1.0 : max(0.001, -mv.z));
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float soft = 1.0 - smoothstep(0.18, 0.5, d);
        gl_FragColor = vec4(vColor, vAlpha * soft);
      }
    `,
  }), []);

  useEffect(() => {
    // 粒径以 256 单位高的卡面为基准，转换为透视投影后的实际像素。
    material.uniforms.pointScale.value = (CARD_WORLD_H / 256) * height * dpr / 2;
  }, [material, height, dpr]);
  useEffect(() => { material.uniforms.uSizeMul.value = sizeMul; }, [material, sizeMul]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame((_, dt) => {
    if (time !== undefined) elapsed.current = time * speed;
    else if (!paused) elapsed.current += (frameBus.delta ?? dt) * speed;
    const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
    const alphas = geometry.getAttribute('aAlpha') as THREE.BufferAttribute;
    const t = elapsed.current;
    const zBase = CARD_THICKNESS / 2 + 0.035;
    seeds.forEach((particle, i) => {
      const cycle = (t * particle.speed * 0.28 + particle.phase) % 1;
      const fadeIn = Math.min(1, cycle * 7);
      const fadeOut = Math.min(1, (1 - cycle) * 2.8);
      const fade = Math.sin(Math.PI * cycle) * fadeIn * fadeOut * particle.alpha;
      const outward = 0.055 + particle.spread * cycle;
      const along = particle.along + Math.sin(t * 1.6 + particle.phase * 13) * 0.018;
      let x = 0;
      let y = 0;
      if (particle.side === 0) { x = (along - 0.5) * CARD_WORLD_W * 1.04; y = HALF_H + outward; }
      else if (particle.side === 1) { x = (along - 0.5) * CARD_WORLD_W * 1.04; y = -HALF_H - outward; }
      else if (particle.side === 2) { x = -HALF_W - outward; y = (along - 0.5) * CARD_WORLD_H * 1.04; }
      else { x = HALF_W + outward; y = (along - 0.5) * CARD_WORLD_H * 1.04; }
      const rise = effect === 'blood-flow'
        ? cycle * particle.spread * 0.32 : 0;
      y += rise;
      positions.setXYZ(i, x, y, particle.depthSide * (zBase + cycle * 0.035));
      alphas.setX(i, fade * opacity);
    });
    positions.needsUpdate = true;
    alphas.needsUpdate = true;
  });

  return <points geometry={geometry} material={material} renderOrder={10000} frustumCulled={false} />;
}
