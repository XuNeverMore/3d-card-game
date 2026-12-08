import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Card, PaletteId } from '../core/schema';
import {
  getCardCanvas, getBackCanvas, subscribePortraits, loadPortrait,
  loadStyle, subscribeStyles, loadDeckStyles, resolveStyleId, resolveCardArt, subscribeDeckStyles,
} from './cardTexture';
import { CARD_W, CARD_H } from '../core/layout';
import { CARD_THICKNESS } from '../core/cardMetrics';
import { frameBus } from './bus';
import { cardSize, drawCard } from '../cards/cardArt';
import { transport } from '../player';
import { useStudio } from '../store';

const W = CARD_W;
const H = CARD_H;
const THICK = CARD_THICKNESS;

interface CardMeshProps {
  card: Card;
  palette: PaletteId;
  hovered: boolean;
  selected: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  /** 双击卡面：进入讲解（运镜到屏幕左半边） */
  onInfo: (id: string) => void;
  /** 这张卡正在被讲解时的目标位姿（由场景按画幅算好）；null = 跟随时间轴 */
  focusPose: { x: number; y: number; z: number; rx: number; ry: number; s: number; glow: number } | null;
}

export function CardMesh({ card, palette, hovered, selected, onHover, onSelect, onInfo, focusPose }: CardMeshProps) {
  const group = useRef<THREE.Group>(null);
  // 讲解位姿也要插值，否则从时间轴切到讲解的瞬间卡片会瞬移
  const focused = useRef({ active: false, t: 0 });
  const glowRef = useRef<THREE.Mesh>(null);
  const [portraitTick, setPortraitTick] = useState(0);
  // 图片素材（立绘 / 装饰）异步加载完成后触发重画
  const [artTick, setArtTick] = useState(0);
  const video = useRef<HTMLVideoElement | null>(null);
  const drawnVideoTime = useRef(-1);
  // 渲染用的卡：牌库是唯一真相来源，项目卡只给牌库缺的字段兜底
  const renderCard = resolveCardArt(card);
  const videoStart = useStudio((state) => state.timeline?.beats.find(({ beat }) =>
    beat.type === 'card' && beat.cardId === card.id)?.start ?? 0);

  useEffect(() => {
    if (!renderCard.video) return;
    const element = document.createElement('video');
    element.muted = true;
    element.playsInline = true;
    element.loop = true;
    element.preload = 'auto';
    element.src = renderCard.video;
    video.current = element;
    drawnVideoTime.current = -1;
    return () => {
      video.current = null;
      element.pause();
      element.removeAttribute('src');
      element.load();
    };
  }, [renderCard.video]);

  // 卡面样式：同 id 以牌库为准
  const styleId = resolveStyleId(renderCard);
  // 立绘 / 装饰素材是异步加载的：加载完重画一次卡面
  useEffect(() => {
    const offPortrait = subscribePortraits(() => setPortraitTick((t) => t + 1));
    const offStyle = subscribeStyles(() => setArtTick((t) => t + 1));
    const offDeck = subscribeDeckStyles(() => {
      const rc = resolveCardArt(card);
      if (rc.portrait) loadPortrait(rc.portrait);
      const id = resolveStyleId(rc);
      if (id) void loadStyle(id);
      setArtTick((t) => t + 1);
    });
    void loadDeckStyles();
    return () => { offPortrait(); offStyle(); offDeck(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id]);
  useEffect(() => {
    if (renderCard.portrait) loadPortrait(renderCard.portrait);
  }, [renderCard.portrait]);
  useEffect(() => {
    if (styleId) void loadStyle(styleId);
  }, [styleId]);

  const { frontTex, backTex, sideMat } = useMemo(() => {
    const still = getCardCanvas(renderCard, { palette });
    let canvas = still;
    if (renderCard.video) {
      const { w, h } = cardSize(512);
      canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d')?.drawImage(still, 0, 0, w, h);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    const back = new THREE.CanvasTexture(getBackCanvas(palette, styleId));
    back.colorSpace = THREE.SRGBColorSpace;
    return {
      frontTex: tex,
      backTex: back,
      sideMat: new THREE.MeshStandardMaterial({ color: '#20201c', roughness: 0.7, metalness: 0.35 }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id, card.name, card.kind, card.summary, card.details, card.stats, card.subtitle, card.tags, card.era, card.color, card.caption, renderCard.portrait, renderCard.video, styleId, palette, portraitTick, artTick]);

  useEffect(() => { drawnVideoTime.current = -1; }, [frontTex]);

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
  useEffect(() => () => {
    mats[4].dispose();
    mats[5].dispose();
  }, [mats]);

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
      video.current?.pause();
      return;
    }
    const view = tracked ?? {
      x: focusPose!.x, y: focusPose!.y, z: focusPose!.z,
      rx: focusPose!.rx, ry: focusPose!.ry, s: focusPose!.s, o: 1, glow: 0, focused: true,
    };
    g.visible = focusPose ? true : view.o > 0.01;
    const clip = video.current;
    if (clip && g.visible && clip.readyState >= 1) {
      const playing = transport.playing && !focusPose;
      const elapsed = Math.max(0, st.time - videoStart);
      const target = Number.isFinite(clip.duration) && clip.duration > 0 ? elapsed % clip.duration : elapsed;
      const drift = Math.abs(clip.currentTime - target);
      if (!clip.seeking && drift > (playing ? 0.2 : 0.04)) clip.currentTime = target;
      if (playing) {
        clip.playbackRate = transport.speed;
        if (clip.paused) void clip.play().catch(() => {});
      } else if (!clip.paused) {
        clip.pause();
      }
      if (!clip.seeking && clip.readyState >= 2 && drawnVideoTime.current !== clip.currentTime) {
        const canvas = frontTex.image as HTMLCanvasElement;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawCard(ctx, card, { palette, width: canvas.width, image: clip });
          drawnVideoTime.current = clip.currentTime;
          frontTex.needsUpdate = true;
        }
      }
    } else if (clip && !clip.paused) {
      clip.pause();
    }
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
    const targetEmissive = glow * 0.35 + (hovered ? 0.16 : 0) + (selected ? 0.08 : 0);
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

  const handleOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHover(card.id);
    document.body.style.cursor = 'pointer';
  };
  const handleOut = () => {
    onHover(null);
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
        onPointerOut={handleOut}
        onClick={(e) => {
          e.stopPropagation();
          // 单击：选中并跳到这一幕
          onSelect(card.id);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          // 双击：进入讲解位（运镜到左半边 + 看简介）
          onInfo(card.id);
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
