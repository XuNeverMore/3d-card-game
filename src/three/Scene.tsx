import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import { EffectComposer, Bloom, Vignette, Noise } from '@react-three/postprocessing';
import { useStudio } from '../store';
import { buildTerrain, TERRAIN_COLORS, type BuiltTerrain } from './terrain';
import { CardMesh } from './CardMesh';
import { EffectLayer } from './effects';
import { frameBus, focusBus } from './bus';
import { focusPose, FOCUS_CARD } from './cameraScript';
import type { PaletteId, TimeOfDay } from '../core/schema';

const PALETTE_LIGHT: Record<PaletteId, { key: string; fill: string; rim: string; ambient: string; fog: string }> = {
  ink: { key: '#d8cdb8', fill: '#5b6a7a', rim: '#8fa6bd', ambient: '#4a4a4a', fog: '#3a3a3a' },
  ember: { key: '#f0b27a', fill: '#6b3a2a', rim: '#ff8a4a', ambient: '#3a2a24', fog: '#4a2a20' },
  jade: { key: '#cfe6dc', fill: '#31564a', rim: '#7fe0bd', ambient: '#26342f', fog: '#2a3833' },
  gold: { key: '#ffe0a8', fill: '#5a4a2a', rim: '#ffd07a', ambient: '#3a3226', fog: '#3d3323' },
  slate: { key: '#cdd8e6', fill: '#2f3d4e', rim: '#6fa8ff', ambient: '#282c33', fog: '#2b3038' },
  violet: { key: '#dcccf0', fill: '#3a2f4e', rim: '#a679ff', ambient: '#2c2636', fog: '#2e2738' },
};

const TIME_LIGHT: Record<TimeOfDay, { intensity: number; color: string; ambient: number; sun: [number, number, number]; fogDensity: number }> = {
  dawn: { intensity: 1.35, color: '#f4c99a', ambient: 0.46, sun: [-7, 5.5, 5], fogDensity: 0.030 },
  day: { intensity: 2.1, color: '#fff4e0', ambient: 0.72, sun: [-5, 9, 4], fogDensity: 0.018 },
  dusk: { intensity: 1.5, color: '#ffb173', ambient: 0.42, sun: [-8, 3.4, -3], fogDensity: 0.030 },
  night: { intensity: 0.55, color: '#8fa6d0', ambient: 0.20, sun: [5, 6, -6], fogDensity: 0.042 },
};

/** 主场景内容（不含 Canvas 外壳） */
export function SceneContents() {
  const project = useStudio((s) => s.project);
  const ui = useStudio((s) => s.ui);
  const freeCamera = useStudio((s) => s.freeCamera);
  const selectedCardId = useStudio((s) => s.selectedCardId);
  const selectCard = useStudio((s) => s.selectCard);
  const [hovered, setHovered] = useState<string | null>(null);
  // 用户点 ⓘ 触发的讲解卡（与时间轴里的讲解幕互相独立）
  const [userFocusId, setUserFocusId] = useState<string | null>(null);
  const [terrainKind, setTerrainKind] = useState<string>('plain');
  const [palette, setPalette] = useState<PaletteId>('ink');
  const [tod, setTod] = useState<TimeOfDay>('dusk');
  const [weather, setWeather] = useState<string>('clear');
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);

  const terrainRef = useRef<BuiltTerrain | null>(null);
  const terrainGroup = useRef<THREE.Group>(null);
  const keyLight = useRef<THREE.DirectionalLight>(null);
  const rimLight = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const fogRef = useRef(new THREE.FogExp2('#3a3a3a', 0.03));

  /* ---- 地形：按需重建 ---- */
  useEffect(() => {
    if (!terrainGroup.current) return;
    terrainRef.current?.dispose();
    terrainGroup.current.clear();
    const built = buildTerrain(terrainKind as never, 11);
    terrainRef.current = built;
    terrainGroup.current.add(built.group);
    return () => {
      built.dispose();
    };
  }, [terrainKind]);

  useEffect(() => {
    scene.fog = fogRef.current;
    gl.setClearColor('#070606');
    return () => { scene.fog = null; };
  }, [scene, gl]);

  /* ---- 相机：线性插值追赶目标位姿 ---- */
  const camTarget = useMemo(() => ({ px: 0, py: 12, pz: 14, tx: 0, ty: 0, tz: 0, fov: 34 }), []);
  const aspect = useStudio((s) => {
    const a = s.project?.deck.stage.aspect ?? '16:9';
    return ({ '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1 } as Record<string, number>)[a] ?? 16 / 9;
  });
  const focusPoseTarget = useMemo(() => focusPose(aspect), [aspect]);

  // 点 ⓘ：订阅 focusBus 的讲解请求（frameBus 是每帧写的，这里只要请求变化时同步一次状态）
  useEffect(() => focusBus.subscribe(() => setUserFocusId(focusBus.request?.card.id ?? null)), []);

  // 时间轴当前讲解的卡（放映/播放时用；浏览器里只作为 DOM 面板的状态源）
  const [timelineFocusId, setTimelineFocusId] = useState<string | null>(null);
  useEffect(() => {
    let raf = 0;
    let last = '';
    const tick = () => {
      const id = frameBus.state?.focus.cardId ?? '';
      if (id !== last) {
        last = id;
        setTimelineFocusId(id || null);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // 讲解中的卡牌的展示位姿（时间轴讲解幕与 ⓘ 手动讲解共用）
  const [focusPoseVars, setFocusPoseVars] = useState<{
    x: number; y: number; z: number; rx: number; ry: number; s: number; glow: number;
  }>({ x: FOCUS_CARD.x, y: FOCUS_CARD.y, z: FOCUS_CARD.z, rx: -0.1, ry: 0, s: FOCUS_CARD.s, glow: 1 });
  useEffect(() => focusBus.subscribe(() => {
    if (focusBus.active) setFocusPoseVars(focusBus.active.vars);
  }), []);

  // 换项目时清掉上一份讲解状态
  useEffect(() => {
    focusBus.clear();
    setUserFocusId(null);
  }, [project?.id]);
  const look = useMemo(() => new THREE.Vector3(), []);
  const orbitRef = useRef<{ enabled: boolean } | null>(null);

  useFrame((_, dt) => {
    // ⓘ 面板的入场/退场进度：由 3D 侧统一驱动（DOM 只读，不自己计时间）
    const wantProgress = focusBus.request ? 1 : 0;
    focusBus.progress += (wantProgress - focusBus.progress) * Math.min(1, dt * 6);
    if (focusBus.progress < 0.004) focusBus.progress = 0;
    if (focusBus.progress > 0.996) focusBus.progress = 1;

    const st = frameBus.state;
    if (!st) return;
    if (st.terrain !== terrainKind) setTerrainKind(st.terrain);
    if (st.palette !== palette) setPalette(st.palette);
    if (st.timeOfDay !== tod) setTod(st.timeOfDay);
    if (st.weather !== weather) setWeather(st.weather);

    // 光照
    const p = PALETTE_LIGHT[palette] ?? PALETTE_LIGHT.ink;
    const tl = TIME_LIGHT[tod] ?? TIME_LIGHT.dusk;
    if (keyLight.current) {
      keyLight.current.color.lerp(new THREE.Color(tl.color), Math.min(1, dt * 2));
      keyLight.current.intensity += (tl.intensity - keyLight.current.intensity) * Math.min(1, dt * 2);
      keyLight.current.position.lerp(new THREE.Vector3(...tl.sun), Math.min(1, dt * 1.4));
    }
    if (rimLight.current) {
      rimLight.current.color.lerp(new THREE.Color(p.rim), Math.min(1, dt * 1.5));
      rimLight.current.intensity += ((tod === 'night' ? 0.9 : 0.65) - rimLight.current.intensity) * Math.min(1, dt * 1.5);
    }
    if (hemi.current) {
      hemi.current.intensity += (tl.ambient - hemi.current.intensity) * Math.min(1, dt * 2);
      hemi.current.color.lerp(new THREE.Color(p.fill), Math.min(1, dt * 1.5));
    }
    // 雾
    const fogColor = new THREE.Color(TERRAIN_COLORS[st.terrain]?.fog ?? '#555');
    fogColor.lerp(new THREE.Color(p.fog), 0.55);
    const weatherFog = st.weather === 'fog' ? 0.085 : st.weather === 'storm' ? 0.055 : st.weather === 'rain' ? 0.04 : st.weather === 'sand' ? 0.07 : st.weather === 'snow' ? 0.05 : tl.fogDensity * 0.55;
    fogRef.current.color.lerp(fogColor, Math.min(1, dt * 1.5));
    fogRef.current.density += (weatherFog - fogRef.current.density) * Math.min(1, dt * 1.2);

    // 相机（自由视角时交给 OrbitControls）
    // 注意：用户从 ⓘ 进入讲解时，机位用 focusPose（卡在左半边），
    // 否则跟随时间轴自己的机位编排 —— 两者都是同一条缓动，手感一致。
    if (!freeCamera && !useStudio.getState().freeCamera) {
      const id: string | null = st.focus.cardId ?? focusBus.request?.card.id ?? null;
      const c = id ? focusPoseTarget : st.camera;
      // 放映/播放时时间轴的讲解幕也算「讲解中」，DOM 面板据此展开右侧简介
      const focusKey = id ? `${id}` : '';
      if (focusBus._activeKey !== focusKey) {
        focusBus._activeKey = focusKey;
        const vars = id ? st.cards.find((c) => c.cardId === id) : null;
        const look = id
          ? { rx: -0.1, ry: 0, s: FOCUS_CARD.s * (vars?.s && vars.s < 1 ? Math.max(vars.s, 1) : 1) }
          : { rx: -0.1, ry: 0, s: FOCUS_CARD.s };
        focusBus.active = id
          ? {
              cardId: id,
              enteredAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
              vars: { x: FOCUS_CARD.x, y: FOCUS_CARD.y, z: FOCUS_CARD.z, ...look, glow: 1 },
            }
          : null;
        focusBus._notify();
      }
      const k = Math.min(1, dt * 3.6);
      camTarget.px += (c.px - camTarget.px) * k;
      camTarget.py += (c.py - camTarget.py) * k;
      camTarget.pz += (c.pz - camTarget.pz) * k;
      camTarget.tx += (c.tx - camTarget.tx) * k;
      camTarget.ty += (c.ty - camTarget.ty) * k;
      camTarget.tz += (c.tz - camTarget.tz) * k;
      camTarget.fov += (c.fov - camTarget.fov) * k;
      camera.position.set(camTarget.px, camTarget.py, camTarget.pz);
      look.set(camTarget.tx, camTarget.ty, camTarget.tz);
      camera.lookAt(look);
      if (Math.abs(camera.fov - camTarget.fov) > 0.01) {
        camera.fov = camTarget.fov;
        camera.updateProjectionMatrix();
      }
    }

    terrainRef.current?.update(st.time);
  });

  useEffect(() => {
    if (freeCamera) {
      camTarget.px = camera.position.x;
      camTarget.py = camera.position.y;
      camTarget.pz = camera.position.z;
    }
  }, [freeCamera, camera, camTarget]);

  if (!project) return null;

  return (
    <>
      <ambientLight intensity={0.28} color="#8f8a7c" />
      <hemisphereLight ref={hemi} args={['#6b7a8a', '#221c14', 0.5]} />
      <directionalLight
        ref={keyLight}
        position={[-8, 6, -3]}
        intensity={1.5}
        color="#ffb173"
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
      <directionalLight ref={rimLight} position={[9, 5, 8]} intensity={0.65} color="#8fa6bd" />

      <group ref={terrainGroup} />
      <ContactShadows position={[0, 0.03, 0]} opacity={0.45} scale={26} blur={2.6} far={6} resolution={512} color="#000000" />

      {project.deck.cards.map((card) => (
        <CardMesh
          key={card.id}
          card={card}
          palette={palette}
          hovered={hovered === card.id}
          selected={selectedCardId === card.id}
          onHover={setHovered}
          focusPose={userFocusId === card.id || timelineFocusId === card.id ? focusPoseVars : null}
          onInfo={(id) => {
            // ⓘ：不跳时间轴，只用镜头把这张卡推到左半边
            const target = project?.deck.cards.find((c) => c.id === id);
            selectCard(id);
            useStudio.getState().setPlaying(false);
            if (target) focusBus.requestFocus(target);
          }}
          onSelect={(id) => {
            // 点卡面其它地方：收起简介，回到时间轴驱动的镜头，并跳到这张卡的那一幕
            focusBus.clear();
            selectCard(id);
            useStudio.getState().jumpToCard(id);
          }}
        />
      ))}

      <EffectsFromTimeline />

      {freeCamera && (
        <OrbitControls
          ref={(c) => { if (c) orbitRef.current = c as never; }}
          target={[0, 0.4, 0]}
          enableDamping
          dampingFactor={0.08}
          maxPolarAngle={Math.PI / 2.05}
          minDistance={2}
          maxDistance={34}
        />
      )}

      {ui.grain && (
        <EffectComposer enableNormalPass={false} multisampling={0}>
          <Bloom intensity={0.85} luminanceThreshold={0.62} luminanceSmoothing={0.28} mipmapBlur />
          <Vignette offset={0.28} darkness={0.78} />
          <Noise opacity={0.045} premultiply />
        </EffectComposer>
      )}
    </>
  );
}

/** 从时间轴推导当前生效的特效实例 */
function EffectsFromTimeline() {
  const [instances, setInstances] = useState<import('./effects').EffectInstance[]>([]);
  const lastKey = useRef('');
  useFrame(() => {
    const st = frameBus.state;
    if (!st) return;
    const mapped = st.effects.map((e) => ({
      key: e.key, effect: e.effect, intensity: e.intensity, strength: e.strength, target: e.target, color: e.color,
    }));
    const key = mapped.map((m) => `${m.key}:${m.strength.toFixed(2)}`).join('|');
    if (key !== lastKey.current) {
      lastKey.current = key;
      setInstances(mapped);
    }
  });
  return <EffectLayer instances={instances} />;
}
