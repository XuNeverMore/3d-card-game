import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Card, PaletteId } from '../core/schema';
import { getCardCanvas, getBackCanvas, subscribePortraits, TEX_W, TEX_H } from './cardTexture';
import { CARD_W, CARD_H } from '../core/layout';
const CARD_DIMENSIONS = { width: CARD_W, height: CARD_H };
import { frameBus } from './bus';

const W = CARD_DIMENSIONS.width;
const H = CARD_DIMENSIONS.height;
const THICK = 0.045;

interface CardMeshProps {
  card: Card;
  palette: PaletteId;
  hovered: boolean;
  selected: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}

export function CardMesh({ card, palette, hovered, selected, onHover, onSelect }: CardMeshProps) {
  const group = useRef<THREE.Group>(null);
  const glowRef = useRef<THREE.Mesh>(null);
  const [portraitTick, setPortraitTick] = useState(0);
  const { camera, raycaster } = useThree();

  useEffect(() => subscribePortraits(() => setPortraitTick((t) => t + 1)), []);

  const { frontTex, backTex, sideMat } = useMemo(() => {
    const canvas = getCardCanvas(card, { palette });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    const back = new THREE.CanvasTexture(getBackCanvas(palette));
    back.colorSpace = THREE.SRGBColorSpace;
    return {
      frontTex: tex,
      backTex: back,
      sideMat: new THREE.MeshStandardMaterial({ color: '#20201c', roughness: 0.7, metalness: 0.35 }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id, card.name, card.kind, card.summary, card.stats, card.subtitle, card.tags, card.era, card.color, palette, portraitTick]);

  useEffect(() => () => {
    frontTex.dispose();
    backTex.dispose();
    sideMat.dispose();
  }, [frontTex, backTex, sideMat]);

  const mats = useMemo(() => {
    const front = new THREE.MeshStandardMaterial({
      map: frontTex, roughness: 0.42, metalness: 0.18, transparent: false,
      emissive: new THREE.Color('#000000'), emissiveIntensity: 0,
    });
    const back = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.6, metalness: 0.2 });
    // 材质顺序: +x, -x, +y, -y, +z, -z
    return [sideMat, sideMat, sideMat, sideMat, front, back];
  }, [frontTex, backTex, sideMat]);

  // 卡牌板：宽 W、高 H、厚 THICK，正面朝 +Z（材质槽 4）。
  // 平放时 rx = -π/2（正面朝上）；讲解立起时 rx ≈ 0（正面朝向镜头）。
  const geometry = useMemo(() => new THREE.BoxGeometry(W, H, THICK, 1, 1, 1), []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // 每帧读取时间轴状态，不使用 React 状态驱动（保证平滑）
  useFrame((_, dt) => {
    const g = group.current;
    const st = frameBus.state;
    if (!g || !st) return;
    const view = st.cards.find((c) => c.cardId === card.id);
    if (!view) {
      g.visible = false;
      return;
    }
    g.visible = view.o > 0.01;
    // 基准姿态：平躺（rx=-90°）→ 立起
    // 时间轴给出的 rx 是"平放"基准（-PI/2），这里直接采用并叠加卡片自身厚度偏移
    g.position.set(view.x, view.y, view.z);
    // YXZ：先绕世界 Y 自转（平放时等于在桌面上转动），再绕 X 倾倒
    g.rotation.set(view.rx, view.ry, 0, 'YXZ');
    const lift = view.focused ? 0.02 : 0;
    g.position.y += lift;
    const s = view.s;
    g.scale.setScalar(s);

    // 悬停/选中时轻微抬起
    const hoverLift = hovered ? 0.12 : 0;
    const selectLift = selected ? 0.06 : 0;
    if (hoverLift || selectLift) {
      g.position.y += (hoverLift + selectLift) * s;
    }

    const front = mats[4] as THREE.MeshStandardMaterial;
    const targetEmissive = view.glow * 0.35 + (hovered ? 0.16 : 0) + (selected ? 0.08 : 0);
    front.emissive.set('#d9b678');
    front.emissiveIntensity += (targetEmissive - front.emissiveIntensity) * Math.min(1, dt * 6);
    front.opacity = 1;
    for (let i = 0; i < 4; i++) {
      const m = mats[i] as THREE.MeshStandardMaterial;
      m.transparent = view.o < 0.99;
      m.opacity = view.o;
    }
    front.transparent = view.o < 0.99;
    front.opacity = view.o;
    const bm = mats[5] as THREE.MeshStandardMaterial;
    bm.transparent = view.o < 0.99;
    bm.opacity = view.o;

    // 发光光圈（讲解时出现的背光）
    if (glowRef.current) {
      const gm = glowRef.current.material as THREE.MeshBasicMaterial;
      const target = view.focused ? 0.5 : view.glow * 0.16;
      gm.opacity += (target - gm.opacity) * Math.min(1, dt * 4);
      glowRef.current.visible = gm.opacity > 0.01;
      glowRef.current.scale.setScalar(1 + Math.sin(performance.now() / 900) * 0.02);
    }
  });

  const handleOver = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    onHover(card.id);
    document.body.style.cursor = 'pointer';
  };
  const handleOut = () => {
    onHover(null);
    document.body.style.cursor = '';
  };

  void camera;
  void raycaster;

  return (
    <group ref={group}>
      <mesh
        geometry={geometry}
        material={mats}
        castShadow
        receiveShadow
        onPointerOver={handleOver}
        onPointerOut={handleOut}
        onClick={(e) => { e.stopPropagation(); onSelect(card.id); }}
      />
      {/* 背光光晕 */}
      <mesh ref={glowRef} position={[0, 0, -THICK * 0.9]}>
        <planeGeometry args={[W * 1.9, H * 1.9]} />
        <meshBasicMaterial color="#e8c98a" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  );
}

export const CARD_TEX_ASPECT = TEX_W / TEX_H;
