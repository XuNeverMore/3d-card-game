import { useContext, useEffect, useMemo, useRef, useState, type ReactNode, type ComponentProps, type RefObject } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Card, PaletteId } from '../core/schema';
import {
  getCardCanvas, getBackCanvas, subscribePortraits, loadPortrait,
  loadBackStyles, subscribeBackStyles,
  loadStyle, subscribeStyles, loadDeckStyles, resolveStyleId, resolveCardArt, subscribeDeckStyles,
} from './cardTexture';
import { CARD_W, CARD_H } from '../core/layout';
import { CARD_THICKNESS, CARD_CORNER_RATIO } from '../core/cardMetrics';
import { PALETTE_META } from '../core/schema';
import { makeGlowCanvas, GLOW_BAND } from './glowEdge';
import { CardEffectTime, FrameBusContext } from './bus';
import { cardSize, drawCard } from '../cards/cardArt';
import { transport } from '../player';
import { useStudio } from '../store';
import { ARC_LIGHT_ID, BURN_AWAY_ID, DEVOUR_ID, FLOAT_ID, SAND_SWEEP_ID, isExitFx, type CardFxId } from '../fx/catalog';
import { explicitFxParams, numParam, type FxParamValues } from '../fx/params';
import type { Defaults } from '../fx/fxDefaults';
import { createFloatPhase, floatOffset, floatPhaseAt } from '../fx/float';
import { useFxDefaults } from '../fx/fxDefaults';
import { CardExit } from './CardExit';
import { DevouredCard } from './DevouredCard';
import { BurningCard } from './BurningCard';
import { CardFxAura } from './CardFxAura';
import { ArcLightSlash } from './ArcLightSlash';
import { SandSweptCard } from './SandSweptCard';
import { bindingActive, bindingParams, cardFxBindings, type CardFxBinding } from '../fx/cardFx';

const W = CARD_W;
const H = CARD_H;
const THICK = CARD_THICKNESS;
/** 各向异性上限：近看/斜看卡面时，斜向的边框与印章字才不会被 mipmap 糊成一片 */
const MAX_ANISO = 16;

// Three.js 的射线拾取会遍历隐藏物体，卡面切换时只让当前可见的网格响应。
function raycastBody(this: THREE.Mesh, ray: THREE.Raycaster, hits: THREE.Intersection[]) {
  if (this.visible) THREE.Mesh.prototype.raycast.call(this, ray, hits);
}
function raycastTimedGroup(this: THREE.Group) { return this.visible; }

/** 每个特效独立计时：时间轴用 CardEffectTime，自由预览用本地时钟。 */
function useBindingPlayback(binding: CardFxBinding | undefined, defaults: Defaults, paused: boolean) {
  const bus = useContext(FrameBusContext);
  const timelineTime = useContext(CardEffectTime);
  const state = useRef({ age: 0, active: true });
  useFrame((_, dt) => {
    if (!binding) { state.current = { age: 0, active: false }; return; }
    if (timelineTime !== undefined) state.current.age = timelineTime;
    else if (!paused) state.current.age += bus.delta ?? dt;
    state.current.active = bindingActive(binding, state.current.age, defaults);
  }, -1);
  return state;
}

function TimedFx({ binding, defaults, paused, replacedBody, children }: {
  binding: CardFxBinding; defaults: Defaults; paused: boolean; children: ReactNode;
  replacedBody?: RefObject<THREE.Mesh | null>;
}) {
  const group = useRef<THREE.Group>(null);
  const playback = useBindingPlayback(binding, defaults, paused);
  useFrame(() => {
    const { active } = playback.current;
    if (group.current) group.current.visible = active;
    if (replacedBody?.current) replacedBody.current.visible = !active;
  });
  return <group ref={group} raycast={raycastTimedGroup}>{children}</group>;
}

interface CardMeshProps {
  card: Card;
  /** 舞台实例 ID；同一张牌库卡牌可多次放上舞台，每个实例必须独立匹配位姿 */
  instanceId?: string;
  /** 是否显示卡牌外侧的荧光叠加层；模拟器可关闭，避免出现附着的半透明区域 */
  showGlow?: boolean;
  unlit?: boolean;
  /** 旧版单特效字段；新数据使用 cardLoopFx / cardSingleFx。 */
  cardFx?: CardFxId;
  cardLoopFx?: CardFxBinding[];
  cardSingleFx?: CardFxBinding;
  cardFxPaused?: boolean;
  cardFxOpacity?: number;
  /** 卡牌特效速度倍率（1 = 原速） */
  cardFxSpeed?: number;
  /** 卡牌特效自定义颜色（hex，如沙化沙粒色；缺省由组件用默认色） */
  cardFxColor?: string;
  /** 卡牌特效可调参数（key 见 src/fx/params.ts）；缺省项用保存的默认值补齐 */
  cardFxParams?: FxParamValues;
  cardFxReplayKey?: number;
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

export function CardMesh({ card, instanceId, showGlow = true, unlit = false, cardFx, cardLoopFx, cardSingleFx, cardFxPaused = false, cardFxOpacity = 1, cardFxSpeed = 1, cardFxColor, cardFxParams, cardFxReplayKey, palette, hovered, selected, onHover, onSelect, onInfo, focusPose }: CardMeshProps) {
  const frameBus = useContext(FrameBusContext);
  const savedFxDefaults = useFxDefaults();
  const bindings = useMemo(() => cardFxBindings({ cardFx, cardFxParams: explicitFxParams(cardFxParams, cardFxSpeed, cardFxColor), cardLoopFx, cardSingleFx }), [cardFx, cardFxParams, cardFxSpeed, cardFxColor, cardLoopFx, cardSingleFx]);
  const loops = bindings.loops;
  const single = bindings.single;
  const singleId = single?.id;
  const exitFx = singleId && isExitFx(singleId) ? singleId : undefined;
  const sandSweep = singleId === SAND_SWEEP_ID;
  const floatBinding = loops.find((binding) => binding.id === FLOAT_ID);
  const floatParams = useMemo(() => floatBinding ? bindingParams(floatBinding, savedFxDefaults) : {}, [floatBinding, savedFxDefaults]);
  const singleParams = useMemo(() => single ? bindingParams(single, savedFxDefaults) : {}, [single, savedFxDefaults]);
  // 退场与沙化都要替换卡面本体；单次特效播完后自动恢复原卡面。
  const replacesBody = Boolean(exitFx || sandSweep || singleId === BURN_AWAY_ID || singleId === DEVOUR_ID);
  const bodyMesh = useRef<THREE.Mesh>(null);
  const floatPlayback = useBindingPlayback(floatBinding, savedFxDefaults, cardFxPaused);
  const group = useRef<THREE.Group>(null);
  // 讲解位姿也要插值，否则从时间轴切到讲解的瞬间卡片会瞬移
  const focused = useRef({ active: false, t: 0 });
  const glowRef = useRef<THREE.Mesh>(null);
  // 「上下浮动」的相位与权重：切换特效时幅度渐入渐出，改速率不跳相
  const float = useRef({ ...createFloatPhase(), weight: 0 });
  const [portraitTick, setPortraitTick] = useState(0);
  // 图片素材（立绘 / 装饰）异步加载完成后触发重画
  const [artTick, setArtTick] = useState(0);
  const video = useRef<HTMLVideoElement | null>(null);
  const drawnVideoTime = useRef(-1);
  const lastInkPhase = useRef(-1);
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
    // 卡背按势力取：卡背列表加载完 / 被改过都要重画
    const offBack = subscribeBackStyles(() => setArtTick((t) => t + 1));
    const offDeck = subscribeDeckStyles(() => {
      const rc = resolveCardArt(card);
      if (rc.portrait) loadPortrait(rc.portrait);
      const id = resolveStyleId(rc);
      if (id) void loadStyle(id);
      setArtTick((t) => t + 1);
    });
    void loadDeckStyles();
    void loadBackStyles();
    return () => { offPortrait(); offStyle(); offDeck(); offBack(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id]);
  useEffect(() => {
    if (renderCard.portrait) loadPortrait(renderCard.portrait);
  }, [renderCard.portrait]);
  useEffect(() => {
    if (styleId) void loadStyle(styleId);
  }, [styleId]);

  // 讲解位会把卡牌放大到几乎撑满半屏，1024 宽的贴图近看会糊。
  // 这里给讲解单独一份 2 倍分辨率的卡面（2048×3072），闲置时仍用 1024 省显存。
  const focusActive = Boolean(focusPose);
  const frontInk = renderCard.frontInk ?? null;
  // 卡背只认势力样式：卡自带的 backInk（旧水墨背）不再参与，避免它把势力卡背盖掉。
  // 动态水墨：卡牌贴图要逐帧重画，不能共享缓存画布
  const inkAnimated = !renderCard.video && Boolean(frontInk?.animated);
  const { frontTex, backTex, sideMat } = useMemo(() => {
    const baseW = focusActive ? 2048 : 1024;
    const { w, h } = cardSize(baseW);
    const still = getCardCanvas(renderCard, { palette, width: baseW });
    let canvas = still;
    if (renderCard.video || inkAnimated) {
      canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d')?.drawImage(still, 0, 0, w, h);
    }
    const backCanvas = getBackCanvas(palette, renderCard.faction ?? null, focusActive ? 2048 : 1024);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = MAX_ANISO;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    const back = new THREE.CanvasTexture(backCanvas);
    back.colorSpace = THREE.SRGBColorSpace;
    back.anisotropy = MAX_ANISO;
    back.minFilter = THREE.LinearMipmapLinearFilter;
    return {
      frontTex: tex,
      backTex: back,
      sideMat: new THREE.MeshStandardMaterial({ color: '#20201c', roughness: 0.7, metalness: 0.35, fog: false }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id, card.name, card.kind, card.summary, card.details, card.stats, card.subtitle, card.tags, card.era, card.color, card.caption, renderCard.portrait, renderCard.video, renderCard.faction, JSON.stringify(frontInk), inkAnimated, styleId, palette, portraitTick, artTick, focusActive]);

  useEffect(() => { drawnVideoTime.current = -1; lastInkPhase.current = -1; }, [frontTex]);

  useEffect(() => () => {
    frontTex.dispose();
    backTex.dispose();
    sideMat.dispose();
  }, [frontTex, backTex, sideMat]);

  const mats = useMemo(() => {
    if (unlit) {
      const edge = new THREE.MeshBasicMaterial({color:'#20201c', fog:false});
      return [edge, edge, edge, edge, new THREE.MeshBasicMaterial({map:frontTex, fog:false}),
        new THREE.MeshBasicMaterial({map:backTex, fog:false})];
    }
    const front = new THREE.MeshStandardMaterial({
      map: frontTex, roughness: 0.42, metalness: 0.18, transparent: false,
      emissive: new THREE.Color('#000000'), emissiveIntensity: 0,
      // 雾只该压环境，不该糊到卡面上：浓雾天气里卡片仍要看得清
      fog: false,
    });
    const back = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.6, metalness: 0.2, fog: false });
    // 材质顺序: +x, -x, +y, -y, +z, -z
    return [sideMat, sideMat, sideMat, sideMat, front, back];
  }, [frontTex, backTex, sideMat, unlit]);
  useEffect(() => () => {
    mats[4].dispose();
    mats[5].dispose();
    if (unlit) mats[0].dispose();
  }, [mats, unlit]);

  // 圆角实体卡：同一 ExtrudeGeometry 的 +Z/-Z 两个端面分别使用正/背卡贴图，圆角半径沿用牌库卡面比例。
  const geometry = useMemo(() => {
    const radius = Math.min(W, H) * CARD_CORNER_RATIO;
    const shape = new THREE.Shape();
    shape.moveTo(-W / 2 + radius, -H / 2);
    shape.lineTo(W / 2 - radius, -H / 2);
    shape.quadraticCurveTo(W / 2, -H / 2, W / 2, -H / 2 + radius);
    shape.lineTo(W / 2, H / 2 - radius);
    shape.quadraticCurveTo(W / 2, H / 2, W / 2 - radius, H / 2);
    shape.lineTo(-W / 2 + radius, H / 2);
    shape.quadraticCurveTo(-W / 2, H / 2, -W / 2, H / 2 - radius);
    shape.lineTo(-W / 2, -H / 2 + radius);
    shape.quadraticCurveTo(-W / 2, -H / 2, -W / 2 + radius, -H / 2);
    const g = new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false, curveSegments: 8 });
    g.translate(0, 0, -THICK / 2);
    const positions = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    // ExtrudeGeometry 首个原始分组包含两侧端面，前后端面顶点数量相同；按完整卡面 UV 展开并镜像背面。
    const capVertexCount = g.groups[0]?.count ?? 0;
    const faceVertexCount = capVertexCount / 2;
    for (const [start, count, mirrored] of [[0, faceVertexCount, true], [faceVertexCount, faceVertexCount, false]] as const) {
      for (let i = start; i < start + count; i++) {
        const x = positions.getX(i);
        const y = positions.getY(i);
        uv.setXY(i, mirrored ? (W / 2 - x) / W : (x + W / 2) / W, (y + H / 2) / H);
      }
    }
    g.clearGroups();
    g.addGroup(0, faceVertexCount, 5); // 背面
    g.addGroup(faceVertexCount, faceVertexCount, 4); // 正面
    g.addGroup(capVertexCount, positions.count - capVertexCount, 0); // 圆角侧边
    uv.needsUpdate = true;
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // 荧光边缘贴图：按调色板的辉光色重新生成，圆角与卡面一致
  // 流光时会把 glowTex.current.image 换成带“流动亮段”的画布，纹理对象本身保持稳定
  const glowTex = useRef<THREE.CanvasTexture>(null);
  const baseGlow = useRef<HTMLCanvasElement>(null);
  const flowTime = useRef(0);
  const lastFlowMs = useRef(0);
  useEffect(() => {
    const base = makeGlowCanvas(PALETTE_META[palette]?.glow ?? '#ffd37a', 512, CARD_CORNER_RATIO);
    const tex = new THREE.CanvasTexture(base);
    tex.colorSpace = THREE.SRGBColorSpace;
    glowTex.current = tex;
    baseGlow.current = base;
    return () => tex.dispose();
  }, [palette]);
  useEffect(() => () => {
    if (glowTex.current) glowTex.current.dispose();
  }, []);

  // 每帧读取时间轴状态，不使用 React 状态驱动（保证平滑）
  useFrame((state, dt) => {
    const g = group.current;
    const st = frameBus.state;
    if (!g || !st) return;
    const tracked = st.cards.find((c) => c.cardId === (instanceId ?? card.id));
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
    // 动态水墨：15fps 重绘（时间轴时间做相位，录制与预览完全对得上）
    if (inkAnimated && g.visible && Math.abs(st.time - lastInkPhase.current) > 0.066) {
      lastInkPhase.current = st.time;
      const fc = frontTex.image as HTMLCanvasElement;
      getCardCanvas(renderCard, { palette, width: fc.width, ink: frontInk, phase: st.time, target: fc });
      frontTex.needsUpdate = true;
    }
    const clip = video.current;
    if (clip && g.visible && clip.readyState >= 1) {
      const playing = (frameBus.timelineDriven ? Boolean(frameBus.playbackSpeed) : transport.playing) && !focusPose;
      const elapsed = Math.max(0, st.time - (frameBus.timelineDriven ? 0 : videoStart));
      const target = Number.isFinite(clip.duration) && clip.duration > 0 ? elapsed % clip.duration : elapsed;
      const drift = Math.abs(clip.currentTime - target);
      if (!clip.seeking && drift > (playing ? 0.2 : 0.04)) clip.currentTime = target;
      if (playing) {
        clip.playbackRate = frameBus.playbackSpeed || transport.speed;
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
    g.rotation.set(view.rx + (rx - view.rx) * k, view.ry + (ry - view.ry) * k, tracked?.rz ?? 0, 'YXZ');
    const lift = view.focused ? 0.02 : 0;
    g.position.y += lift;
    // 放大讲解时轻微上下浮动，像悬在半空；幅度随聚焦权重渐入，避免普通卡阵也在飘
    g.position.y += Math.sin(state.clock.elapsedTime * 1.35) * 0.035 * k;
    const s = view.s + (ts - view.s) * k;
    g.scale.setScalar(s);

    // 卡牌自身的「上下浮动」：叠加在时间轴位姿之上，幅度/速率来自特效参数。
    // 相位推进见 fx/float.ts：改速率不跳相，时间轴跳转按绝对时间重建，保证同一帧同一姿态。
    const fl = float.current;
    fl.weight += ((floatPlayback.current.active ? 1 : 0) - fl.weight) * Math.min(1, dt * 6);
    if (fl.weight > 0.001) {
      fl.phase = floatPhaseAt(fl, st.time, numParam(floatParams, 'speed', 1));
      g.position.y += floatOffset(fl.phase, numParam(floatParams, 'amplitude', 0.12), fl.weight);
    }
    fl.time = st.time;

    // 悬停/选中时轻微抬起
    const hoverLift = hovered ? 0.12 : 0;
    const selectLift = selected ? 0.06 : 0;
    if (!frameBus.timelineDriven && (hoverLift || selectLift)) {
      g.position.y += (hoverLift + selectLift) * s;
    }

    // 讲解/放大展示时：轻微上下浮动 + 微幅缩放呼吸，让卡片“活”起来，不至于像贴墙一样静止
    const floatY = focusPose ? Math.sin(performance.now() / 750) * 0.035 : 0;
    const pulse = focusPose ? 1 + Math.sin(performance.now() / 900) * 0.006 : 1;
    g.position.y += floatY;
    g.scale.setScalar(s * pulse);

    const front = mats[4];
    const glow = view.glow + ((want?.glow ?? view.glow) - view.glow) * k;
    // 只在悬停/选中时给一点点自发光（提亮但不发灰）。
    // 以前讲解时 emissiveIntensity 会加到 0.35，等于在整张卡面上蒙一层浅金——
    // 那正是「放大后发灰、发白、边缘发糊」的根源；发光交给荧光边缘去做。
    const targetEmissive = (hovered ? 0.1 : 0) + (selected ? 0.05 : 0);
    if (front instanceof THREE.MeshStandardMaterial) {
      front.emissive.set('#8a6f3f');
      front.emissiveIntensity += (targetEmissive - front.emissiveIntensity) * (frameBus.timelineDriven ? 1 : Math.min(1, dt * 6));
    }
    const alpha = focusPose ? 1 : view.o;
    for (let i = 0; i < 4; i++) {
      const m = mats[i];
      m.transparent = alpha < 0.99;
      m.opacity = alpha;
    }
    front.transparent = alpha < 0.99;
    front.opacity = alpha;
    const bm = mats[5];
    bm.transparent = alpha < 0.99;
    bm.opacity = alpha;

    // 荧光边缘：讲解 / 选中时贴着卡牌轮廓亮起（不是铺满整张卡的方块背光）
    if (showGlow && glowRef.current) {
      const gm = glowRef.current.material as THREE.MeshBasicMaterial;
      // 讲解/双击 ⓘ 时最亮；时间轴里的砸卡(slam)只留一点点边缘闪光，不能再糊成一块
      const target = Math.max(want ? 0.92 : 0, Math.min(0.34, glow * 0.22), hovered ? 0.3 : 0, selected ? 0.2 : 0);
      gm.opacity += (target - gm.opacity) * Math.min(1, dt * 4.5);
      glowRef.current.visible = gm.opacity > 0.01;
      // 贴图中间留白 14% 给卡牌本体，所以平面要比卡牌略大，边缘才会落在卡外
      const breathe = 1 + Math.sin(performance.now() / 1100) * 0.008 + gm.opacity * 0.015;
      glowRef.current.scale.set(breathe, breathe, 1);

      // 边缘流光：讲解/放大展示时，让荧光边上的一道亮段沿卡牌周边流动；
      // 闲置时恢复成静态的底色辉光，避免一直重绘贴图浪费性能
      const wantFlow = Boolean(want) || hovered || selected;
      if (wantFlow && glowTex.current && baseGlow.current) {
        flowTime.current += dt;
        const now = performance.now();
        if (now - lastFlowMs.current > 30) { // 限制 ~30fps 重绘，只在需要时流动
          const phase = want ? ((flowTime.current * 0.35) % 1) : 0;
          const canvas = makeGlowCanvas(
            PALETTE_META[palette]?.glow ?? '#ffd37a',
            512,
            CARD_CORNER_RATIO,
            phase,
          );
          glowTex.current.image = canvas;
          glowTex.current.needsUpdate = true;
          lastFlowMs.current = now;
        }
      } else if (!wantFlow && glowTex.current && baseGlow.current && glowTex.current.image !== baseGlow.current) {
        glowTex.current.image = baseGlow.current;
        glowTex.current.needsUpdate = true;
      }
    }
  });

  const handleOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHover(instanceId ?? card.id);
    document.body.style.cursor = 'pointer';
  };
  const handleOut = () => {
    onHover(null);
    document.body.style.cursor = '';
  };

  return (
    <group ref={group}>
      <group
        onPointerOver={handleOver}
        onPointerOut={handleOut}
        onClick={(e) => {
          e.stopPropagation();
          // 单击：选中并跳到这一幕
          onSelect(instanceId ?? card.id);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          // 双击：进入讲解位（运镜到左半边 + 看简介）
          onInfo(instanceId ?? card.id);
        }}
      >
        <mesh ref={bodyMesh} geometry={geometry} material={mats} visible={!replacesBody}
          raycast={raycastBody} castShadow receiveShadow />
        {single && <TimedFx key={`${single.id}-${cardFxReplayKey ?? 0}`} binding={single} defaults={savedFxDefaults}
          paused={cardFxPaused} replacedBody={replacesBody ? bodyMesh : undefined}>
          {replacesBody ? (
            // 烧尽和噬尽沿用卡牌材质，沙化和退场同时提供几何和材质。
            <mesh material={exitFx || sandSweep ? undefined : mats} castShadow receiveShadow>
              {single.id === BURN_AWAY_ID && <BurningCard paused={cardFxPaused} opacity={cardFxOpacity} params={singleParams} />}
              {single.id === DEVOUR_ID && <DevouredCard paused={cardFxPaused} opacity={cardFxOpacity} params={singleParams} />}
              {sandSweep && <SandSweptCard unlit={unlit} front={frontTex} back={backTex}
                paused={cardFxPaused} opacity={cardFxOpacity} params={singleParams} />}
              {exitFx && <CardExit unlit={unlit} effect={exitFx} front={frontTex} back={backTex}
                name={renderCard.name} styleId={styleId} paused={cardFxPaused} opacity={cardFxOpacity} params={singleParams} />}
            </mesh>
          ) : single.id === ARC_LIGHT_ID ? (
            <ArcLightSlash paused={cardFxPaused} opacity={cardFxOpacity} params={singleParams} />
          ) : (
            <CardFxAura effect={single.id as ComponentProps<typeof CardFxAura>['effect']} paused={cardFxPaused} opacity={cardFxOpacity} params={singleParams} />
          )}
        </TimedFx>}
      </group>
      {loops.filter((binding) => binding.id !== FLOAT_ID).map((binding) => (
        <TimedFx key={binding.id} binding={binding} defaults={savedFxDefaults} paused={cardFxPaused}>
          <CardFxAura key={`${binding.id}-${cardFxReplayKey ?? 0}`} effect={binding.id as ComponentProps<typeof CardFxAura>['effect']} paused={cardFxPaused} opacity={cardFxOpacity} params={bindingParams(binding, savedFxDefaults)} />
        </TimedFx>
      ))}

      {/* 可选荧光边缘叠加层；舞台模拟器关闭此层，避免卡面上出现半透明附着区域 */}
      {showGlow && (
        <mesh ref={glowRef} position={[0, 0, THICK * 0.8]} renderOrder={1}>
          <planeGeometry args={[W * (1 + GLOW_BAND * 2), H * (1 + GLOW_BAND * 2)]} />
          <meshBasicMaterial
            map={glowTex.current}
            transparent
            opacity={0}
            depthWrite={false}
            fog={false}
            blending={THREE.NormalBlending}
            toneMapped={false}
          />
        </mesh>
      )}
    </group>
  );
}
