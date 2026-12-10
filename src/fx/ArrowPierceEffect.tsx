'use client';

/**
 * 卡牌特效：中箭。
 *
 * 使用独立的 Three.js 场景，让箭杆、箭头与羽尾都参与真实深度遮挡。
 * 箭从卡牌后方飞入，穿过卡面后停在镜头前，卡牌在命中瞬间轻微回弹。
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Card } from '../core/schema';
import {
  getCardCanvas, loadDeckStyles, loadPortrait, loadStyle,
  resolveCardArt, resolveStyleId, subscribeDeckStyles, subscribePortraits, subscribeStyles,
} from '../three/cardTexture';

function smoothstep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function makeArrow(direction: THREE.Vector3) {
  const group = new THREE.Group();
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.065, 3.65, 12),
    new THREE.MeshStandardMaterial({ color: 0xa66b35, emissive: 0x321506, emissiveIntensity: 0.35, roughness: 0.45, metalness: 0.2 }),
  );
  shaft.castShadow = true;
  group.add(shaft);

  const head = new THREE.Mesh(
    new THREE.ConeGeometry(0.2, 0.5, 6),
    new THREE.MeshStandardMaterial({ color: 0xd5d9df, roughness: 0.2, metalness: 0.78 }),
  );
  head.position.y = 1.9;
  head.castShadow = true;
  group.add(head);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.09, 12),
    new THREE.MeshStandardMaterial({ color: 0x9a6a34, roughness: 0.38, metalness: 0.42 }),
  );
  collar.position.y = 1.68;
  group.add(collar);

  const featherMaterial = new THREE.MeshStandardMaterial({ color: 0x9e3431, roughness: 0.7, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const feather = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.52, 0.035), featherMaterial);
    feather.position.set(side * 0.12, -1.45, 0);
    feather.rotation.z = side * 0.34;
    feather.castShadow = true;
    group.add(feather);
  }

  return group;
}

export interface ArrowPierceEffectProps {
  card: Card;
  duration?: number;
  paused?: boolean;
  cardSize?: number;
  className?: string;
}

export function ArrowPierceEffect({ card, duration = 3.8, paused = false, cardSize = 85, className = '' }: ArrowPierceEffectProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const resizeRef = useRef<(() => void) | null>(null);
  const pausedRef = useRef(paused);
  const cardSizeRef = useRef(cardSize);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => {
    cardSizeRef.current = cardSize;
    resizeRef.current?.();
  }, [cardSize]);
  const cycle = Number.isFinite(duration) ? Math.max(2, duration) : 3.8;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.domElement.setAttribute('aria-label', `${card.name} 中箭特效`);
    renderer.domElement.setAttribute('role', 'img');
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 80);
    camera.position.set(3.2, 2.25, 8.8);
    camera.lookAt(0, 0, 0);
    scene.add(new THREE.AmbientLight(0xf0e2ce, 1.8));
    const key = new THREE.DirectionalLight(0xffe3b4, 4.2);
    key.position.set(-3, 5, 7);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x7da7d8, 2.4);
    rim.position.set(4, -1, -4);
    scene.add(rim);

    const cardTexture = new THREE.CanvasTexture(document.createElement('canvas'));
    cardTexture.colorSpace = THREE.SRGBColorSpace;
    cardTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const cardRig = new THREE.Group();
    cardRig.rotation.set(-0.08, -0.13, -0.025);
    scene.add(cardRig);

    const cardBody = new THREE.Mesh(
      new THREE.BoxGeometry(2, 3, 0.075),
      new THREE.MeshStandardMaterial({ color: 0x8d7655, roughness: 0.62, metalness: 0.2 }),
    );
    cardBody.castShadow = true;
    cardBody.receiveShadow = true;
    cardRig.add(cardBody);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 3),
      new THREE.MeshStandardMaterial({ map: cardTexture, roughness: 0.45, metalness: 0.05 }),
    );
    face.position.z = 0.043;
    cardRig.add(face);
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 3),
      new THREE.MeshStandardMaterial({ color: 0x262016, roughness: 0.75 }),
    );
    back.position.z = -0.043;
    back.rotation.y = Math.PI;
    cardRig.add(back);

    const direction = new THREE.Vector3(0.65, -0.08, 0.76).normalize();
    const arrow = makeArrow(direction);
    scene.add(arrow);
    const arrowStart = direction.clone().multiplyScalar(-5.3);
    const arrowTarget = direction.clone().multiplyScalar(0.55);
    arrow.position.copy(arrowStart);

    const impact = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 24),
      new THREE.MeshBasicMaterial({ color: 0x160f0b, transparent: true, opacity: 0 }),
    );
    impact.position.set(0.11, -0.065, 0.052);
    cardRig.add(impact);
    const impactRing = new THREE.Mesh(
      new THREE.RingGeometry(0.11, 0.17, 24),
      new THREE.MeshBasicMaterial({ color: 0xd46b34, transparent: true, opacity: 0, side: THREE.DoubleSide }),
    );
    impactRing.position.copy(impact.position).add(new THREE.Vector3(0, 0, 0.002));
    cardRig.add(impactRing);

    const rebuild = () => {
      const source = resolveCardArt(card);
      if (source.portrait) loadPortrait(source.portrait);
      const styleId = resolveStyleId(source);
      if (styleId) void loadStyle(styleId);
      void loadDeckStyles();
      cardTexture.image = getCardCanvas(source, { width: 640 });
      cardTexture.needsUpdate = true;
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
      const viewHeight = Math.max(3 / (Math.min(1, camera.aspect) * cardSizeRef.current / 100), 3.65);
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
      const flight = smoothstep(0.04, 0.48, p);
      const impactPulse = smoothstep(0.43, 0.53, p);
      const settle = Math.exp(-Math.max(0, p - 0.46) * 7);
      arrow.position.lerpVectors(arrowStart, arrowTarget, flight);
      arrow.rotation.z = Math.sin((p - 0.46) * 36) * 0.025 * settle;
      const tremor = Math.sin((p - 0.46) * 28) * 0.025 * settle;
      cardRig.rotation.set(-0.08 + tremor, -0.13, -0.025 + tremor * 0.7);
      impact.material.opacity = impactPulse * 0.82;
      impactRing.material.opacity = smoothstep(0.44, 0.52, p) * (1 - smoothstep(0.72, 0.94, p)) * 0.72;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick(last);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      offPortrait(); offStyle(); offDeck();
      cardBody.geometry.dispose();
      (cardBody.material as THREE.Material).dispose();
      face.geometry.dispose(); (face.material as THREE.Material).dispose();
      back.geometry.dispose(); (back.material as THREE.Material).dispose();
      cardTexture.dispose();
      arrow.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          (object.material as THREE.Material).dispose();
        }
      });
      impact.geometry.dispose(); (impact.material as THREE.Material).dispose();
      impactRing.geometry.dispose(); (impactRing.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [card, cycle]);

  return <div ref={hostRef} className={`fx-arrow ${className}`.trim()} />;
}
