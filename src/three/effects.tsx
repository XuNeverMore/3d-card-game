/**
 * 可复用特效库：雨、暴风雨、雪、雾、火星、烟、沙尘、落叶、光尘、闪电、战旗、火焰。
 *
 * 每个特效都遵守同一套接口：
 *   <EffectPlayer id="rain" target?="cardId" strength={0..1} />  —— 内嵌于 R3F 场景
 * 特效参数（粒子数、颜色、发射区域）统一从 EffectsProps 读取，便于组合与复用。
 * 全部使用 CPU 侧 BufferGeometry 更新（粒子量在 2k 以内），无外部资源依赖。
 */
import { useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { EffectId } from '../core/schema';
import { FrameBusContext } from './bus';

export interface EffectInstance {
  key: string;
  effect: EffectId;
  intensity: number;
  strength: number;
  target?: string;
  color?: string;
}

interface Props {
  flat?: boolean;
  instances: EffectInstance[];
  positions?: ReadonlyMap<string, [number, number, number]>;
}

/* ------------------------------- 工具函数 ------------------------------- */

function useEffectFrame(update: (time: number, delta: number) => void) {
  const bus = useContext(FrameBusContext);
  const elapsed = useRef(0);
  useFrame((state, dt) => {
    if (bus.timelineDriven) {
      update(bus.time, bus.delta ?? 0);
    } else if (bus.delta === undefined) {
      update(state.clock.elapsedTime, dt);
    } else {
      elapsed.current += bus.delta;
      update(elapsed.current, bus.delta);
    }
  });
}

function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function usePoints(count: number, makeMaterial: () => THREE.Material, deps: unknown[] = []) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    return g;
  }, [count]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mat = useMemo(makeMaterial, [count, ...deps]);
  const baseSize = useMemo(() => mat instanceof THREE.PointsMaterial ? mat.size : 0, [mat]);
  useFrame(({camera, size}) => {
    if (mat instanceof THREE.PointsMaterial) {
      mat.size = camera instanceof THREE.OrthographicCamera
        ? baseSize * size.height / (camera.top - camera.bottom) * camera.zoom : baseSize;
    }
  });
  useEffect(() => () => {
    geom.dispose();
    mat.dispose();
  }, [geom, mat]);
  return { geom, mat };
}

/* --------------------------------- 雨 --------------------------------- */

function Rain({ strength, storm }: { strength: number; storm: boolean }) {
  const count = storm ? 2600 : 1600;
  const ref = useRef<THREE.Points>(null);
  const data = useMemo(() => {
    const rand = seededRand(storm ? 91 : 41);
    const pos = new Float32Array(count * 3);
    const speed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 30;
      pos[i * 3 + 1] = rand() * 18;
      pos[i * 3 + 2] = (rand() - 0.5) * 30;
      speed[i] = 14 + rand() * 12;
    }
    return { pos, speed };
  }, [count, storm]);
  const { geom, mat } = usePoints(count, () => new THREE.PointsMaterial({
    color: storm ? '#b9c9d8' : '#a8bccc',
    size: storm ? 0.055 : 0.042,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }), [storm]);
  useEffect(() => {
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data.pos), 3));
  }, [geom, data]);

  useEffectFrame((t) => {
    if (!ref.current) return;
    const arr = (ref.current.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const wind = storm ? 5.5 : 1.4;
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1] = THREE.MathUtils.euclideanModulo(data.pos[i * 3 + 1] - data.speed[i] * t, 18);
      arr[i * 3] = THREE.MathUtils.euclideanModulo(data.pos[i * 3] + 15 + wind * t, 30) - 15;
    }
    (ref.current.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (mat as THREE.PointsMaterial).opacity = 0.55 * strength;
  });

  return <points ref={ref} geometry={geom} material={mat} frustumCulled={false} />;
}

/* --------------------------------- 雪 --------------------------------- */

function Snow({ strength }: { strength: number }) {
  const count = 900;
  const ref = useRef<THREE.Points>(null);
  const seeds = useMemo(() => {
    const rand = seededRand(1234);
    const pos = new Float32Array(count * 3);
    const sp = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 28;
      pos[i * 3 + 1] = rand() * 14;
      pos[i * 3 + 2] = (rand() - 0.5) * 28;
      sp[i] = 0.6 + rand() * 1.3;
    }
    return { pos, sp };
  }, []);
  const { geom, mat } = usePoints(count, () => new THREE.PointsMaterial({
    color: '#eef3f8', size: 0.085, transparent: true, opacity: 0.8, depthWrite: false,
    map: dotTexture(), alphaTest: 0.02,
  }));
  useEffect(() => {
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seeds.pos), 3));
  }, [geom, seeds]);

  useEffectFrame((t, dt) => {
    if (!ref.current) return;
    const arr = (ref.current.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1] = THREE.MathUtils.euclideanModulo(seeds.pos[i * 3 + 1] - seeds.sp[i] * t, 14);
      arr[i * 3] = seeds.pos[i * 3] + (Math.cos(i) - Math.cos(t * 0.6 + i)) * 0.35 / 0.6;
    }
    (ref.current.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (mat as THREE.PointsMaterial).opacity = 0.85 * strength;
  });
  return <points ref={ref} geometry={geom} material={mat} frustumCulled={false} />;
}

function makeDotTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let dotTex: THREE.Texture | null = null;
function dotTexture() {
  if (!dotTex) dotTex = makeDotTexture();
  return dotTex;
}

/* --------------------------------- 雾 --------------------------------- */

function GroundFog({ strength }: { strength: number }) {
  const layers = useMemo(() => {
    const rand = seededRand(77);
    return Array.from({ length: 7 }, () => ({
      x: (rand() - 0.5) * 16,
      z: (rand() - 0.5) * 16,
      s: 5 + rand() * 6,
      speed: 0.12 + rand() * 0.25,
      phase: rand() * Math.PI * 2,
      y: 0.16 + rand() * 0.4,
    }));
  }, []);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const tex = useMemo(() => fogTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);

  useEffectFrame((t) => {
    refs.current.forEach((m, i) => {
      if (!m) return;
      const l = layers[i];
      m.position.x = l.x + Math.sin(t * l.speed + l.phase) * 3.2;
      m.position.z = l.z + Math.cos(t * l.speed * 0.8 + l.phase) * 2.4;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = (0.055 + Math.sin(t * 0.35 + l.phase) * 0.02) * strength;
    });
  });

  return (
    <group>
      {layers.map((l, i) => (
        <mesh
          key={i}
          ref={(m) => { refs.current[i] = m; }}
          rotation={[-Math.PI / 2, 0, l.phase]}
          position={[l.x, l.y, l.z]}
        >
          <planeGeometry args={[l.s, l.s]} />
          <meshBasicMaterial map={tex} transparent opacity={0.08} depthWrite={false} color="#cdd6cf" fog={false} />
        </mesh>
      ))}
    </group>
  );
}

function fogTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
  g.addColorStop(0, 'rgba(255,255,255,.55)');
  g.addColorStop(0.45, 'rgba(255,255,255,.24)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // 絮状
  const rand = seededRand(9);
  for (let i = 0; i < 26; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 18 + rand() * 42;
    const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, 'rgba(255,255,255,.12)');
    gg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return new THREE.CanvasTexture(c);
}

/* ------------------------------- 火焰 ------------------------------- */

function Fire({ strength, position, intensity, flat }: { strength: number; position: [number, number, number]; intensity: number; flat?:boolean }) {
  const group = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const flames = useMemo(() => {
    const rand = seededRand(555);
    return Array.from({ length: 42 }, () => ({
      x: (rand() - 0.5) * 1.5,
      z: (rand() - 0.5) * 1.5,
      speed: 0.7 + rand() * 1.5,
      phase: rand() * Math.PI * 2,
      size: 0.16 + rand() * 0.3,
      offset: rand(),
    }));
  }, []);
  const tex = useMemo(() => fireTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);
  const refs = useRef<(THREE.Sprite | null)[]>([]);

  useEffectFrame((t) => {
    refs.current.forEach((s, i) => {
      if (!s) return;
      const f = flames[i];
      const life = ((t * f.speed + f.offset) % 1);
      s.position.y = life * 2.4 * intensity;
      s.position.x = f.x + Math.sin(t * 2 + f.phase) * 0.16 * life;
      s.position.z = f.z + Math.cos(t * 1.7 + f.phase) * 0.16 * life;
      const sc = f.size * (1 - life * 0.55) * intensity;
      s.scale.set(sc * 1.1, sc * 1.6, 1);
      (s.material as THREE.SpriteMaterial).opacity = (1 - life) * strength * 0.95;
    });
    if (light.current) {
      light.current.intensity = (22 + Math.sin(t * 9) * 6 + Math.sin(t * 23) * 3) * strength * intensity;
    }
  });

  return (
    <group ref={group} position={position}>
      {!flat && <pointLight ref={light} color="#ff8a3d" distance={16} decay={2} intensity={20} position={[0, 1.1, 0]} />}
      {flames.map((_, i) => (
        <sprite key={i} ref={(s) => { refs.current[i] = s; }}>
          <spriteMaterial
            map={tex}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            color={i % 3 === 0 ? '#ffd27a' : i % 3 === 1 ? '#ff7a2d' : '#ff9d4a'}
            opacity={0.8}
          />
        </sprite>
      ))}
    </group>
  );
}

function fireTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 74, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,250,220,1)');
  g.addColorStop(0.22, 'rgba(255,206,110,.95)');
  g.addColorStop(0.52, 'rgba(255,132,44,.55)');
  g.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(64, 66, 50, 60, 0, 0, Math.PI * 2);
  ctx.fill();
  return new THREE.CanvasTexture(c);
}

/* ------------------------------- 余烬 / 光尘 ------------------------------- */

function Floating({ count, color, size, rise, spread, speed, strength, additive = true }:
  { count: number; color: string; size: number; rise: number; spread: number; speed: number; strength: number; additive?: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const seeds = useMemo(() => {
    const rand = seededRand(count * 31 + 7);
    const pos = new Float32Array(count * 3);
    const sp = new Float32Array(count);
    const ph = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * spread;
      pos[i * 3 + 1] = rand() * 6;
      pos[i * 3 + 2] = (rand() - 0.5) * spread;
      sp[i] = speed * (0.5 + rand());
      ph[i] = rand() * Math.PI * 2;
    }
    return { pos, sp, ph };
  }, [count, spread, speed]);
  const { geom, mat } = usePoints(count, () => new THREE.PointsMaterial({
    color, size, transparent: true, opacity: 0.9, depthWrite: false,
    map: dotTexture(), blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  }), [color, size, additive]);
  useEffect(() => {
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seeds.pos), 3));
  }, [geom, seeds]);

  useEffectFrame((t, dt) => {
    if (!ref.current) return;
    const arr = (ref.current.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1] = THREE.MathUtils.euclideanModulo(seeds.pos[i * 3 + 1] + seeds.sp[i] * t * rise + 0.5, 8) - 0.5;
      arr[i * 3] = seeds.pos[i * 3] + Math.sin(t * 0.9 + seeds.ph[i]) * 0.28;
      arr[i * 3 + 2] = seeds.pos[i * 3 + 2] + Math.cos(t * 0.7 + seeds.ph[i]) * 0.36;
    }
    (ref.current.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (mat as THREE.PointsMaterial).opacity = 0.9 * strength;
  });
  return <points ref={ref} geometry={geom} material={mat} frustumCulled={false} />;
}

/* -------------------------------- 落叶 -------------------------------- */

function Leaves({ strength }: { strength: number }) {
  const count = 160;
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const seeds = useMemo(() => {
    const rand = seededRand(808);
    return Array.from({ length: count }, () => ({
      x: (rand() - 0.5) * 26,
      y: rand() * 10,
      z: (rand() - 0.5) * 26,
      sp: 0.5 + rand() * 1.1,
      rs: (rand() - 0.5) * 1.5,
      ph: rand() * Math.PI * 2,
    }));
  }, []);
  const geo = useMemo(() => new THREE.PlaneGeometry(0.14, 0.09), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#8a6a34', side: THREE.DoubleSide, roughness: 0.9, transparent: true, opacity: 0.92,
  }), []);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);

  useEffectFrame((t) => {
    if (!ref.current) return;
    seeds.forEach((s, i) => {
      const y = ((s.y - t * s.sp * 0.6) % 10 + 10) % 10;
      dummy.position.set(
        s.x + Math.sin(t * 0.55 + s.ph) * 1.4,
        y,
        s.z + Math.cos(t * 0.42 + s.ph) * 1.2,
      );
      dummy.rotation.set(t * s.rs, t * s.rs * 0.7 + s.ph, t * s.rs * 0.4);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    mat.opacity = 0.9 * strength;
  });

  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

/* ------------------------------- 尘土 / 沙暴 ------------------------------- */

function Dust({ strength, heavy }: { strength: number; heavy: boolean }) {
  const count = heavy ? 700 : 260;
  const ref = useRef<THREE.Points>(null);
  const seeds = useMemo(() => {
    const rand = seededRand(303);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 30;
      pos[i * 3 + 1] = rand() * 3.2;
      pos[i * 3 + 2] = (rand() - 0.5) * 30;
    }
    return pos;
  }, [count]);
  const { geom, mat } = usePoints(count, () => new THREE.PointsMaterial({
    color: '#b09566', size: heavy ? 0.16 : 0.1, transparent: true, opacity: 0.35,
    depthWrite: false, map: dotTexture(), blending: THREE.NormalBlending,
  }), [heavy]);
  useEffect(() => {
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seeds), 3));
  }, [geom, seeds]);
  useEffectFrame((t) => {
    if (!ref.current) return;
    const arr = (ref.current.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const v = (heavy ? 13 : 5) * t;
    for (let i = 0; i < count; i++) {
      arr[i * 3] = THREE.MathUtils.euclideanModulo(seeds[i * 3] + 15 + v, 30) - 15;
    }
    (ref.current.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (mat as THREE.PointsMaterial).opacity = 0.4 * strength;
  });
  return <points ref={ref} geometry={geom} material={mat} frustumCulled={false} />;
}

/* --------------------------------- 烟 --------------------------------- */

function Smoke({ strength, position }: { strength: number; position: [number, number, number] }) {
  const refs = useRef<(THREE.Sprite | null)[]>([]);
  const tex = useMemo(() => fogTextureSmall(), []);
  useEffect(() => () => tex.dispose(), [tex]);
  const items = useMemo(() => {
    const rand = seededRand(606);
    return Array.from({ length: 26 }, () => ({
      off: rand(),
      speed: 0.16 + rand() * 0.18,
      sx: (rand() - 0.5) * 0.5,
      sz: (rand() - 0.5) * 0.5,
      rot: rand() * Math.PI,
      size: 1.2 + rand() * 1.6,
    }));
  }, []);
  useEffectFrame((t) => {
    refs.current.forEach((s, i) => {
      if (!s) return;
      const it = items[i];
      const life = (t * it.speed + it.off) % 1;
      s.position.set(it.sx * (1 + life * 5), life * 9, it.sz * (1 + life * 5));
      s.scale.setScalar(it.size * (0.4 + life * 2.2));
      (s.material as THREE.SpriteMaterial).opacity = (1 - life) * 0.24 * strength;
      (s.material as THREE.SpriteMaterial).rotation = it.rot + t * 0.06;
    });
  });
  return (
    <group position={position}>
      {items.map((_, i) => (
        <sprite key={i} ref={(s) => { refs.current[i] = s; }}>
          <spriteMaterial map={tex} transparent depthWrite={false} color="#6e675e" opacity={0.2} />
        </sprite>
      ))}
    </group>
  );
}

function fogTextureSmall() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,.6)');
  g.addColorStop(0.5, 'rgba(255,255,255,.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/* -------------------------------- 闪电 -------------------------------- */

function Lightning({ strength, flat, color = '#cfe0ff' }: { strength: number; flat?:boolean; color?:string }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const overlay = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({flash:{value:0}, tint:{value:new THREE.Color(color)}}), [color]);
  useEffectFrame((t) => {
    const age = THREE.MathUtils.euclideanModulo(t - 2, 4.73);
    const flash = Math.max(0, 1 - age * 3.2);
    const pulse = flash * (Math.sin(age * 95) > 0 ? 1 : 0.45) * strength;
    if (light.current) light.current.intensity = pulse * 9;
    if (overlay.current) overlay.current.uniforms.flash.value = pulse * 0.55;
  });
  if (flat) return <mesh frustumCulled={false} renderOrder={1000} raycast={() => {}}>
    <planeGeometry args={[2,2]}/>
    <shaderMaterial ref={overlay} transparent depthTest={false} depthWrite={false} uniforms={uniforms}
      vertexShader="void main(){gl_Position=vec4(position.xy,0.,1.);}"
      fragmentShader="uniform vec3 tint; uniform float flash; void main(){gl_FragColor=vec4(tint, flash);}"/>
  </mesh>;
  return <directionalLight ref={light} position={[-6, 12, -4]} color="#cfe0ff" intensity={0} />;
}

/* -------------------------------- 战旗 -------------------------------- */

function Banners({ strength }: { strength: number }) {
  const items = useMemo(() => {
    const out: { x: number; z: number; rot: number; color: string; phase: number }[] = [];
    const colors = ['#8a2f24', '#2f3f5a', '#6b5725', '#3f2f4a'];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2;
      const r = 9.4 + (i % 3) * 0.7;
      out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, rot: -a, color: colors[i % colors.length], phase: i * 0.7 });
    }
    return out;
  }, []);
  const canes = useRef<THREE.Group>(null);
  const clothRefs = useRef<(THREE.Mesh | null)[]>([]);

  useEffectFrame((t) => {
    clothRefs.current.forEach((m, i) => {
      if (!m) return;
      m.rotation.z = Math.sin(t * 2.2 + items[i].phase) * 0.13 - 0.06;
      m.scale.x = 1 + Math.sin(t * 3 + items[i].phase) * 0.04;
    });
    if (canes.current) canes.current.rotation.y = Math.sin(t * 0.08) * 0.02;
  });

  return (
    <group ref={canes}>
      {items.map((it, i) => (
        <group key={i} position={[it.x, 0, it.z]} rotation={[0, it.rot, 0]}>
          <mesh position={[0, 1.5, 0]}>
            <cylinderGeometry args={[0.022, 0.028, 3, 5]} />
            <meshStandardMaterial color="#2a2218" roughness={0.9} />
          </mesh>
          <mesh
            ref={(m) => { clothRefs.current[i] = m; }}
            position={[0.34, 2.55, 0]}
          >
            <planeGeometry args={[0.66, 1.25, 6, 6]} />
            <meshStandardMaterial color={it.color} side={THREE.DoubleSide} roughness={0.85} transparent opacity={0.55 * strength + 0.45 * strength} />
          </mesh>
          <mesh position={[0, 3.02, 0]}>
            <sphereGeometry args={[0.045, 8, 8]} />
            <meshStandardMaterial color="#c9a86a" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------ 编排器 ------------------------------ */

export function EffectLayer({ instances, positions, flat }: Props) {
  const frameBus = useContext(FrameBusContext);
  const cardPositions = useMemo(() => new Map<string, [number, number, number]>(), []);
  useFrame(() => {
    const st = frameBus.state;
    if (!st) return;
    cardPositions.clear();
    for (const c of st.cards) cardPositions.set(c.cardId, [c.x, c.y, c.z]);
  });

  const has = (id: EffectId) => instances.filter((i) => i.effect === id);
  const maxStrength = (id: EffectId) => has(id).reduce((m, i) => Math.max(m, i.strength), 0);

  const rain = maxStrength('rain');
  const storm = maxStrength('storm');
  const fog = maxStrength('fog');
  const snow = maxStrength('snow');
  const dust = maxStrength('dust');
  const embers = maxStrength('embers');
  const motes = maxStrength('motes');
  const smoke = maxStrength('smoke');
  const leaves = maxStrength('leaves');
  const lightning = maxStrength('lightning');
  const banners = maxStrength('banners');

  const fires = has('fire').filter((f) => f.strength > 0.01);
  const smokePlumes = has('smoke').filter((f) => f.strength > 0.01);

  const posFor = (target?: string): [number, number, number] => {
    if (target) {
      const p = positions?.get(target) ?? cardPositions.get(target);
      if (p) return [p[0], Math.max(p[1], 0.05), p[2]];
    }
    if (positions) return [0, 0.05, 0];
    const st = frameBus.state;
    if (st && st.cards.length) {
      // 取靠后的一张卡作为默认燃烧点
      const c = st.cards[Math.floor(st.cards.length / 2)];
      return [c.x, 0.05, c.z];
    }
    return [0, 0.05, 0];
  };

  return (
    <group>
      {rain > 0.01 && <Rain strength={rain} storm={false} />}
      {storm > 0.01 && <Rain strength={storm} storm />}
      {snow > 0.01 && <Snow strength={snow} />}
      {fog > 0.01 && <GroundFog strength={fog} />}
      {dust > 0.01 && <Dust strength={dust} heavy={false} />}
      {embers > 0.01 && <Floating count={260} color="#ff7a32" size={0.1} rise={1.2} spread={24} speed={0.8} strength={embers} />}
      {motes > 0.01 && <Floating count={220} color="#e8c98a" size={0.055} rise={0.25} spread={22} speed={0.3} strength={motes} />}
      {leaves > 0.01 && <Leaves strength={leaves} />}
      {lightning > 0.01 && <Lightning strength={lightning} flat={flat} color={has('lightning')[0]?.color} />}
      {banners > 0.01 && <Banners strength={banners} />}
      {fires.map((f) => (
        <Fire key={f.key} strength={f.strength} intensity={f.intensity} position={posFor(f.target)} flat={flat} />
      ))}
      {smokePlumes.map((f) => (
        <Smoke key={f.key} strength={f.strength} position={posFor(f.target)} />
      ))}
    </group>
  );
}
