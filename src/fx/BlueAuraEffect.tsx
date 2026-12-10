'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Card } from '../core/schema';
import {
  getCardCanvas, loadPortrait, loadStyle, loadDeckStyles,
  resolveCardArt, resolveStyleId, subscribePortraits, subscribeStyles, subscribeDeckStyles,
} from '../three/cardTexture';

const fragmentShader = `
precision highp float;
uniform sampler2D uCard;
uniform float uTime;
uniform float uRage;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) {
  float value = 0.0, amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amplitude * noise(p);
    p = p * 2.03 + vec2(11.3, 7.1);
    amplitude *= 0.5;
  }
  return value;
}

void main() {
  // 拉高特效画框但卡面尺寸不变：上/下预留额外透明区域，火舌与粒子自然淡出而不撞到画布边缘。
  vec2 pixel = vUv * vec2(768.0, 560.0);
  vec2 local = pixel - vec2(384.0, 280.0);
  vec2 cardUv = local / vec2(224.0, 336.0) + 0.5;
  vec2 distanceToCard = abs(local) - vec2(112.0, 168.0);
  float distance = length(max(distanceToCard, 0.0)) + min(max(distanceToCard.x, distanceToCard.y), 0.0);

  // 噪声坐标向下移动，纹理中的火舌随时间向上流动。
  vec2 flow = vec2(pixel.x * 0.028, pixel.y * 0.018 - uTime * 2.3);
  float warp = fbm(flow * 0.8 + vec2(uTime * 0.35, 0.0));
  float turbulence = fbm(flow + vec2(warp * 3.5, -warp * 1.2));
  float flicker = noise(flow * 2.3 + warp * 3.0);
  float outside = max(distance, 0.0);
  float flameReach = 14.0 + 55.0 * turbulence;
  float tongues = smoothstep(0.28, 0.72, turbulence * 0.78 + flicker * 0.22);
  float flame = (1.0 - smoothstep(0.0, flameReach, outside)) * tongues;
  float core = exp(-outside * 0.11) * (0.55 + 0.45 * turbulence);
  float glow = exp(-outside * 0.022) * 0.22;
  float upward = 0.8 + 0.2 * smoothstep(-168.0, 168.0, local.y);
  float energy = clamp((flame * 0.85 + core * 0.65 + glow) * upward, 0.0, 1.0);
  vec3 darkColor = mix(vec3(0.015, 0.09, 0.72), vec3(0.65, 0.015, 0.002), uRage);
  vec3 flameColor = mix(vec3(0.03, 0.58, 1.0), vec3(1.0, 0.15, 0.005), uRage);
  vec3 hotColor = mix(vec3(0.65, 0.94, 1.0), vec3(1.0, 0.72, 0.22), uRage);
  vec3 fire = mix(darkColor, flameColor, smoothstep(0.08, 0.65, energy));
  fire = mix(fire, hotColor, smoothstep(0.62, 1.0, energy) * 0.8);
  float alpha = clamp(energy * 0.9, 0.0, 0.95);

  // 能量微粒沿边缘上升，随时间渐隐。
  vec2 sparks = vec2(pixel.x / 19.0, pixel.y / 27.0 - uTime * 1.6);
  vec2 cell = floor(sparks);
  vec2 point = fract(sparks) - vec2(hash(cell), hash(cell + 5.7));
  float spark = (1.0 - smoothstep(0.02, 0.1, length(point))) * step(0.82, hash(cell + 12.0));
  spark *= exp(-outside * 0.013) * step(1.0, distance);
  fire += spark * mix(vec3(0.3, 0.7, 1.0), vec3(1.0, 0.36, 0.05), uRage);
  alpha = max(alpha, spark * 0.7);

  if (cardUv.x >= 0.0 && cardUv.x <= 1.0 && cardUv.y >= 0.0 && cardUv.y <= 1.0) {
    vec4 card = texture2D(uCard, cardUv);
    float rim = exp(-abs(distance) * 0.13) * (0.15 + turbulence * 0.16);
    vec3 cardColor = card.rgb + rim * mix(vec3(0.04, 0.35, 0.8), vec3(0.8, 0.16, 0.025), uRage);
    fire = mix(fire, cardColor, card.a);
    alpha = max(alpha * (1.0 - card.a), card.a);
  }
  gl_FragColor = vec4(fire, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface BlueAuraEffectProps {
  card: Card;
  paused?: boolean;
  className?: string;
  color?: 'blue' | 'rage';
}

export function BlueAuraEffect({ card, paused = false, className = '', color = 'blue' }: BlueAuraEffectProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
    renderer.setSize(768, 560);
    renderer.setClearColor(0, 0);
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', `${card.name} ${color === 'rage' ? '怒气爆发' : '蓝焰斗气'}特效`);
    host.appendChild(renderer.domElement);

    const texture = new THREE.CanvasTexture(getCardCanvas(resolveCardArt(card), { width: 640 }));
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader,
      uniforms: { uCard: { value: texture }, uTime: { value: 0 }, uRage: { value: color === 'rage' ? 1 : 0 } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const geometry = new THREE.PlaneGeometry(2, 2);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(geometry, material));
    const camera = new THREE.Camera();
    const rebuild = () => {
      const art = resolveCardArt(card);
      if (art.portrait) loadPortrait(art.portrait);
      const styleId = resolveStyleId(art);
      if (styleId) void loadStyle(styleId);
      void loadDeckStyles();
      texture.image = getCardCanvas(art, { width: 640 });
      texture.needsUpdate = true;
    };
    rebuild();
    const offPortrait = subscribePortraits(rebuild);
    const offStyle = subscribeStyles(rebuild);
    const offDeck = subscribeDeckStyles(rebuild);
    let elapsed = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (!pausedRef.current) elapsed += Math.min(0.05, (now - last) / 1000);
      last = now;
      material.uniforms.uTime.value = elapsed;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick(last);
    return () => {
      cancelAnimationFrame(raf);
      offPortrait(); offStyle(); offDeck();
      texture.dispose(); geometry.dispose(); material.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, [card, color]);

  return <div ref={hostRef} className={`fx-blue-aura ${className}`.trim()} />;
}
