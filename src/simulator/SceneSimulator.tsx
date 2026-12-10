/**
 * 舞台模拟器的 3D 渲染层
 *
 * 与 `src/three/Scene.tsx` 不同，本组件完全不依赖 `src/store`（项目/时间轴 zustand），
 * 所有状态均通过 props 传入。可被 `Simulator` 组件直接复用，也可被其他项目独立引入。
 *
 * 渲染内容：
 *   · 自然光灯光（来自 src/three/lighting 的 PALETTE_LIGHT / TIME_LIGHT）
 *   · 低多边形地形（src/three/terrain buildTerrain）
 *   · 卡牌网格（src/three/CardMesh，通过 frameBus 同步位姿）
 *   · 粒子特效（src/three/effects EffectLayer，通过 frameBus 同步）
 *   · 接触阴影
 *   · 可选舞台背景贴图（scene.background）
 *
 * 相机、灯光、雾、地形均随 props 实时插值。
 */

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { EffectComposer, Bloom, Vignette, Noise } from '@react-three/postprocessing';
import { CardMesh } from '../three/CardMesh';
import { buildTerrain, type BuiltTerrain } from '../three/terrain';
import { EffectLayer } from '../three/effects';
import { frameBus } from '../three/bus';
import {
  PALETTE_LIGHT, TIME_LIGHT, SCENE_AMBIENT, WEATHER_FOG,
} from '../three/lighting';
import type { SimulatorState } from './types';

type SceneSimulatorProps = {
  state: SimulatorState;
  /** 舞台背景纹理（可选，设置后作为 Three 场景背景） */
  backgroundTexture?: THREE.Texture | null;
  /** 卡牌被点击时的回调 */
  onCardClick?: (cardId: string) => void;
  /** 卡牌双击时的回调（进入聚焦/放大） */
  onCardDoubleClick?: (cardId: string) => void;
  /** 轨道相机交互结束后同步相机到状态，供临时存档恢复 */
  onCameraChange?: (camera: Pick<SimulatorState['camera'], 'px' | 'py' | 'pz' | 'tx' | 'ty' | 'tz'>) => void;
};

const _look = new THREE.Vector3();
const noop = () => {};

// frameBus 的类型定义里 state 是 FrameState | null，这里只做单向写入，
// 所以用一个本地时钟避免读取 null。
let simTime = 0;

export function SceneSimulator({ state, backgroundTexture, onCardClick = noop, onCardDoubleClick = noop, onCameraChange }: SceneSimulatorProps) {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);

  const keyLight = useRef<THREE.DirectionalLight>(null);
  const rimLight = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const fillLight = useRef<THREE.DirectionalLight>(null);
  const fogRef = useRef(new THREE.FogExp2('#c8c4b4', 0.01));
  const terrainGroup = useRef<THREE.Group>(null);
  const terrainRef = useRef<BuiltTerrain | null>(null);
  const camTarget = useRef({
    px: 0, py: 12, pz: 14, tx: 0, ty: 0, tz: 0, fov: 34,
  });

  // 舞台背景贴图
  useEffect(() => {
    scene.background = backgroundTexture ?? null;
  }, [backgroundTexture, scene]);

  // 轨道模式下，初次恢复存档/切换到轨道模式时将持久化相机位姿应用到真实相机
  useEffect(() => {
    if (!state.camera.orbit) return;
    camera.position.set(state.camera.px, state.camera.py, state.camera.pz);
    _look.set(state.camera.tx, state.camera.ty, state.camera.tz);
    camera.lookAt(_look);
    camera.fov = state.camera.fov;
    camera.updateProjectionMatrix();
  }, [camera, state.camera.orbit, state.camera.px, state.camera.py, state.camera.pz,
    state.camera.tx, state.camera.ty, state.camera.tz, state.camera.fov]);

  // 每帧把模拟器状态写入 frameBus，供 CardMesh / EffectLayer 读取
  useFrame((_, dt) => {
    const playing = state.playing;
    const speed = state.speed;

    // 灯光插值
    const p = PALETTE_LIGHT[state.env.palette] ?? PALETTE_LIGHT.ink;
    const tl = TIME_LIGHT[state.env.timeOfDay] ?? TIME_LIGHT.day;
    if (keyLight.current) {
      keyLight.current.color.lerp(new THREE.Color(tl.color), Math.min(1, dt * 2));
      keyLight.current.intensity += (tl.intensity - keyLight.current.intensity) * Math.min(1, dt * 2);
      keyLight.current.position.lerp(new THREE.Vector3(...tl.sun), Math.min(1, dt * 1.4));
    }
    if (rimLight.current) {
      rimLight.current.color.lerp(new THREE.Color(p.rim), Math.min(1, dt * 1.5));
      rimLight.current.intensity += (tl.rim - rimLight.current.intensity) * Math.min(1, dt * 1.5);
    }
    if (fillLight.current) {
      fillLight.current.color.lerp(new THREE.Color(p.fill), Math.min(1, dt * 1.5));
      fillLight.current.intensity += (tl.fill - fillLight.current.intensity) * Math.min(1, dt * 1.5);
    }
    if (hemi.current) {
      hemi.current.intensity += (tl.sky - hemi.current.intensity) * Math.min(1, dt * 2);
      hemi.current.color.lerp(new THREE.Color(p.sky), Math.min(1, dt * 1.5));
      hemi.current.groundColor.lerp(new THREE.Color(p.ground), Math.min(1, dt * 1.5));
    }
    // 雾
    const fogColor = new THREE.Color((TERRAIN_FOG_COLORS as Record<string, string>)[state.env.terrain] ?? '#c8c4b4');
    fogColor.lerp(new THREE.Color(p.fog), 0.5);
    const weatherFog = tl.fogDensity + (WEATHER_FOG[state.env.weather] ?? 0);
    fogRef.current.color.lerp(fogColor, Math.min(1, dt * 1.5));
    fogRef.current.density += (weatherFog - fogRef.current.density) * Math.min(1, dt * 1.2);

    // 背板颜色 = 雾色稍暗（当没有背景贴图时生效）
    if (!backgroundTexture) {
      const clearColor = fogRef.current.color.clone().multiplyScalar(0.82);
      gl.setClearColor(clearColor);
    }
    scene.fog = fogRef.current;

    // 相机：线性插值追赶目标
    const want = state.camera;
    const k = Math.min(1, dt * 3.6);
    camTarget.current.px += (want.px - camTarget.current.px) * k;
    camTarget.current.py += (want.py - camTarget.current.py) * k;
    camTarget.current.pz += (want.pz - camTarget.current.pz) * k;
    camTarget.current.tx += (want.tx - camTarget.current.tx) * k;
    camTarget.current.ty += (want.ty - camTarget.current.ty) * k;
    camTarget.current.tz += (want.tz - camTarget.current.tz) * k;
    camTarget.current.fov += (want.fov - camTarget.current.fov) * k;

    if (!state.camera.orbit) {
      // 非轨道模式：由 state.camera 驱动相机位置（运镜）
      camera.position.set(camTarget.current.px, camTarget.current.py, camTarget.current.pz);
      _look.set(camTarget.current.tx, camTarget.current.ty, camTarget.current.tz);
      camera.lookAt(_look);
    }
    // 轨道模式下由 OrbitControls 掌控相机（鼠标拖拽旋转、滚轮缩放、右键平移），此处不覆盖 position/lookAt

    if (Math.abs(camera.fov - camTarget.current.fov) > 0.01) {
      camera.fov = camTarget.current.fov;
      camera.updateProjectionMatrix();
    }

    // 独立时钟（不依赖 frameBus.state 的 nullability）
    simTime = playing ? simTime + dt * speed : simTime;

    // 同步到 frameBus，供 CardMesh / EffectLayer 读取
    frameBus.state = {
      time: simTime,
      duration: 9999,
      beatIndex: 0,
      beatProgress: 0,
      layout: 'arc',
      weather: state.env.weather,
      terrain: state.env.terrain,
      timeOfDay: state.env.timeOfDay,
      palette: state.env.palette,
      camera: {
        px: camTarget.current.px, py: camTarget.current.py, pz: camTarget.current.pz,
        tx: camTarget.current.tx, ty: camTarget.current.ty, tz: camTarget.current.tz,
        fov: camTarget.current.fov,
      },
      cards: state.cards.map((c) => ({
        cardId: c.id,
        card: c.card,
        x: c.x, y: c.y, z: c.z,
        rx: c.rx, ry: c.ry, s: c.s, o: c.o, glow: c.selected ? 0.5 : 0,
        focused: c.selected,
      })),
      focus: { cardId: state.selectedCardId ?? null, progress: state.selectedCardId ? 1 : 0, panel: 0 },
      caption: null,
      title: null,
      effects: state.effects.filter((e) => e.visible).map((e) => ({
        key: e.id,
        effect: e.effect,
        intensity: e.strength,
        strength: e.strength,
        target: e.target ?? undefined,
        color: e.color,
      })),
      fade: 0,
      aspect: 16 / 9,
      chapter: undefined,
    } as any;
    frameBus.time = simTime;

    terrainRef.current?.update(simTime);
  });

  // 地形：按地形类型重建
  useEffect(() => {
    if (!terrainGroup.current) return;
    terrainRef.current?.dispose();
    terrainGroup.current.clear();
    const built = buildTerrain(state.env.terrain, 11);
    terrainRef.current = built;
    terrainGroup.current.add(built.group);
    return () => built.dispose();
  }, [state.env.terrain]);

  if (!state) return null;

  const p = PALETTE_LIGHT[state.env.palette] ?? PALETTE_LIGHT.ink;
  const tl = TIME_LIGHT[state.env.timeOfDay] ?? TIME_LIGHT.day;

  return (
    <>
      {/* 环境光：只负责没有死黑 */ }
      <ambientLight intensity={SCENE_AMBIENT} color="#efe6d6" />
      <hemisphereLight
        ref={hemi}
        args={[p.sky, p.ground, tl.sky]}
        intensity={tl.sky}
      />
      {/* 主光（太阳） */ }
      <directionalLight
        ref={keyLight}
        position={tl.sun}
        intensity={tl.intensity}
        color={tl.color}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-near={0.5}
        shadow-camera-far={50}
        shadow-bias={-0.0008}
      />
      {/* 逆光轮廓 */ }
      <directionalLight
        ref={rimLight}
        position={[9, 6.5, 8]}
        intensity={tl.rim}
        color={p.rim}
      />
      {/* 冷补光 */ }
      <directionalLight
        ref={fillLight}
        position={[2, 4.5, 9]}
        intensity={tl.fill}
        color={p.fill}
      />

      <group ref={terrainGroup} />

      <ContactShadows
        position={[0, 0.03, 0]}
        opacity={0.34}
        scale={26}
        blur={2.6}
        far={6}
        resolution={512}
        color="#20242a"
      />

      {/* 卡牌阵列 */ }
      {state.cards.map((card) => (
        <CardMesh
          key={card.id}
          card={card.card}
          instanceId={card.id}
          showGlow={false}
          cardFx={card.cardFx}
          cardFxPaused={!state.playing}
          palette={state.env.palette}
          hovered={state.selectedCardId === card.id}
          selected={state.selectedCardId === card.id}
          onHover={() => { /* 模拟器由外部控制选中 */ }}
          onSelect={(id) => onCardClick(id)}
          onInfo={(id) => onCardDoubleClick(id)}
          focusPose={null}
        />
      ))}

      {/* 粒子特效（天气/环境/战场） */ }
      <EffectLayer instances={state.effects.filter((e) => e.visible).map((e) => ({
        key: e.id,
        effect: e.effect,
        intensity: e.strength,
        strength: e.strength,
        target: e.target,
        color: e.color,
      }))} />

      {/* 可选轨道控制器：相机交互结束后保存位置与注视点 */}
      {state.camera.orbit && (
        <OrbitControls
          target={[state.camera.tx, state.camera.ty, state.camera.tz]}
          enableDamping
          dampingFactor={0.08}
          maxPolarAngle={Math.PI / 2.05}
          minDistance={2}
          maxDistance={40}
          onEnd={(event) => {
            if (!event) return;
            const controls = event.target as unknown as { object: THREE.Camera; target: THREE.Vector3 };
            onCameraChange?.({
              px: controls.object.position.x,
              py: controls.object.position.y,
              pz: controls.object.position.z,
              tx: controls.target.x,
              ty: controls.target.y,
              tz: controls.target.z,
            });
          }}
        />
      )}

      {/* 后处理：轻度 bloom + 暗角 + 噪点 */ }
      <EffectComposer enableNormalPass={false} multisampling={0}>
        <Bloom intensity={0.6} luminanceThreshold={0.8} luminanceSmoothing={0.3} mipmapBlur />
        <Vignette offset={0.5} darkness={0.45} />
        <Noise opacity={0.025} premultiply />
      </EffectComposer>
    </>
  );
}

/* 地形雾色映射（与 terrain.ts 的 TERRAIN_COLORS 一一对应，仅取 fog 字段） */
const TERRAIN_FOG_COLORS: Record<string, string> = {
  plain: '#c3c6b2',
  ridge: '#bcc5c1',
  river: '#bfcbc0',
  sea: '#aec1c8',
  desert: '#d7c096',
  city: '#c1bdaf',
};
