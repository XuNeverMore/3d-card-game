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

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows, OrthographicCamera } from '@react-three/drei';
import * as THREE from 'three';
import { EffectComposer, Bloom, Vignette, Noise } from '@react-three/postprocessing';
import { BlendFunction, Effect } from 'postprocessing';
import { CardMesh } from '../three/CardMesh';
import { buildTerrain, type BuiltTerrain } from '../three/terrain';
import { EffectLayer } from '../three/effects';
import { CardEffectTime, FrameBusContext, type FrameBus } from '../three/bus';
import {
  PALETTE_LIGHT, TIME_LIGHT, SCENE_AMBIENT, WEATHER_FOG,
} from '../three/lighting';
import { FPS } from './animation';
import { aspectRatio } from './aspect';
import { CAMERA_FILL_DEFAULTS, type SimGroundLayer, type SimImageLayer, type SimText, type SimulatorState } from './types';
import { effectVisibleAt } from './effectClips';
import { cardEffectAge } from './effectTiming';
import { PalaceCourt } from './PalaceCourt';
import { PALACE_STAGE } from './palacePresets';

type SceneSimulatorProps = {
  state: SimulatorState;
  replayKey?: number;
  frame?: number;
  excluded?: string[];
  onRendered?: (canvas: HTMLCanvasElement) => void;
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

export function SceneSimulator({ state, replayKey, frame, excluded, onRendered, backgroundTexture, onCardClick = noop, onCardDoubleClick = noop, onCameraChange }: SceneSimulatorProps) {
  const frameBus = useRef<FrameBus>({ state: null, time: 0 }).current;
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);

  const keyLight = useRef<THREE.DirectionalLight>(null);
  const rimLight = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const fillLight = useRef<THREE.DirectionalLight>(null);
  const fogRef = useRef(new THREE.FogExp2('#c8c4b4', 0.01));
  const terrainGroup = useRef<THREE.Group>(null);
  const terrainRef = useRef<BuiltTerrain | null>(null);
  const camTarget = useRef({ ...state.camera });

  const timelineDriven = frame !== undefined;
  const flat = state.env.renderMode === '2d';
  const orbit = !flat && state.camera.orbit && !(timelineDriven && (state.playing || onRendered));
  const showBackground = !excluded?.includes('env');
  const activeEffects = state.effects.filter(effect =>
    effectVisibleAt(effect, frame) && !excluded?.includes('effect:' + effect.id));
  const visibleGrounds = (state.grounds ?? []).filter(ground =>
    !excluded?.includes('ground:' + ground.id) && ground.opacity > 0);
  // 有地面贴图时默认不再渲染程序地形，避免山体从地图里戳出来
  const terrainHiddenByGround = visibleGrounds.some(ground => ground.hideTerrain !== false);
  const showTerrain = showBackground && !state.env.stageTexture && !backgroundTexture && !terrainHiddenByGround;
  const positions = useMemo(() => new Map(state.cards.map(c => [c.id, [c.x,c.y,c.z] as [number,number,number]])), [state.cards]);
  // 舞台背景贴图
  useEffect(() => {
    scene.background = showBackground && !timelineDriven ? backgroundTexture ?? null : null;
  }, [backgroundTexture, scene, showBackground, timelineDriven]);

  // 轨道模式下，初次恢复存档/切换到轨道模式时将持久化相机位姿应用到真实相机
  useLayoutEffect(() => {
    if (!orbit || !(camera instanceof THREE.PerspectiveCamera)) return;
    camera.position.set(state.camera.px, state.camera.py, state.camera.pz);
    _look.set(state.camera.tx, state.camera.ty, state.camera.tz);
    camera.lookAt(_look);
    camera.fov = state.camera.fov;
    camera.updateProjectionMatrix();
  }, [camera, orbit, state.camera.px, state.camera.py, state.camera.pz,
    state.camera.tx, state.camera.ty, state.camera.tz, state.camera.fov]);

  // 每帧把模拟器状态写入 frameBus，供 CardMesh / EffectLayer 读取
  useFrame(({size}, dt) => {
    const playing = state.playing;
    // Keyframed lights and camera must settle on the requested frame even after a seek.
    const blend = (rate: number) => timelineDriven ? 1 : Math.min(1, dt * rate);
    const speed = state.speed;

    // 灯光插值
    const p = PALETTE_LIGHT[state.env.palette] ?? PALETTE_LIGHT.ink;
    const tl = TIME_LIGHT[state.env.timeOfDay] ?? TIME_LIGHT.day;
    if (keyLight.current) {
      keyLight.current.color.lerp(new THREE.Color(tl.color), blend(2));
      keyLight.current.intensity += (tl.intensity - keyLight.current.intensity) * blend(2);
      keyLight.current.position.lerp(new THREE.Vector3(...tl.sun), blend(1.4));
    }
    if (rimLight.current) {
      rimLight.current.color.lerp(new THREE.Color(p.rim), blend(1.5));
      rimLight.current.intensity += (tl.rim - rimLight.current.intensity) * blend(1.5);
    }
    if (fillLight.current) {
      fillLight.current.color.lerp(new THREE.Color(p.fill), blend(1.5));
      fillLight.current.intensity += (tl.fill - fillLight.current.intensity) * blend(1.5);
    }
    if (hemi.current) {
      hemi.current.intensity += (tl.sky - hemi.current.intensity) * blend(2);
      hemi.current.color.lerp(new THREE.Color(p.sky), blend(1.5));
      hemi.current.groundColor.lerp(new THREE.Color(p.ground), blend(1.5));
    }
    // 雾
    const fogColor = new THREE.Color(showTerrain ? TERRAIN_FOG_COLORS[state.env.terrain] : p.fog);
    fogColor.lerp(new THREE.Color(p.fog), 0.5);
    const weatherFog = tl.fogDensity + (WEATHER_FOG[state.env.weather] ?? 0);
    fogRef.current.color.lerp(fogColor, blend(1.5));
    fogRef.current.density += (weatherFog - fogRef.current.density) * blend(1.2);

    // 背板颜色 = 雾色稍暗（当没有背景贴图时生效）
    if (!backgroundTexture || timelineDriven || !showBackground) {
      const clearColor = fogRef.current.color.clone().multiplyScalar(0.82);
      gl.setClearColor(showBackground ? clearColor : 0x000000);
    }
    scene.fog = flat ? null : fogRef.current;

    // 相机：线性插值追赶目标
    const want = state.camera;
    const k = blend(3.6);
    camTarget.current.px += (want.px - camTarget.current.px) * k;
    camTarget.current.py += (want.py - camTarget.current.py) * k;
    camTarget.current.pz += (want.pz - camTarget.current.pz) * k;
    camTarget.current.tx += (want.tx - camTarget.current.tx) * k;
    camTarget.current.ty += (want.ty - camTarget.current.ty) * k;
    camTarget.current.tz += (want.tz - camTarget.current.tz) * k;
    camTarget.current.fov += (want.fov - camTarget.current.fov) * k;

    if (flat && camera instanceof THREE.OrthographicCamera) {
      const {px,py,pz,tx,ty,tz,fov} = camTarget.current;
      const distance = Math.max(0.1, Math.hypot(px-tx, py-ty, pz-tz));
      const halfHeight = distance * Math.tan(THREE.MathUtils.degToRad(fov)/2);
      camera.position.set(tx, ty, tz + 1000);
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.right = halfHeight * size.width / Math.max(1,size.height);
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
    } else if (!orbit) {
      // 非轨道模式：由 state.camera 驱动相机位置（运镜）
      camera.position.set(camTarget.current.px, camTarget.current.py, camTarget.current.pz);
      _look.set(camTarget.current.tx, camTarget.current.ty, camTarget.current.tz);
      camera.lookAt(_look);
    }
    // 轨道模式下由 OrbitControls 掌控相机（鼠标拖拽旋转、滚轮缩放、右键平移），此处不覆盖 position/lookAt

    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - camTarget.current.fov) > 0.01) {
      camera.fov = camTarget.current.fov;
      camera.updateProjectionMatrix();
    }

    // 独立时钟（不依赖 frameBus.state 的 nullability）
    const simTime = frame === undefined ? frameBus.time + (playing ? dt * speed : 0) : frame / FPS;
    frameBus.timelineDriven = timelineDriven;
    frameBus.playbackSpeed = playing ? speed : 0;
    frameBus.delta = simTime - frameBus.time;

    // 同步到 frameBus，供 CardMesh / EffectLayer 读取
    frameBus.state = {
      time: simTime,
      duration: timelineDriven ? (state.animation?.duration ?? 300) / FPS : 9999,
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
        rx: c.rx, ry: c.ry, rz: c.rz, s: c.s, o: c.o, glow: c.selected ? 0.5 : 0,
        focused: !timelineDriven && c.selected,
      })),
      focus: { cardId: state.selectedCardId ?? null, progress: state.selectedCardId ? 1 : 0, panel: 0 },
      caption: null,
      title: null,
      effects: activeEffects.map((e) => ({
        key: e.id,
        effect: e.effect,
          start: (e.clip?.startFrame ?? 0) / FPS, end: e.clip ? e.clip.endFrame / FPS : 9999,
        intensity: e.strength,
        strength: e.strength,
        target: e.target ?? undefined,
        color: e.color,
      })),
      fade: 0,
      aspect: aspectRatio(state.animation?.aspect),
      chapter: undefined,
    };
    frameBus.time = simTime;

    terrainRef.current?.update(simTime);
  }, -2);

  // 地形：按地形类型重建
  useEffect(() => {
    const group = terrainGroup.current;
    if (!showTerrain || !group) return;
    const built = buildTerrain(state.env.terrain, 11);
    terrainRef.current = built;
    group.add(built.group);
    return () => {
      group.remove(built.group);
      terrainRef.current = null;
      built.dispose();
    };
  }, [showTerrain, state.env.terrain]);

  if (!state) return null;

  const p = PALETTE_LIGHT[state.env.palette] ?? PALETTE_LIGHT.ink;
  const tl = TIME_LIGHT[state.env.timeOfDay] ?? TIME_LIGHT.day;

  return (
    <FrameBusContext.Provider value={frameBus}>
      {flat && <OrthographicCamera manual makeDefault near={0.01} far={100000}/>}
      {onRendered && <CaptureFrame onRendered={onRendered} />}
      {timelineDriven && showBackground && backgroundTexture &&
        <Backdrop texture={backgroundTexture} mix={state.env.stageTextureMix}/>}

      {/* 环境光：只负责没有死黑 */ }
      {flat ? <ambientLight intensity={Math.PI} color="white"/> : <>
      <ambientLight intensity={SCENE_AMBIENT} color="#efe6d6" />
      {state.env.cameraFillEnabled && <CameraFill intensity={state.env.cameraFillIntensity ?? CAMERA_FILL_DEFAULTS.cameraFillIntensity}
        color={state.env.cameraFillColor ?? CAMERA_FILL_DEFAULTS.cameraFillColor}/>}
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
      </>}

      <group ref={terrainGroup} visible={showTerrain} />
      {showBackground && state.env.stageTexture === PALACE_STAGE && <PalaceCourt />}
      {/* 地面贴图层：平铺在地面上的整幅图（地图等），跟随相机运镜 */}
      {showBackground && !flat && visibleGrounds.map(ground =>
        <GroundLayer key={ground.id} ground={ground}/>)}
      {/* 场景内文字：贴在地面平面上的贴图文字（space: 'world'），随透视移动、可被卡牌遮挡 */}
      {!flat && state.texts
        .filter(text => text.space === 'world' && !excluded?.includes('text:' + text.id) && effectVisibleAt(text, frame))
        .map(text => <WorldLabel key={text.id} text={text}/>)}
      {state.layers?.filter(layer => !excluded?.includes('layer:' + layer.id))
        .map(layer => <ImageLayer key={layer.id} layer={layer}/>)}

      {showTerrain && !flat && <ContactShadows
        position={[0, 0.03, 0]}
        opacity={0.34}
        scale={26}
        blur={2.6}
        far={6}
        resolution={512}
        color="#20242a"
      />}

      {/* 卡牌阵列 */ }
      {state.cards.filter(c => !excluded?.includes('card:'+c.id)).map((card) => (
        <CardEffectTime.Provider key={card.id} value={frame === undefined ? undefined : cardEffectAge(state.animation, card.id, frame)}>
        <CardMesh
          key={card.id}
          card={card.card}
          instanceId={card.id}
          unlit={flat}
          showGlow={false}
          cardFx={card.cardFx}
          cardLoopFx={card.cardLoopFx}
          cardSingleFx={card.cardSingleFx}
          cardFxReplayKey={replayKey ?? card.cardFxReplayKey}
          cardFxPaused={!state.playing}
          cardFxOpacity={card.o}
          cardFxSpeed={card.cardFxSpeed}
          cardFxColor={card.cardFxColor}
          cardFxParams={card.cardFxParams}
          palette={state.env.palette}
          hovered={state.selectedCardId === card.id}
          selected={card.selected}
          onHover={() => { /* 模拟器由外部控制选中 */ }}
          onSelect={(id) => onCardClick(id)}
          onInfo={(id) => onCardDoubleClick(id)}
          focusPose={null}
        />
        </CardEffectTime.Provider>
      ))}

      {/* 粒子特效（天气/环境/战场） */ }
      {activeEffects.map(e =>
        <Tint key={e.id+'-'+(replayKey ?? '')} color={e.color}>
          <EffectLayer flat={flat} positions={positions} instances={[{key:e.id, effect:e.effect, intensity:e.strength, strength:e.strength, target:e.target, color:e.color}]}/>
        </Tint>
      )}

      {/* 可选轨道控制器：相机交互结束后保存位置与注视点 */}
      {orbit && (
        <OrbitControls
          target={[state.camera.tx, state.camera.ty, state.camera.tz]}
          enableDamping={!timelineDriven}
          dampingFactor={0.08}
          maxPolarAngle={timelineDriven ? Math.PI : Math.PI / 2.05}
          minDistance={timelineDriven ? 0 : 2}
          maxDistance={timelineDriven ? Infinity : 40}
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
        {!flat && <Bloom intensity={0.6} luminanceThreshold={0.8} luminanceSmoothing={0.3} mipmapBlur />}
        {!flat && <Vignette offset={0.5} darkness={0.45} />}
        {!flat && <Noise opacity={0.025} premultiply />}
        <StageBlur radius={state.env.stageBlur ?? 0}/>
        <StageExposure ev={state.env.exposureEV ?? 0}/>
      </EffectComposer>
    </FrameBusContext.Provider>
  );
}

/**
 * 舞台整幅虚化：只模糊 3D 画面，文字层（DOM）保持清晰，
 * 因此「先虚化画面、再压上大字」的镜头可以直接关键帧 env.stageBlur 完成。
 * 半径以 1080p 像素为单位，16:9 / 9:16 观感一致。
 */
function StageBlur({radius}: {radius:number}) {
  const blur = useMemo(() => new THREE.Uniform(0), []);
  const effect = useMemo(() => new Effect('StageBlur', `
    uniform float blurRadius;
    #define TAPS 16
    void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
      float r = blurRadius / 1080.0;
      if (r <= 0.0001) { outputColor = inputColor; return; }
      float aspectRatio = max(aspect, 0.0001);
      vec4 sum = inputColor * 0.16;
      float total = 0.16;
      for (int i = 0; i < TAPS; i++) {
        float angle = float(i) * 6.28318530718 / float(TAPS);
        vec2 dir = vec2(cos(angle) / aspectRatio, sin(angle));
        float ring = (i % 2 == 0) ? 1.0 : 0.55;
        float weight = (i % 2 == 0) ? 0.065 : 0.045;
        sum += texture2D(inputBuffer, uv + dir * r * ring) * weight;
        total += weight;
      }
      outputColor = sum / total;
    }`, {blendFunction:BlendFunction.SRC, uniforms:new Map([['blurRadius', blur]])}), [blur]);
  useLayoutEffect(() => { blur.value = THREE.MathUtils.clamp(radius, 0, 40); }, [radius, blur]);
  useEffect(() => () => effect.dispose(), [effect]);
  return <primitive object={effect}/>;
}

function StageExposure({ev}: {ev:number}) {
  const gain = useMemo(() => new THREE.Uniform(1), []);
  const effect = useMemo(() => new Effect('StageExposure', `
    uniform float exposureGain;
    void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
      // Apply one gain to all linear RGB channels, tapering to unity at display white.
      float peak = clamp(max(inputColor.r, max(inputColor.g, inputColor.b)), 0.0, 1.0);
      float scale = exposureGain / (1.0 + (exposureGain - 1.0) * peak);
      outputColor = vec4(inputColor.rgb * scale, inputColor.a);
    }`, {blendFunction:BlendFunction.SRC, uniforms:new Map([['exposureGain', gain]])}), [gain]);
  useLayoutEffect(() => { gain.value = 2 ** THREE.MathUtils.clamp(ev, 0, 3); }, [ev, gain]);
  useEffect(() => () => effect.dispose(), [effect]);
  return <primitive object={effect}/>;
}

function CameraFill({intensity, color}: {intensity:number; color:string}) {
  const light = useRef<THREE.DirectionalLight>(null);
  useFrame(({camera}) => {
    // The light targets the world origin. Placing it one unit opposite the
    // viewing direction gives parallel front light after orbit or timeline updates.
    if (light.current) camera.getWorldDirection(light.current.position).negate();
  });
  return <directionalLight ref={light} color={color} intensity={intensity}/>;
}

function ImageLayer({layer}:{layer:SimImageLayer}) {
  const texture = useLoader(THREE.TextureLoader, layer.src);
  texture.colorSpace = THREE.SRGBColorSpace;
  const image = texture.image as HTMLImageElement;
  const width = layer.height * image.width / image.height;
  return <group position={[layer.x, layer.y, layer.z]} visible={layer.opacity > 0}>
    {layer.groundShadow && <mesh rotation={[-Math.PI/2,0,0]} position={[0,.009,0]} scale={[width*.39,width*.16,1]}>
      <circleGeometry args={[1,40]}/><meshBasicMaterial color="#574b3a" transparent depthWrite={false} opacity={layer.opacity*.22}/>
    </mesh>}
    <mesh position={[0,layer.height/2,0]} scale={[width,layer.height,1]}>
      <planeGeometry/><meshBasicMaterial map={texture} transparent alphaTest={.012} depthWrite={false}
        toneMapped={false} opacity={layer.opacity} side={THREE.DoubleSide}/>
    </mesh>
  </group>;
}

/**
 * 地面贴图层：一张图平铺在 XZ 平面上（俯拍铺满画面、推近有透视、看得到边缘）。
 *
 * 与 `Backdrop`（屏幕空间全屏 quad）的区别：这是世界坐标里的真实平面，
 * 相机绕行/推拉时会跟着变形，因此可以把地图放进 3D 场景里做穿越式运镜。
 * 贴图不受灯光影响（与图片图层一致），亮度请交给后期或 env.exposureEV。
 */
function GroundLayer({ground}:{ground:SimGroundLayer}) {
  const texture = useLoader(THREE.TextureLoader, ground.src);
  const gl = useThree((s) => s.gl);
  texture.colorSpace = THREE.SRGBColorSpace;
  // 斜视大平面用各向异性过滤，否则远处地图会糊成一片
  texture.anisotropy = gl.capabilities.getMaxAnisotropy();
  const image = texture.image as HTMLImageElement;
  const width = Math.max(0.01, ground.width);
  const height = width * image.height / Math.max(1, image.width);
  const feather = THREE.MathUtils.clamp(ground.feather ?? 0, 0, 0.5);
  const opacity = THREE.MathUtils.clamp(ground.opacity, 0, 1);
  const mode = ground.featherMode ?? 'alpha';

  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: true,
    uniforms: {
      map: { value: texture as THREE.Texture | null },
      opacity: { value: opacity },
      feather: { value: feather },
      featherColor: { value: new THREE.Color('#000000') },
      featherMix: { value: mode === 'color' ? 1 : 0 },
    },
    vertexShader: `varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float opacity; uniform float feather;
      uniform vec3 featherColor; uniform float featherMix; varying vec2 vUv;
      void main(){
        vec4 tex = texture2D(map, vUv);
        // 到最近边的归一化距离：0 = 边缘，1 = 羽化带内侧
        vec2 edge = min(vUv, 1.0 - vUv);
        float d = feather <= 0.0001 ? 1.0 : clamp(min(edge.x, edge.y) / feather, 0.0, 1.0);
        float mask = d * d * (3.0 - 2.0 * d);
        vec3 rgb = mix(tex.rgb, featherColor, (1.0 - mask) * featherMix);
        float alpha = tex.a * opacity * mix(mask, 1.0, featherMix);
        if (alpha <= 0.002) discard;
        gl_FragColor = vec4(rgb, alpha);
        #include <colorspace_fragment>
      }`,
  }), []);

  useLayoutEffect(() => {
    const uniforms = material.uniforms;
    uniforms.map.value = texture;
    uniforms.opacity.value = opacity;
    uniforms.feather.value = feather;
    uniforms.featherColor.value.set(ground.featherColor ?? '#000000');
    uniforms.featherMix.value = mode === 'color' ? 1 : 0;
  }, [material, texture, opacity, feather, mode, ground.featherColor]);

  useEffect(() => () => material.dispose(), [material]);

  return <mesh
    position={[ground.x, ground.y ?? 0.002, ground.z]}
    rotation={[-Math.PI / 2, 0, ground.rotation ?? 0]}
    renderOrder={-10}
    material={material}
  >
    <planeGeometry args={[width, height]}/>
  </mesh>;
}

/* ------------------------------------------------------------ 场景内文字（space: 'world'）
 * DOM 文字按屏幕百分比定位，播放时每帧改 left/top/fontSize 会触发竖排文字重排 + 字形重栅格，
 * 看起来就是抖动。world 模式把文字预先画成一张 canvas 纹理再贴到地面平面上：
 * 位置与缩放全部交给 GPU 的透视矩阵，字形只栅格化一次，于是跟地图一样平滑地移动，
 * 也能被卡牌遮挡、随俯角做透视缩短。
 */

/** 纹理里 1 个字高（1em）对应的像素数：越大越清晰，纹理内存按平方增长 */
const LABEL_EM_PX = 200;
/** 阴影/描边/字距这些字段的口径是「画面短边百分比」，换算成 em 时约定短边≈16.7em（即字号约占短边 6%） */
const SHORT_EDGE_EM = 100 / 6;

function rgbaOf(hex: string, alpha: number) {
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? raw.split('').map(c => c + c).join('') : raw.slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return `rgba(0, 0, 0, ${alpha})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * 把一条文字画成透明底 canvas。竖排逐字向下排，横排逐字向右排；
 * 返回 canvas 与「1em = LABEL_EM_PX 像素」的换算关系，调用方据此算平面尺寸。
 */
function buildLabelCanvas(text: SimText) {
  if (typeof document === 'undefined') return null;
  const F = LABEL_EM_PX;
  const px = (v: number) => (v / 100) * SHORT_EDGE_EM * F;
  const chars = Array.from(text.text || ' ');
  const vertical = text.direction === 'vertical';
  const gap = px(text.letterSpacing);
  const lineHeight = F * 1.25;
  const blur = text.shadow ? px(text.shadowBlur) : 0;
  const strokeWidth = text.stroke ? px(text.strokeWidth) : 0;
  const shadowX = text.shadow ? px(text.shadowX) : 0;
  const shadowY = text.shadow ? px(text.shadowY) : 0;
  const pad = Math.ceil(Math.max(blur, strokeWidth) * 2 + Math.max(Math.abs(shadowX), Math.abs(shadowY)) + F * 0.08);

  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) return null;
  const font = `${text.fontVariant === 'italic' ? 'italic ' : ''}${text.weight} ${F}px "${text.fontFamily}", serif`;
  probe.font = font;

  const spots: { ch: string; x: number; y: number }[] = [];
  let width: number;
  let height: number;
  if (vertical) {
    width = Math.ceil(F + pad * 2);
    height = Math.ceil(pad * 2 + lineHeight * chars.length + gap * Math.max(0, chars.length - 1));
    chars.forEach((ch, i) => {
      spots.push({ ch, x: pad + F / 2, y: pad + lineHeight * i + lineHeight / 2 + gap * i });
    });
  } else {
    let run = 0;
    const widths = chars.map(ch => probe.measureText(ch).width);
    widths.forEach((w, i) => { if (i) run += gap; run += w; });
    width = Math.ceil(run + pad * 2);
    height = Math.ceil(lineHeight + pad * 2);
    let cursor = pad;
    chars.forEach((ch, i) => {
      spots.push({ ch, x: cursor + widths[i] / 2, y: pad + lineHeight / 2 });
      cursor += widths[i] + gap;
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, width);
  canvas.height = Math.max(2, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = text.color;
  if (text.stroke) {
    ctx.lineWidth = Math.max(0.5, strokeWidth);
    ctx.strokeStyle = text.strokeColor;
    ctx.lineJoin = 'round';
  }
  if (text.shadow) {
    ctx.shadowColor = rgbaOf(text.shadowColor, text.shadowOpacity / 100);
    ctx.shadowBlur = Math.max(0, blur);
    ctx.shadowOffsetX = shadowX;
    ctx.shadowOffsetY = shadowY;
  }
  for (const spot of spots) {
    if (text.stroke) ctx.strokeText(spot.ch, spot.x, spot.y);
    ctx.fillText(spot.ch, spot.x, spot.y);
  }
  return { canvas, width: canvas.width, height: canvas.height, em: F };
}

function WorldLabel({ text }: { text: SimText }) {
  const gl = useThree(s => s.gl);
  // 中文字体是异步加载的：显式请求这条文字用到的字重/字面，就绪后重画一次，
  // 否则纹理会停在 fallback 字形上（页面上别处没用到这个字重时尤其明显）
  const [fontTick, setFontTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const spec = `${text.fontVariant === 'italic' ? 'italic ' : ''}${text.weight} ${LABEL_EM_PX}px "${text.fontFamily}"`;
    void Promise.resolve(document.fonts?.load?.(spec))
      .then(() => { if (alive) setFontTick(t => t + 1); })
      .catch(() => {});
    return () => { alive = false; };
  }, [text.fontFamily, text.weight, text.fontVariant]);

  const built = useMemo(
    () => buildLabelCanvas(text),
    // 只有影响画面的字段变化才重画纹理；位置/透明度走网格属性，不重画
    [fontTick, text.text, text.direction, text.fontFamily, text.weight, text.fontVariant, text.color,
      text.letterSpacing, text.stroke, text.strokeColor, text.strokeWidth, text.shadow, text.shadowColor,
      text.shadowOpacity, text.shadowX, text.shadowY, text.shadowBlur],
  );
  const texture = useMemo(() => {
    if (!built) return null;
    const tex = new THREE.CanvasTexture(built.canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;
    return tex;
  }, [built, gl]);
  useEffect(() => () => texture?.dispose(), [texture]);

  if (!built || !texture) return null;
  const em = built.em;
  const height = Math.max(0.001, text.wh ?? 0.5);
  const opacity = text.opacity ?? 1;
  const planeW = (built.width / em) * height;
  const planeH = (built.height / em) * height;
  return (
    <mesh
      position={[text.wx ?? 0, text.wy ?? 0.03, text.wz ?? 0]}
      rotation={[-Math.PI / 2, 0, text.rotation ?? 0]}
      renderOrder={4}
      visible={opacity > 0.004}
    >
      <planeGeometry args={[planeW, planeH]}/>
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={opacity}
        depthWrite={false}
        toneMapped={false}
        fog={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function CaptureFrame({onRendered}:{onRendered:(canvas:HTMLCanvasElement)=>void}) {
  const {size,setDpr,viewport} = useThree();
  useLayoutEffect(()=>{
    const original=viewport.dpr;
    setDpr((size.width>size.height?1920:1080)/Math.max(1,size.width));
    return ()=>setDpr(original);
  },[size.width,size.height,setDpr]);
  useFrame(({gl})=>onRendered(gl.domElement),2);
  return null;
}

function Tint({color,children}:{color?:string;children:ReactNode}) {
  const ref=useRef<THREE.Group>(null);
  useLayoutEffect(()=>{
    if(!color)return;
    const originals=new Map<THREE.Color,THREE.Color>();
    ref.current?.traverse(obj=>{
      const material=(obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      const target=material?.color ?? (obj as THREE.Light).color;
      if(target && !originals.has(target)){originals.set(target,target.clone());target.set(color);}
    });
    return ()=>originals.forEach((original,target)=>target.copy(original));
  },[color,children]);
  return <group ref={ref}>{children}</group>;
}

function Backdrop({texture,mix}:{texture:THREE.Texture;mix:number}) {
  return <mesh frustumCulled={false} renderOrder={-1000}>
    <planeGeometry args={[2,2]}/>
    <shaderMaterial depthWrite={false} depthTest={true} transparent uniforms={{tex:{value:texture},strength:{value:mix}}}
      vertexShader="varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}"
      fragmentShader={`uniform sampler2D tex; uniform float strength; varying vec2 vUv;
        void main(){gl_FragColor=vec4(texture2D(tex,vUv).rgb,strength);
        #include <colorspace_fragment>
        }`} />
  </mesh>;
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
