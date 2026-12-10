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

import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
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
import { CAMERA_FILL_DEFAULTS, type SimImageLayer, type SimulatorState } from './types';
import { effectVisibleAt } from './effectClips';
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
  const showTerrain = showBackground && !state.env.stageTexture && !backgroundTexture;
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
      aspect: state.animation?.aspect === '9:16' ? 9 / 16 : 16 / 9,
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
        <CardEffectTime.Provider key={card.id} value={frame === undefined ? undefined : effectAge(state, card.id, frame)}>
        <CardMesh
          key={card.id}
          card={card.card}
          instanceId={card.id}
          unlit={flat}
          showGlow={false}
          cardFx={card.cardFx}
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
        <StageExposure ev={state.env.exposureEV ?? 0}/>
      </EffectComposer>
    </FrameBusContext.Provider>
  );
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

function effectAge(state:SimulatorState,id:string,frame:number) {
  const keys=state.animation?.tracks.find(t=>t.target==='card:'+id && t.property==='cardFx')?.keys ?? [];
  let start=0;
  for (const k of keys) { if(k.frame>frame)break; start=k.frame; }
  return (frame-start)/FPS;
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
