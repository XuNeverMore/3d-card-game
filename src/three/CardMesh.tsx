import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Card, PaletteId } from '../core/schema';
import {
  getCardCanvas, getBackCanvas, subscribePortraits, loadPortrait,
  INFO_ICON_UV, TEX_W, TEX_H,
} from './cardTexture';
import { CARD_W, CARD_H } from '../core/layout';
import { frameBus } from './bus';

const W = CARD_W;
const H = CARD_H;
const THICK = 0.045;

interface CardMeshProps {
  card: Card;
  palette: PaletteId;
  hovered: boolean;
  selected: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  /** 点卡面右下角的 ⓘ：进入讲解（运镜到屏幕左半边） */
  onInfo: (id: string) => void;
  /** 这张卡正在被讲解时的目标位姿（由场景按画幅算好）；null = 跟随时间轴 */
  focusPose: { x: number; y: number; z: number; rx: number; ry: number; s: number; glow: number } | null;
}

/** 说明图标 ⓘ 的悬停热区（略微放大，手指/鼠标都好点） */
function isInfoHit(e: ThreeEvent<PointerEvent | MouseEvent>): boolean {
  const uv = e.uv;
  if (!uv) return false;
  // three 的 uv 原点在纹理左下角，而画布坐标原点在左上角，所以 v 要翻过来。
  // uv 是「按贴图宽高归一化」的，纵轴要乘宽高比才是真正的圆形热区。
  const u = uv.x;
  const vTop = 1 - uv.y;
  const du = u - INFO_ICON_UV.u;
  const dv = (vTop - INFO_ICON_UV.vTop) * (TEX_H / TEX_W);
  const r = INFO_ICON_UV.r * 1.45;
  return Math.sqrt(du * du + dv * dv) <= r;
}

export function CardMesh({ card, palette, hovered, selected, onHover, onSelect, onInfo, focusPose }: CardMeshProps) {
  const group = useRef<THREE.Group>(null);
  // 讲解位姿也要插值，否则从时间轴切到讲解的瞬间卡片会瞬移
  const focused = useRef({ active: false, t: 0 });
  const glowRef = useRef<THREE.Mesh>(null);
  const [portraitTick, setPortraitTick] = useState(0);
  const [infoHover, setInfoHover] = useState(false);

  // 立绘是异步加载的：加载完重画一次卡面（卡面由「一张图 + 名字 + ⓘ」组成）
  useEffect(() => subscribePortraits(() => setPortraitTick((t) => t + 1)), []);
  useEffect(() => {
    if (card.portrait) loadPortrait(card.portrait);
  }, [card.portrait]);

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
  }, [card.id, card.name, card.kind, card.summary, card.details, card.stats, card.subtitle, card.tags, card.era, card.color, card.caption, card.portrait, palette, portraitTick]);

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
  const geometry = useMemo(() => new THREE.BoxGeometry(W, H, THICK, 1, 1, 1), []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // 每帧读取时间轴状态，不使用 React 状态驱动（保证平滑）
  useFrame((_, dt) => {
    const g = group.current;
    const st = frameBus.state;
    if (!g || !st) return;
    const tracked = st.cards.find((c) => c.cardId === card.id);
    // 点 ⓘ 时这张卡可能还没出场（不在这几幕里）——那就按讲解位姿直接把它叫出来
    if (!tracked && !focusPose) {
      g.visible = false;
      return;
    }
    const view = tracked ?? {
      x: focusPose!.x, y: focusPose!.y, z: focusPose!.z,
      rx: focusPose!.rx, ry: focusPose!.ry, s: focusPose!.s, o: 1, glow: 0, focused: true,
    };
    g.visible = focusPose ? true : view.o > 0.01;
    // YXZ：先绕世界 Y 自转（平放时等于在桌面上转动），再绕 X 倾倒。
    // 讲解中的卡牌目标位姿改由 focusPose 给出（左半边、立起、放大），其余仍跟随时间轴。
    const want = focusPose;
    focused.current.t += ((want ? 1 : 0) - focused.current.t) * Math.min(1, dt * 4.2);
    const k = focused.current.t;
    const tx = want ? want.x : view.x;
    const ty = want ? want.y : view.y;
    const tz = want ? want.z : view.z;
    const rx = want ? want.rx : view.rx;
    const ry = want ? want.ry : view.ry;
    const ts = want ? want.s : view.s;
    g.position.set(
      view.x + (tx - view.x) * k,
      view.y + (ty - view.y) * k,
      view.z + (tz - view.z) * k,
    );
    g.rotation.set(view.rx + (rx - view.rx) * k, view.ry + (ry - view.ry) * k, 0, 'YXZ');
    const lift = view.focused ? 0.02 : 0;
    g.position.y += lift;
    const s = view.s + (ts - view.s) * k;
    g.scale.setScalar(s);

    // 悬停/选中时轻微抬起
    const hoverLift = hovered ? 0.12 : 0;
    const selectLift = selected ? 0.06 : 0;
    if (hoverLift || selectLift) {
      g.position.y += (hoverLift + selectLift) * s;
    }

    const front = mats[4] as THREE.MeshStandardMaterial;
    const glow = view.glow + ((want?.glow ?? view.glow) - view.glow) * k;
    const targetEmissive = glow * 0.35 + (hovered ? 0.16 : 0) + (selected ? 0.08 : 0) + (infoHover ? 0.14 : 0);
    front.emissive.set('#d9b678');
    front.emissiveIntensity += (targetEmissive - front.emissiveIntensity) * Math.min(1, dt * 6);
    const alpha = focusPose ? 1 : view.o;
    for (let i = 0; i < 4; i++) {
      const m = mats[i] as THREE.MeshStandardMaterial;
      m.transparent = alpha < 0.99;
      m.opacity = alpha;
    }
    front.transparent = alpha < 0.99;
    front.opacity = alpha;
    const bm = mats[5] as THREE.MeshStandardMaterial;
    bm.transparent = alpha < 0.99;
    bm.opacity = alpha;

    // 发光光圈（讲解时出现的背光）
    if (glowRef.current) {
      const gm = glowRef.current.material as THREE.MeshBasicMaterial;
      const target = Math.max(view.focused ? 0.5 : 0, glow * 0.2);
      gm.opacity += (target - gm.opacity) * Math.min(1, dt * 4);
      glowRef.current.visible = gm.opacity > 0.01;
      glowRef.current.scale.setScalar(1 + Math.sin(performance.now() / 900) * 0.02);
    }
  });

  const handleMove = (e: ThreeEvent<PointerEvent>) => {
    const hit = isInfoHit(e);
    if (hit !== infoHover) {
      setInfoHover(hit);
      document.body.style.cursor = hit ? 'pointer' : '';
    }
  };
  const handleOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHover(card.id);
    document.body.style.cursor = 'pointer';
  };
  const handleOut = () => {
    onHover(null);
    setInfoHover(false);
    document.body.style.cursor = '';
  };

  return (
    <group ref={group}>
      <mesh
        geometry={geometry}
        material={mats}
        castShadow
        receiveShadow
        onPointerOver={handleOver}
        onPointerMove={handleMove}
        onPointerOut={handleOut}
        onClick={(e) => {
          e.stopPropagation();
          // 点 ⓘ：直接进入讲解位（运镜到左半边 + 右侧出简介）；点卡面其它地方：选中并跳到这一幕
          if (isInfoHit(e)) {
            onInfo(card.id);
            return;
          }
          onSelect(card.id);
        }}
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
