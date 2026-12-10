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
import type { PaletteId, TimeOfDay, InkArtConfig } from '../core/schema';
import { PALETTE_LIGHT, TIME_LIGHT, SCENE_AMBIENT, WEATHER_FOG } from './lighting';
import { drawInkArt } from '../cards/inkArt';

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
  const fillLight = useRef<THREE.DirectionalLight>(null);
  const fogRef = useRef(new THREE.FogExp2('#c8c4b4', 0.012));
  // 背板颜色 = 雾色稍微压暗（远处地平线与天自然接上，浅色卡面又不会被冲掉）
  const clearColor = useMemo(() => new THREE.Color('#cdc8b8'), []);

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
    // 背板颜色跟着雾走：天光是亮的，画面尽头不能再是纯黑
    gl.setClearColor(clearColor);
    return () => { scene.fog = null; };
  }, [scene, gl, clearColor]);

  /* ---- 相机：线性插值追赶目标位姿 ---- */
  const camTarget = useMemo(() => ({ px: 0, py: 12, pz: 14, tx: 0, ty: 0, tz: 0, fov: 34 }), []);
  const aspect = useStudio((s) => {
    const a = s.project?.deck.stage.aspect ?? '16:9';
    return ({ '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1 } as Record<string, number>)[a] ?? 16 / 9;
  });
  const focusPoseTarget = useMemo(() => focusPose(aspect), [aspect]);

  // 点 ⓘ：订阅 focusBus 的讲解请求（frameBus 是每帧写的，这里只要请求变化时同步一次状态）
  useEffect(() => focusBus.subscribe(() => setUserFocusId(focusBus.request?.card.id ?? null)), []);

  // 被 ⓘ 选中的卡：把它的目标位姿钉在讲解位（时间轴那边的讲解幕由轨道自己负责，两套互不打架）
  const focusTargetVars = useMemo(
    () => ({ x: FOCUS_CARD.x, y: FOCUS_CARD.y, z: FOCUS_CARD.z, rx: -0.12, ry: 0, s: FOCUS_CARD.s, glow: 1 }),
    [],
  );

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
    // 雾：自然光场景里雾要薄且亮，否则沙盘会被雾吃掉
    const fogColor = new THREE.Color(TERRAIN_COLORS[st.terrain]?.fog ?? '#c8c4b4');
    fogColor.lerp(new THREE.Color(p.fog), 0.5);
    const weatherFog = tl.fogDensity + (WEATHER_FOG[st.weather] ?? 0);
    fogRef.current.color.lerp(fogColor, Math.min(1, dt * 1.5));
    fogRef.current.density += (weatherFog - fogRef.current.density) * Math.min(1, dt * 1.2);
    // 背板颜色 = 雾色（略微压暗）：远处的地平线与天空自然接上。
    // 没有地形网格覆盖的地方（俯视角下画面上缘）就是这片“天”，
    // 压暗一点才能让浅色的卡面与荧光边显出来。
    clearColor.copy(fogRef.current.color).multiplyScalar(0.82);
    gl.setClearColor(clearColor);

    // 相机（自由视角时交给 OrbitControls）
    // 注意：用户从 ⓘ 进入讲解时，机位用 focusPose（卡在左半边），
    // 否则跟随时间轴自己的机位编排 —— 两者都是同一条缓动，手感一致。
    if (!freeCamera && !useStudio.getState().freeCamera) {
      // ⓘ 打开时听用户的（卡在左半边）；否则照时间轴自己的机位编排
      const c = focusBus.request ? focusPoseTarget : st.camera;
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
      {/* 环境光只负责“没有死黑”，主要亮度交给天光与主光 */}
      <ambientLight intensity={SCENE_AMBIENT} color="#efe6d6" />
      <hemisphereLight ref={hemi} args={[PALETTE_LIGHT.ink.sky, PALETTE_LIGHT.ink.ground, TIME_LIGHT.dusk.sky]} />
      <directionalLight
        ref={keyLight}
        position={[-8, 6, -3]}
        intensity={TIME_LIGHT.dusk.intensity}
        color={TIME_LIGHT.dusk.color}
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
      {/* 逆光轮廓：把卡牌与山脊从背景里“抠”出来 */}
      <directionalLight ref={rimLight} position={[9, 6.5, 8]} intensity={TIME_LIGHT.dusk.rim} color={PALETTE_LIGHT.ink.rim} />
      {/* 冷补光：正面的阴影面不至于糊成一片 */}
      <directionalLight ref={fillLight} position={[2, 4.5, 9]} intensity={TIME_LIGHT.dusk.fill} color={PALETTE_LIGHT.ink.fill} />

      {project.deck.stage.backdropInk && (
        <InkBackdrop config={project.deck.stage.backdropInk} aspect={aspect} />
      )}
      <group ref={terrainGroup} />
      <ContactShadows position={[0, 0.03, 0]} opacity={0.34} scale={26} blur={2.6} far={6} resolution={512} color="#20242a" />

      {project.deck.cards.map((card) => (
        <CardMesh
          key={card.id}
          card={card}
          palette={palette}
          hovered={hovered === card.id}
          selected={selectedCardId === card.id}
          onHover={setHovered}
          focusPose={userFocusId === card.id ? focusTargetVars : null}
          onInfo={(id) => {
            // 双击卡面：不跳时间轴，只用镜头把这张卡推到左半边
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
          {/* 亮部起的辉光：讲解中的卡牌与荧光边缘会因此有“发光”感 */}
          <Bloom intensity={0.72} luminanceThreshold={0.78} luminanceSmoothing={0.3} mipmapBlur />
          {/* 暗角收在四角，别再把中间的自然光压掉 */}
          <Vignette offset={0.55} darkness={0.5} />
          <Noise opacity={0.03} premultiply />
        </EffectComposer>
      )}
    </>
  );
}

/**
 * 舞台背景：把水墨画成 scene.background，位于地形与卡牌之下。
 * 画布按当前画幅比例重绘（16:9 / 9:16 / 4:5 / 1:1 都不会拉伸），
 * 动态时按时间轴时间做相位 —— 录制出来的每一帧与预览完全一致。
 */
function InkBackdrop({ config, aspect }: { config: InkArtConfig; aspect: number }) {
  const scene = useThree((s) => s.scene);
  const spec = JSON.stringify(config);
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = Math.round(1280 / aspect);
    const ctx = canvas.getContext('2d');
    if (ctx) drawInkArt(ctx, config, { w: canvas.width, h: canvas.height, phase: 0, frame: 'scene' });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, aspect]);
  const lastPhase = useRef(-1);

  useEffect(() => {
    scene.background = texture;
    return () => { scene.background = null; texture.dispose(); };
  }, [scene, texture]);

  useFrame(() => {
    if (!config.animated) return;
    const st = frameBus.state;
    if (!st || Math.abs(st.time - lastPhase.current) <= 0.066) return;
    lastPhase.current = st.time;
    const canvas = texture.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawInkArt(ctx, config, { w: canvas.width, h: canvas.height, phase: st.time, frame: 'scene' });
    texture.needsUpdate = true;
  });
  return null;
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
