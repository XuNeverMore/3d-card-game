/**
 * 程序化地形：一块"沙盘"底座 + 随地形类型变化的地貌体块。
 * 全部由确定性噪声生成，同一份牌组每次渲染完全一致。
 */
import * as THREE from 'three';
import type { TerrainId } from '../core/schema';

function hash2(x: number, y: number, seed: number) {
  let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x: number, y: number, seed: number, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq, seed + i * 17) * amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum;
}

export interface TerrainColors {
  ground: string;
  ground2: string;
  rock: string;
  water: string;
  fog: string;
}

export const TERRAIN_COLORS: Record<TerrainId, TerrainColors> = {
  plain: { ground: '#5c5342', ground2: '#3b372b', rock: '#6b6252', water: '#2f4a52', fog: '#8a8270' },
  ridge: { ground: '#4a4740', ground2: '#2c2b26', rock: '#585448', water: '#2a3d48', fog: '#7c7a70' },
  river: { ground: '#4d4a3a', ground2: '#2b2a21', rock: '#5e5749', water: '#20363f', fog: '#7f8a86' },
  sea: { ground: '#333b3a', ground2: '#1c2222', rock: '#474e4a', water: '#12313f', fog: '#6c7c80' },
  desert: { ground: '#8a7248', ground2: '#5b4a2d', rock: '#9c8154', water: '#3a4640', fog: '#b09a6e' },
  city: { ground: '#4f4a42', ground2: '#302c26', rock: '#5a5348', water: '#2a3c46', fog: '#7f7768' },
};

export interface BuiltTerrain {
  group: THREE.Group;
  update: (t: number) => void;
  dispose: () => void;
}

export function buildTerrain(kind: TerrainId, seed = 7): BuiltTerrain {
  const group = new THREE.Group();
  const c = TERRAIN_COLORS[kind];
  const disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];

  /* ---- 底座：倒角方台 ---- */
  const baseGeo = new THREE.CylinderGeometry(13.6, 12.4, 0.85, 8, 1);
  const baseMat = new THREE.MeshStandardMaterial({ color: '#141210', roughness: 0.92, metalness: 0.12 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = -0.46;
  base.receiveShadow = true;
  group.add(base);
  disposables.push(baseGeo, baseMat);

  const rimGeo = new THREE.TorusGeometry(13.35, 0.075, 6, 96);
  const rimMat = new THREE.MeshStandardMaterial({ color: '#3c3325', roughness: 0.4, metalness: 0.85 });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.03;
  group.add(rim);
  disposables.push(rimGeo, rimMat);

  /* ---- 地面 ---- */
  const size = 27;
  const seg = kind === 'sea' ? 90 : 84;
  const groundGeo = new THREE.PlaneGeometry(size, size, seg, seg);
  groundGeo.rotateX(-Math.PI / 2);
  const pos = groundGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c1 = new THREE.Color(c.ground);
  const c2 = new THREE.Color(c.ground2);
  const c3 = new THREE.Color(c.rock);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    let y = 0;
    const edgeFade = 1 - Math.min(1, Math.max(0, (r - 8.6) / 5.2));
    switch (kind) {
      case 'ridge': {
        const n = fbm(x * 0.17, z * 0.17, seed, 4);
        const ridge = Math.pow(1 - Math.abs(n * 2 - 1), 2.1);
        y = ridge * 2.15 * edgeFade + n * 0.16;
        break;
      }
      case 'river': {
        const bend = Math.sin(z * 0.22 + 1.1) * 2.4 + Math.sin(z * 0.07) * 1.1;
        const d = Math.abs(x - bend);
        const water = Math.max(0, 1 - d / 3.1);
        const bank = fbm(x * 0.25, z * 0.25, seed, 3) * 0.4;
        y = bank * (1 - water) - water * 1.15;
        break;
      }
      case 'sea': {
        y = -0.85 + fbm(x * 0.4, z * 0.4, seed, 2) * 0.12;
        break;
      }
      case 'desert': {
        const dune = Math.sin(x * 0.42 + fbm(x * 0.1, z * 0.1, seed, 2) * 4) * 0.55;
        y = Math.abs(dune) * 0.8 * edgeFade + fbm(x * 0.3, z * 0.3, seed, 3) * 0.2;
        break;
      }
      case 'city': {
        y = fbm(x * 0.5, z * 0.5, seed, 2) * 0.13;
        break;
      }
      default: {
        const n = fbm(x * 0.22, z * 0.22, seed, 3);
        y = (n - 0.5) * 0.85 * edgeFade;
        break;
      }
    }
    pos.setY(i, y);
    const n = fbm(x * 0.3 + 11, z * 0.3 - 4, seed + 5, 3);
    const isWater = kind === 'sea' ? true : kind === 'river' ? y < -0.45 : false;
    if (isWater) tmp.copy(new THREE.Color(c.water)).lerp(c2, n * 0.4);
    else tmp.copy(c1).lerp(c2, n * 0.95).lerp(c3, Math.max(0, y) * 0.12);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  groundGeo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: kind === 'sea' || kind === 'river' ? 0.32 : 0.94,
    metalness: kind === 'sea' || kind === 'river' ? 0.35 : 0.04,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  group.add(ground);
  disposables.push(groundGeo, groundMat);

  /* ---- 地貌附加物 ---- */
  const rand = (() => {
    let s = seed * 7919 + 13;
    return () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
  })();

  const extras = new THREE.Group();
  group.add(extras);

  const addPine = (x: number, z: number, s: number) => {
    const g = new THREE.Group();
    const trunkGeo = new THREE.CylinderGeometry(0.045 * s, 0.07 * s, 0.42 * s, 5);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#2a2018', roughness: 1 });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.21 * s;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const coneGeo = new THREE.ConeGeometry((0.36 - i * 0.08) * s, 0.5 * s, 6);
      const coneMat = new THREE.MeshStandardMaterial({ color: i === 0 ? '#243328' : '#1c2a20', roughness: 0.95 });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.y = (0.55 + i * 0.26) * s;
      g.add(cone);
      disposables.push(coneGeo, coneMat);
    }
    g.position.set(x, 0, z);
    g.castShadow = true;
    extras.add(g);
    disposables.push(trunkGeo, trunkMat);
  };

  const addRock = (x: number, z: number, s: number) => {
    const geo = new THREE.DodecahedronGeometry(s * 0.32, 0);
    const mat = new THREE.MeshStandardMaterial({ color: c.rock, roughness: 0.96, flatShading: true });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, s * 0.14, z);
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    m.castShadow = true;
    extras.add(m);
    disposables.push(geo, mat);
  };

  const addWall = (x: number, z: number, w: number, h: number, rot: number) => {
    const geo = new THREE.BoxGeometry(w, h, 0.28);
    const mat = new THREE.MeshStandardMaterial({ color: '#5d5245', roughness: 0.92 });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, h / 2 + 0.02, z);
    m.rotation.y = rot;
    m.castShadow = true;
    extras.add(m);
    disposables.push(geo, mat);
  };

  if (kind === 'ridge' || kind === 'plain') {
    for (let i = 0; i < (kind === 'ridge' ? 26 : 14); i++) {
      const a = rand() * Math.PI * 2;
      const r = 7.4 + rand() * 4.6;
      addPine(Math.cos(a) * r, Math.sin(a) * r, 0.7 + rand() * 0.9);
    }
    for (let i = 0; i < 10; i++) {
      const a = rand() * Math.PI * 2;
      const r = 6 + rand() * 6;
      addRock(Math.cos(a) * r, Math.sin(a) * r, 0.8 + rand() * 1.2);
    }
  }
  if (kind === 'desert') {
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2;
      const r = 7 + rand() * 4.5;
      addRock(Math.cos(a) * r, Math.sin(a) * r, 1.4 + rand() * 1.6);
    }
  }
  if (kind === 'city') {
    for (let i = 0; i < 4; i++) addWall(-5 + i * 3.3, -3.4, 3.1, 0.5 + i * 0.1, 0);
    for (let i = 0; i < 4; i++) addWall(-5 + i * 3.3, 3.4, 3.1, 0.55 + i * 0.08, 0);
    for (let i = 0; i < 5; i++) {
      addWall(-6.6, -2.6 + i * 1.7, 0.3, 0.7, Math.PI / 2);
      addWall(6.6, -2.6 + i * 1.7, 0.3, 0.7, Math.PI / 2);
    }
  }
  if (kind === 'river' || kind === 'sea') {
    for (let i = 0; i < 7; i++) {
      const a = rand() * Math.PI * 2;
      const r = 8 + rand() * 4;
      addRock(Math.cos(a) * r, Math.sin(a) * r, 0.9 + rand() * 0.8);
    }
  }

  /* ---- 水面（圆形，带轻微起伏） ---- */
  let water: THREE.Mesh | null = null;
  let waterGeo: THREE.PlaneGeometry | null = null;
  if (kind === 'sea' || kind === 'river') {
    waterGeo = new THREE.PlaneGeometry(27, 27, 48, 48);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: c.water,
      transparent: true,
      opacity: kind === 'sea' ? 0.94 : 0.86,
      roughness: 0.12,
      metalness: 0.62,
      envMapIntensity: 1.1,
    });
    water = new THREE.Mesh(waterGeo, waterMat);
    water.position.y = kind === 'sea' ? -0.72 : -0.4;
    water.receiveShadow = true;
    group.add(water);
    disposables.push(waterGeo, waterMat);
  }

  const basePositions = waterGeo ? Float32Array.from((waterGeo.attributes.position as THREE.BufferAttribute).array) : null;

  function update(t: number) {
    if (waterGeo && basePositions) {
      const p = waterGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = basePositions[i * 3];
        const z = basePositions[i * 3 + 2];
        const h = Math.sin(x * 0.55 + t * 1.1) * 0.055
          + Math.sin(z * 0.72 - t * 0.83) * 0.045
          + Math.sin((x + z) * 0.3 + t * 0.5) * 0.035;
        p.setY(i, h);
      }
      p.needsUpdate = true;
      waterGeo.computeVertexNormals();
    }
  }

  return {
    group,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/** 沙盘边缘的经文环（营造"展台"感） */
export function buildRuneRing(color: string): BuiltTerrain {
  const group = new THREE.Group();
  const geo = new THREE.TorusGeometry(13.75, 0.02, 4, 160);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35 });
  const ring = new THREE.Mesh(geo, mat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  return { group, update: () => {}, dispose: () => { geo.dispose(); mat.dispose(); } };
}
