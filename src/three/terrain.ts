/**
 * 程序化地形：一块「低多边形沙盘」底座 + 随地形类型变化的地貌体块。
 *
 * 设计要点：
 *   · 主地貌走**朗格莱三角网**（Delaunay），每块面单独一个平面法线 → 低多边形的折面感；
 *     网格顶点抖动（jitter）让山脊不是规整的方格，边界顶点保持不动以免露出台边。
 *   · 高度场写成纯函数 `terrainHeight()`，离线的地形预览脚本与运行时的 Three 网格用同一份数据。
 *   · 河流/海面是独立的一层水面，河床在下面挖低，水面上再叠一条更亮的河道高光。
 *   · 全部由确定性噪声生成，同一份牌组每次渲染完全一致。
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

/** 山脊噪声：0 = 谷，1 = 脊 */
function ridgeNoise(x: number, y: number, seed: number, octaves = 4) {
  const n = fbm(x, y, seed, octaves);
  return Math.pow(1 - Math.abs(n * 2 - 1), 2.0);
}

export interface TerrainColors {
  ground: string;
  ground2: string;
  rock: string;
  water: string;
  fog: string;
}

/** 调亮后的沙盘配色：白昼自然光下要看得清地貌，而不是一脚踩进黑洞 */
export const TERRAIN_COLORS: Record<TerrainId, TerrainColors> = {
  plain: { ground: '#5f6f3d', ground2: '#3a4a2e', rock: '#6d6752', water: '#3a6472', fog: '#c3c6b2' },
  ridge: { ground: '#57624f', ground2: '#333d30', rock: '#6e746c', water: '#345c69', fog: '#bcc5c1' },
  river: { ground: '#5b6c44', ground2: '#35462c', rock: '#6a6350', water: '#35687a', fog: '#bfcbc0' },
  sea: { ground: '#47574f', ground2: '#28352f', rock: '#5a655e', water: '#266073', fog: '#aec1c8' },
  desert: { ground: '#a98652', ground2: '#7a5c34', rock: '#b2925f', water: '#4a625d', fog: '#d7c096' },
  city: { ground: '#6d6759', ground2: '#443f36', rock: '#7a7466', water: '#39606d', fog: '#c1bdaf' },
};

/** 一个三角面属于水面 / 滩涂 / 陆地：判定规则与水面网格共用，避免两处阈值漂移 */
export type TerrainSurface = 'water' | 'bank' | 'land';

export function terrainSurface(kind: TerrainId, height: number): TerrainSurface {
  if (kind === 'sea') return height < WATER_LEVEL.sea + 0.02 ? 'water' : 'land';
  if (kind === 'river') {
    if (height < WATER_LEVEL.river + 0.04) return 'water';
    if (height < WATER_LEVEL.river + 0.22) return 'bank';
    return 'land';
  }
  return 'land';
}

/**
 * 单个多边形的填色（纯函数）：低多边形的层次来自「每块面一个色」，
 * 所以把上色规则抽出来，运行时网格与离线地形预览共用同一份。
 * 返回值 0..1 的线性 RGB。
 */
export function terrainFaceColor(
  kind: TerrainId,
  height: number,
  noise: number,
  surface: TerrainSurface = terrainSurface(kind, height),
): { r: number; g: number; b: number } {
  const c = TERRAIN_COLORS[kind];
  const ground = new THREE.Color(c.ground);
  const c2 = new THREE.Color(c.ground2);
  const c3 = new THREE.Color(c.rock);
  const sand = new THREE.Color('#9c8f6a');
  if (surface === 'water') {
    // 水下地面画成暗色的河床/海床，上面再盖一层半透明水面
    return mixColor(c2, new THREE.Color(c.water), 0.35);
  }
  if (surface === 'bank') {
    // 滩涂：只有最贴水的一圈偏沙色，再往外自然过渡回草地（否则会是一块块沙砖）
    const t = Math.min(1, Math.max(0, (height - WATER_LEVEL.river) / 0.22));
    const bank = mixColor(sand, ground, 0.62 + t * 0.32);
    return mixColor(bank, c2, 0.22);
  }
  const tmp = ground.clone().lerp(c2, Math.min(1, noise * 0.9));
  const h = Math.max(0, height);
  // 越高越偏岩石色；山脊线附近再压一点冷灰，山顶补极淡的“雪”
  tmp.lerp(c3, Math.min(0.85, h * (kind === 'ridge' ? 0.4 : 0.24) + noise * 0.14));
  if (kind === 'ridge' && height > 2.4) tmp.lerp(new THREE.Color('#cfd6d2'), Math.min(0.55, (height - 2.4) * 0.6));
  if (kind === 'desert') tmp.lerp(sand, 0.22 + noise * 0.22);
  return { r: tmp.r, g: tmp.g, b: tmp.b };
}

interface RGB { r: number; g: number; b: number }

/** 两个颜色按 t 混合（返回纯数据，避免预览脚本依赖 THREE.Color 的细节） */
function mixColor(a: RGB, b: RGB, t: number): RGB {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

export interface BuiltTerrain {
  group: THREE.Group;
  update: (t: number) => void;
  dispose: () => void;
}

/** 沙盘半径（外圈半径；卡片活动范围在 7 以内） */
export const TERRAIN_RADIUS = 13.2;
/** 水面基准高度（海/江） */
export const WATER_LEVEL: Record<'sea' | 'river', number> = { sea: -0.72, river: -0.46 };

/** 河道中心线：z → x（一条缓慢摆动的江） */
export function riverCenter(z: number) {
  return Math.sin(z * 0.22 + 1.1) * 2.5 + Math.sin(z * 0.07) * 1.2;
}

/**
 * 高度场（纯函数）：给定世界坐标 x/z 返回该点的地面高度。
 * 边缘 8.6~11.8 之间把起伏压平，避免地形顶出台面、也避免出现「一刀切」的边。
 */
export function terrainHeight(kind: TerrainId, x: number, z: number, seed = 11): number {
  const r = Math.hypot(x, z);
  const edgeFade = 1 - Math.min(1, Math.max(0, (r - 8.8) / 3.4));
  const rimDrop = r > TERRAIN_RADIUS - 0.6 ? (r - (TERRAIN_RADIUS - 0.6)) * 0.9 : 0;
  let y = 0;
  switch (kind) {
    case 'ridge': {
      // 双峰群：两条山脊带 + 细碎起伏，峰高 2.6 左右
      const a = ridgeNoise(x * 0.15, z * 0.15, seed, 4);
      const b = ridgeNoise(x * 0.31 + 7, z * 0.31 - 3, seed + 9, 3);
      y = (a * 2.45 + b * 0.55) * edgeFade + fbm(x * 0.7, z * 0.7, seed, 2) * 0.1;
      break;
    }
    case 'river': {
      const bend = riverCenter(z) + Math.sin(z * 1.1) * 0.25;
      const d = Math.abs(x - bend);
      // 河床：中心最深，向两岸抬升成缓坡
      const inBank = Math.max(0, 1 - d / 3.2);
      const bank = fbm(x * 0.28, z * 0.28, seed, 3) * 0.48;
      y = bank * (1 - inBank) - Math.pow(inBank, 1.45) * 1.7 + Math.max(0, 1 - d / 1.1) * 0.12;
      y *= edgeFade;
      break;
    }
    case 'sea': {
      // 海岸：中间是水，外圈抬成礁石与小岛
      const shore = Math.max(0, r - 6.2) * 0.22;
      y = -0.95 + shore + fbm(x * 0.42, z * 0.42, seed, 2) * 0.16;
      break;
    }
    case 'desert': {
      const dune = Math.sin(x * 0.36 + fbm(x * 0.12, z * 0.12, seed, 2) * 5.2) * 0.75
        + Math.sin(z * 0.21 + 1.7) * 0.35;
      y = Math.abs(dune) * 0.62 * edgeFade + fbm(x * 0.32, z * 0.32, seed, 3) * 0.18;
      break;
    }
    case 'city': {
      // 城池：街面基本平整，但外围仍有缓丘，不能是一块绝对的平板
      const core = Math.max(0, 1 - Math.max(Math.abs(x), Math.abs(z)) / 7.2);
      y = fbm(x * 0.42, z * 0.42, seed, 3) * (0.16 + (1 - core) * 0.5);
      break;
    }
    default: {
      // 平原：缓坡 + 两处小土丘，保证不是一块平板
      const n = fbm(x * 0.2, z * 0.2, seed, 3);
      const hill = Math.exp(-((x - 3.4) ** 2 + (z - 6.2) ** 2) / 12) * 0.72
        + Math.exp(-((x + 5.4) ** 2 + (z - 4.8) ** 2) / 18) * 0.5
        + Math.exp(-((x + 1.2) ** 2 + (z - 9.0) ** 2) / 9) * 0.45;
      y = ((n - 0.5) * 0.9 + hill) * edgeFade;
      break;
    }
  }
  return y - rimDrop;
}

/* ------------------------------ 网格构建 ------------------------------ */

interface MeshPoint { x: number; z: number }

/**
 * 极坐标网格 + 抖动：外侧环上点数 ~ 周长，保证三角形接近等边，
 * 比方格网更像手工捏出来的低多边形沙盘（方格网在斜视下会出现明显的方向条纹）。
 */
function buildPointSet(seed: number, rings = 11, innerSegments = 44): MeshPoint[] {
  const rand = (() => {
    let s = (seed * 2654435761) >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  })();
  const pts: MeshPoint[] = [{ x: 0, z: 0 }];
  for (let ring = 1; ring <= rings; ring++) {
    // 内圈密度随半径增加，外圈半径取几何级数
    const t = ring / rings;
    const radius = TERRAIN_RADIUS * Math.pow(t, 0.82);
    const segments = Math.round(innerSegments * Math.max(0.35, t * 1.25));
    const offset = (ring % 2) * (Math.PI / segments);
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2 + offset;
      // 抖动幅度与环间距同量级，但边界环不动（边缘需要保持圆润）
      const isEdge = ring === rings;
      const jr = isEdge ? 0 : 1 + (rand() - 0.5) * 0.34;
      const ja = isEdge ? 0 : (rand() - 0.5) * (Math.PI * 2 / segments) * 0.7;
      pts.push({ x: Math.cos(a + ja) * radius * jr, z: Math.sin(a + ja) * radius * jr });
    }
  }
  return pts;
}

/** 极坐标点集 → 三角面（每个扇区内连两个三角形，相邻环之间错位形成三角剖分） */
function triangulate(pts: MeshPoint[], rings: number, innerSegments: number, seed: number): number[][] {
  const rand = (() => {
    let s = (seed * 40503 + 7) >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  })();
  // 先按环分组
  const ringIdx: number[][] = [[0]];
  let cursor = 1;
  for (let ring = 1; ring <= rings; ring++) {
    const t = ring / rings;
    const segments = Math.round(innerSegments * Math.max(0.35, t * 1.25));
    const group: number[] = [];
    for (let i = 0; i < segments; i++) group.push(cursor++);
    ringIdx.push(group);
  }
  const tris: number[][] = [];
  // 圆心扇
  const first = ringIdx[1];
  for (let i = 0; i < first.length; i++) {
    tris.push([0, first[i], first[(i + 1) % first.length]]);
  }
  // 环与环之间：外环点数常多于内环，取比例取样连三角
  for (let ring = 1; ring < rings; ring++) {
    const inner = ringIdx[ring];
    const outer = ringIdx[ring + 1];
    const ratio = outer.length / inner.length;
    for (let i = 0; i < inner.length; i++) {
      const a = inner[i];
      const b = inner[(i + 1) % inner.length];
      const oStart = Math.floor(i * ratio);
      const oEnd = Math.max(oStart + 1, Math.floor((i + 1) * ratio));
      for (let k = oStart; k < oEnd; k++) {
        const c0 = outer[k % outer.length];
        const c1 = outer[(k + 1) % outer.length];
        // 随机对角，避免所有三角形朝同一方向翻转
        if (rand() > 0.5) {
          tris.push([a, c0, c1]);
          tris.push([a, c1, b]);
        } else {
          tris.push([a, c0, b]);
          tris.push([c0, c1, b]);
        }
      }
    }
  }
  return tris;
}

export function buildTerrain(kind: TerrainId, seed = 11): BuiltTerrain {
  const group = new THREE.Group();
  const c = TERRAIN_COLORS[kind];
  const disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];

  /* ---- 底座：倒角八棱台（沙盘托盘） ---- */
  const baseGeo = new THREE.CylinderGeometry(TERRAIN_RADIUS + 0.55, TERRAIN_RADIUS - 0.4, 1.05, 8, 1);
  const baseMat = new THREE.MeshStandardMaterial({ color: '#3a3126', roughness: 0.9, metalness: 0.1 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = -0.56;
  base.receiveShadow = true;
  group.add(base);
  disposables.push(baseGeo, baseMat);

  const rimGeo = new THREE.TorusGeometry(TERRAIN_RADIUS + 0.05, 0.085, 6, 96);
  const rimMat = new THREE.MeshStandardMaterial({ color: '#8a7550', roughness: 0.35, metalness: 0.85 });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.02;
  group.add(rim);
  disposables.push(rimGeo, rimMat);

  /* ---- 地面：低多边形三角网 ---- */
  const rings = kind === 'sea' ? 9 : 11;
  const innerSegments = kind === 'sea' ? 36 : 44;
  const points = buildPointSet(seed, rings, innerSegments);
  const tris = triangulate(points, rings, innerSegments, seed);

  const heights = points.map((p) => terrainHeight(kind, p.x, p.z, seed));
  const positions = new Float32Array(tris.length * 9);
  const colors = new Float32Array(tris.length * 9);

  const c1 = new THREE.Color(c.ground);
  const c2 = new THREE.Color(c.ground2);
  const water = new THREE.Color(c.water);
  const sand = new THREE.Color('#b9a077');
  const tmp = new THREE.Color();

  for (let t = 0; t < tris.length; t++) {
    const tri = tris[t];
    const yAvg = (heights[tri[0]] + heights[tri[1]] + heights[tri[2]]) / 3;
    const cx = (points[tri[0]].x + points[tri[1]].x + points[tri[2]].x) / 3;
    const cz = (points[tri[0]].z + points[tri[1]].z + points[tri[2]].z) / 3;
    const n = fbm(cx * 0.34 + 11, cz * 0.34 - 4, seed + 5, 3);

    // 逐面上色：低多边形靠“每块一个色”出层次（规则与预览脚本共用 terrainFaceColor）
    const face = terrainFaceColor(kind, yAvg, n);
    tmp.setRGB(face.r, face.g, face.b);

    for (let k = 0; k < 3; k++) {
      const p = points[tri[k]];
      const o = t * 9 + k * 3;
      positions[o] = p.x;
      positions[o + 1] = heights[tri[k]];
      positions[o + 2] = p.z;
      colors[o] = tmp.r;
      colors[o + 1] = tmp.g;
      colors[o + 2] = tmp.b;
    }
  }

  const groundGeo = new THREE.BufferGeometry();
  groundGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  groundGeo.computeVertexNormals();
  // 三角网已经在极坐标里连好，不需要再算索引
  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: kind === 'sea' || kind === 'river' ? 0.72 : 0.94,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  ground.castShadow = true;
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
  // 附加物必须站在地形上，不能浮空也不能陷进山里
  const groundAt = (x: number, z: number) => terrainHeight(kind, x, z, seed);

  const extras = new THREE.Group();
  group.add(extras);

  const addPine = (x: number, z: number, s: number) => {
    const g = new THREE.Group();
    const trunkGeo = new THREE.CylinderGeometry(0.05 * s, 0.075 * s, 0.46 * s, 5);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3a28', roughness: 1 });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.23 * s;
    g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const coneGeo = new THREE.ConeGeometry((0.4 - i * 0.09) * s, 0.56 * s, 6);
      const coneMat = new THREE.MeshStandardMaterial({
        color: i === 0 ? '#4d6b45' : i === 1 ? '#42603d' : '#3a5735',
        roughness: 0.95,
        flatShading: true,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.y = (0.6 + i * 0.28) * s;
      cone.castShadow = true;
      g.add(cone);
      disposables.push(coneGeo, coneMat);
    }
    g.position.set(x, groundAt(x, z) - 0.04, z);
    g.rotation.y = rand() * Math.PI * 2;
    extras.add(g);
    disposables.push(trunkGeo, trunkMat);
  };

  const addRock = (x: number, z: number, s: number) => {
    const geo = new THREE.DodecahedronGeometry(s * 0.3, 0);
    const mat = new THREE.MeshStandardMaterial({ color: c.rock, roughness: 0.96, flatShading: true });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, groundAt(x, z) + s * 0.12, z);
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    m.castShadow = true;
    extras.add(m);
    disposables.push(geo, mat);
  };

  const addWall = (x: number, z: number, w: number, h: number, rot: number) => {
    const geo = new THREE.BoxGeometry(w, h, 0.3);
    const mat = new THREE.MeshStandardMaterial({ color: '#9c917c', roughness: 0.92, flatShading: true });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, groundAt(x, z) + h / 2, z);
    m.rotation.y = rot;
    m.castShadow = true;
    extras.add(m);
    disposables.push(geo, mat);
  };

  /* ---- 水面：一层薄薄的“水膜”，随河床/海岸铺开 ---- */
  let waterMesh: THREE.Mesh | null = null;
  let waterGeo: THREE.BufferGeometry | null = null;
  let baseWaterY: Float32Array | null = null;
  if (kind === 'sea' || kind === 'river') {
    const level = WATER_LEVEL[kind];
    const pts: number[] = [];
    const cols: number[] = [];
    const waterColor = new THREE.Color(c.water);
    const shallow = new THREE.Color('#8fc6cf');
    for (let t = 0; t < tris.length; t++) {
      const tri = tris[t];
      const yAvg = (heights[tri[0]] + heights[tri[1]] + heights[tri[2]]) / 3;
      if (terrainSurface(kind, yAvg) !== 'water') continue;
      const depth = Math.min(1, Math.max(0, (level + 0.06 - yAvg) / 0.6));
      tmp.copy(shallow).lerp(waterColor, Math.min(1, 0.35 + depth * 0.65));
      for (let k = 0; k < 3; k++) {
        const p = points[tri[k]];
        pts.push(p.x, level, p.z);
        cols.push(tmp.r, tmp.g, tmp.b);
      }
    }
    if (pts.length) {
      waterGeo = new THREE.BufferGeometry();
      waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      waterGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      waterGeo.computeVertexNormals();
      const waterMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.82,
        roughness: 0.08,
        metalness: 0.55,
        envMapIntensity: 1.2,
        flatShading: true,
      });
      waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.receiveShadow = true;
      waterMesh.position.y = 0;
      group.add(waterMesh);
      disposables.push(waterGeo, waterMat);
      baseWaterY = Float32Array.from((waterGeo.attributes.position as THREE.BufferAttribute).array as Float32Array);
    }
  }

  /* ---- 附加物布置：只放在水面之上、且不压到中间的卡阵 ---- */
  const placeable = (x: number, z: number, minR: number, maxR: number) => {
    const r = Math.hypot(x, z);
    if (r < minR || r > maxR) return false;
    const y = groundAt(x, z);
    if (kind === 'river' && y < WATER_LEVEL.river + 0.1) return false;
    if (kind === 'sea' && y < WATER_LEVEL.sea + 0.12) return false;
    return true;
  };

  const scatter = (count: number, minR: number, maxR: number, place: (x: number, z: number, s: number) => void, sMin: number, sMax: number) => {
    let placed = 0;
    for (let guard = 0; guard < count * 12 && placed < count; guard++) {
      const a = rand() * Math.PI * 2;
      const r = minR + Math.sqrt(rand()) * (maxR - minR);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!placeable(x, z, minR, maxR)) continue;
      place(x, z, sMin + rand() * (sMax - sMin));
      placed++;
    }
  };

  if (kind === 'ridge') {
    scatter(30, 6.6, 12.4, addPine, 0.75, 1.5);
    scatter(16, 3.4, 12.4, addRock, 0.8, 1.9);
  } else if (kind === 'plain') {
    scatter(20, 6.4, 12.4, addPine, 0.7, 1.35);
    scatter(10, 4.2, 12.2, addRock, 0.7, 1.3);
  } else if (kind === 'desert') {
    scatter(14, 4.2, 12.2, addRock, 1.1, 2.1);
  } else if (kind === 'city') {
    for (let i = 0; i < 4; i++) addWall(-5 + i * 3.3, -3.4, 3.1, 0.55 + i * 0.1, 0);
    for (let i = 0; i < 4; i++) addWall(-5 + i * 3.3, 3.4, 3.1, 0.6 + i * 0.08, 0);
    for (let i = 0; i < 5; i++) {
      addWall(-6.6, -2.6 + i * 1.7, 0.3, 0.8, Math.PI / 2);
      addWall(6.6, -2.6 + i * 1.7, 0.3, 0.8, Math.PI / 2);
    }
    scatter(8, 8.4, 12.2, addPine, 0.7, 1.1);
  } else if (kind === 'river') {
    scatter(16, 6.2, 12.3, addPine, 0.7, 1.3);
    scatter(12, 3.2, 12.2, addRock, 0.7, 1.5);
  } else if (kind === 'sea') {
    scatter(12, 8.6, 12.4, addRock, 0.9, 1.9);
    scatter(6, 10.4, 12.4, addPine, 0.7, 1.1);
  }

  function update(t: number) {
    if (waterGeo && baseWaterY) {
      const p = waterGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = baseWaterY[i * 3];
        const z = baseWaterY[i * 3 + 2];
        // 只做很轻的涌动（在基准水位上加），低多边形水面靠折面反光，不靠位移
        p.setY(i, baseWaterY[i * 3 + 1]
          + Math.sin(x * 0.42 + t * 0.9) * 0.022
          + Math.sin(z * 0.55 - t * 0.7) * 0.016);
      }
      p.needsUpdate = true;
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
  const geo = new THREE.TorusGeometry(TERRAIN_RADIUS + 0.2, 0.022, 4, 160);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35 });
  const ring = new THREE.Mesh(geo, mat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  return { group, update: () => {}, dispose: () => { geo.dispose(); mat.dispose(); } };
}
