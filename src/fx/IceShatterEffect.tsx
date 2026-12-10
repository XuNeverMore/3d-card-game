'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Card } from '../core/schema';
import { makeIceFragments, type IceFragment } from './iceFragments';
import {
  getCardCanvas, loadPortrait, loadStyle, loadDeckStyles,
  resolveCardArt, resolveStyleId, subscribePortraits, subscribeStyles, subscribeDeckStyles,
} from '../three/cardTexture';

const ICE_THICKNESS = 0.022;
const CARD_FACE_Z = ICE_THICKNESS / 2 + 0.001;

const frostShader = `
uniform sampler2D uCard;
uniform float uFreeze;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vViewPosition;
varying vec3 vViewNormal;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
}
void main() {
  vec4 card = texture2D(uCard, vUv);
  vec2 p = (vUv-0.5)*vec2(2.0,3.0);
  float n = noise(p*13.0)*0.6 + noise(p*31.0)*0.3 + noise(p*73.0)*0.1;
  float distance = length(p) + (n-0.5)*0.18;
  float frost = (1.0-smoothstep(uFreeze*2.08-0.07,uFreeze*2.08+0.07,distance))*step(0.001,uFreeze);
  float angle = atan(p.y,p.x);
  float branches = pow(1.0-abs(sin(angle*12.0 + sin(length(p)*24.0)*0.35)),14.0);
  float crystals = pow(1.0-abs(sin((p.x+p.y*1.73)*90.0+n*7.0)),18.0)
    * smoothstep(0.36,0.8,n);
  vec3 ice = mix(card.rgb*vec3(0.82,0.94,1.04), vec3(0.66,0.88,0.97),0.10+n*0.08);
  ice += (branches*0.10+crystals*0.14)*vec3(0.7,0.9,1.0);
  float front = exp(-abs(distance-uFreeze*2.08)*40.0)*step(0.001,uFreeze)*step(uFreeze,0.98);
  vec3 color = mix(card.rgb,ice,frost) + front*vec3(0.27,0.48,0.58);
  // 在视空间反射两条冷白环境光带，碎片旋转时高光随法线掠过卡面。
  vec3 normal = normalize(vViewNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 view = normalize(-vViewPosition);
  vec3 reflected = reflect(-view,normal);
  float band = reflected.x*0.88 + reflected.y*0.48;
  float mirror = exp(-pow((band+0.21)/0.038,2.0))*0.66
    + exp(-pow((band-0.44)/0.065,2.0))*0.38;
  float softReflection = exp(-pow((band+0.21)/0.16,2.0))*0.1;
  vec3 halfVector = normalize(view + normalize(vec3(-0.5,0.8,1.2)));
  float specular = pow(max(dot(normal,halfVector),0.0),180.0)*0.8;
  float fresnel = pow(1.0-max(dot(normal,view),0.0),4.0)*0.3;
  color += frost*(mirror+softReflection+specular+fresnel)*vec3(0.78,0.92,1.0);
  gl_FragColor = vec4(color, card.a*uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function smoothstep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

/** 顶面每个顶点从卡牌全局位置求 UV，碎片旋转后仍携带原来的卡面区域。 */
function fragmentGeometry({ center, polygon }: IceFragment) {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 1; i < polygon.length - 1; i++) {
    for (const point of [polygon[0], polygon[i], polygon[i + 1]]) {
      positions.push(point.x - center.x, point.y - center.y, CARD_FACE_Z);
      uvs.push((point.x + 1) / 2, (point.y + 1.5) / 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

function snowflakeGeometry() {
  const vertices: number[] = [];
  const line = (a: THREE.Vector3, b: THREE.Vector3) => vertices.push(...a.toArray(), ...b.toArray());
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    const direction = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
    line(new THREE.Vector3(), direction.clone().multiplyScalar(0.13));
    for (const radius of [0.055, 0.09]) {
      for (const side of [-1, 1]) {
        const branchAngle = angle + side * Math.PI / 3;
        const base = direction.clone().multiplyScalar(radius);
        line(base, base.clone().add(new THREE.Vector3(Math.cos(branchAngle), Math.sin(branchAngle), 0).multiplyScalar(0.035)));
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
}

export interface IceShatterEffectProps {
  card: Card;
  duration?: number;
  paused?: boolean;
  cardSize?: number;
  className?: string;
}

export function IceShatterEffect({ card, duration = 4, paused = false, cardSize = 85, className = '' }: IceShatterEffectProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const resizeRef = useRef<(() => void) | null>(null);
  const cardSizeRef = useRef(cardSize);
  useEffect(() => {
    cardSizeRef.current = cardSize;
    resizeRef.current?.();
  }, [cardSize]);
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  const cycle = Number.isFinite(duration) ? Math.max(2, duration) : 4;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.setAttribute('aria-label', `${card.name} 结冰破碎特效`);
    renderer.domElement.setAttribute('role', 'img');
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 60);
    camera.position.z = 6.3;
    const rig = new THREE.Group();
    rig.rotation.set(-0.07, -0.16, -0.025);
    scene.add(rig);
    scene.add(new THREE.AmbientLight(0xc5e9ff, 2));
    const light = new THREE.DirectionalLight(0xe3f8ff, 4);
    light.position.set(-3, 5, 6);
    scene.add(light);
    const rim = new THREE.DirectionalLight(0x319ee9, 3);
    rim.position.set(4, -1, -2);
    scene.add(rim);

    const texture = new THREE.CanvasTexture(document.createElement('canvas'));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const front = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vViewPosition;
        varying vec3 vViewNormal;
        void main() {
          vUv = uv;
          vec4 viewPosition = modelViewMatrix * vec4(position,1.0);
          vViewPosition = viewPosition.xyz;
          vViewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: frostShader,
      uniforms: { uCard: { value: texture }, uFreeze: { value: 0 }, uOpacity: { value: 1 } },
      transparent: true,
      side: THREE.DoubleSide,
    });
    const ice = new THREE.MeshPhysicalMaterial({ color: 0xa7d9eb, metalness: 0.04, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.035, transparent: true, depthWrite: false });
    const cracks = new THREE.LineBasicMaterial({ color: 0xd4f7ff, transparent: true, opacity: 0, depthWrite: false });
    const geometries: THREE.BufferGeometry[] = [];
    // 破碎前使用完整平面，避免拼片的抗锯齿边缘提前暴露接缝。
    const intactGeometry = new THREE.PlaneGeometry(2, 3);
    geometries.push(intactGeometry);
    const intact = new THREE.Mesh(intactGeometry, front);
    intact.position.z = CARD_FACE_Z;
    rig.add(intact);
    const shards = makeIceFragments().map((fragment, index) => {
      const { center, polygon } = fragment;
      const shape = new THREE.Shape(polygon.map((point) => new THREE.Vector2(point.x - center.x, point.y - center.y)));
      const body = new THREE.ExtrudeGeometry(shape, { depth: ICE_THICKNESS, bevelEnabled: false, steps: 1 });
      body.translate(0, 0, -ICE_THICKNESS / 2);
      const face = fragmentGeometry(fragment);
      const outline = new THREE.BufferGeometry().setFromPoints([...polygon, polygon[0]].map((point) => new THREE.Vector3(point.x - center.x, point.y - center.y, CARD_FACE_Z + 0.002)));
      geometries.push(body, face, outline);
      const group = new THREE.Group();
      group.position.set(center.x, center.y, 0);
      const bodyMesh = new THREE.Mesh(body, ice);
      const faceMesh = new THREE.Mesh(face, front);
      const crackLine = new THREE.Line(outline, cracks);
      crackLine.renderOrder = 2;
      group.add(bodyMesh, faceMesh, crackLine);
      rig.add(group);
      // 同一透视相机与深度缓冲处理遮挡，碎片沿法线前后飞散并独立翻转。
      const phase = index * 2.39996;
      const velocity = new THREE.Vector3(center.x * 0.9 + Math.sin(phase) * 0.4, center.y * 0.65 + 0.45, Math.sin(phase * 1.7) * 1.5);
      const spin = new THREE.Vector3(Math.sin(phase) * 3.5, Math.cos(phase * 1.3) * 4.5, Math.sin(phase * 0.7) * 2.2);
      return { group, bodyMesh, faceMesh, center, velocity, spin };
    });
    const snowGeometry = snowflakeGeometry();
    const snowMaterial = new THREE.LineBasicMaterial({ color: 0xe4faff, transparent: true });
    const snow = new THREE.LineSegments(snowGeometry, snowMaterial);
    rig.add(snow);

    const rebuild = () => {
      const source = resolveCardArt(card);
      if (source.portrait) loadPortrait(source.portrait);
      const styleId = resolveStyleId(source);
      if (styleId) void loadStyle(styleId);
      void loadDeckStyles();
      texture.image = getCardCanvas(source, { width: 640 });
      texture.needsUpdate = true;
    };
    rebuild();
    const offPortrait = subscribePortraits(rebuild);
    const offStyle = subscribeStyles(rebuild);
    const offDeck = subscribeDeckStyles(rebuild);
    const resize = () => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height);
      camera.aspect = width / height;
      // 3 世界单位的卡高映射到画面最短边的指定百分比。
      const viewHeight = 3 / (Math.min(1, camera.aspect) * cardSizeRef.current / 100);
      camera.zoom = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / viewHeight;
      camera.updateProjectionMatrix();
    };
    resizeRef.current = resize;
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    let elapsed = 0;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (!pausedRef.current) elapsed += Math.min(0.05, (now - last) / 1000);
      last = now;
      const p = (elapsed % cycle) / cycle;
      const freeze = smoothstep(0.22, 0.53, p);
      const flight = Math.max(0, Math.min(1, (p - 0.65) / 0.3)) * 1.65;
      const opacity = 1 - smoothstep(0.86, 0.98, p);
      front.uniforms.uFreeze.value = freeze;
      front.uniforms.uOpacity.value = opacity;
      ice.opacity = opacity * 0.28;
      cracks.opacity = smoothstep(0.54, 0.63, p) * opacity * 0.85;
      snow.visible = p < 0.28;
      const fall = smoothstep(0.03, 0.22, p);
      snow.position.set(Math.sin(fall * Math.PI * 3) * (1 - fall) * 0.34, (1 - fall) * 2.25, 0.16);
      snow.rotation.z = fall * 2;
      snowMaterial.opacity = 1 - smoothstep(0.22, 0.28, p);
      snow.scale.setScalar(1 - smoothstep(0.22, 0.28, p) * 0.8);
      intact.visible = flight === 0;
      for (const shard of shards) {
        shard.bodyMesh.visible = flight > 0;
        shard.faceMesh.visible = flight > 0;
        shard.group.position.set(shard.center.x + shard.velocity.x * flight, shard.center.y + shard.velocity.y * flight - 1.7 * flight * flight, shard.velocity.z * flight);
        shard.group.rotation.set(shard.spin.x * flight, shard.spin.y * flight, shard.spin.z * flight);
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick(last);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      offPortrait(); offStyle(); offDeck();
      geometries.forEach((geometry) => geometry.dispose());
      snowGeometry.dispose(); snowMaterial.dispose();
      front.dispose(); ice.dispose(); cracks.dispose(); texture.dispose();
      renderer.dispose(); renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [card, cycle]);

  return <div ref={hostRef} className={`fx-ice ${className}`.trim()} />;
}
