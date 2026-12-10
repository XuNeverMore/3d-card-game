export interface IcePoint { x: number; y: number }
export interface IceFragment { center: IcePoint; polygon: IcePoint[] }

/** 用半平面裁剪得到完整覆盖卡面的 Voronoi 多边形，保留卡面全局坐标供 UV 使用。 */
export function makeIceFragments(): IceFragment[] {
  let seed = 20261211;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const sites: IcePoint[] = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 6; col++) {
      sites.push({ x: -1 + (col + 0.15 + rand() * 0.7) / 3, y: -1.5 + (row + 0.15 + rand() * 0.7) * 3 / 8 });
    }
  }
  return sites.map((site) => {
    let polygon: IcePoint[] = [{ x: -1, y: -1.5 }, { x: 1, y: -1.5 }, { x: 1, y: 1.5 }, { x: -1, y: 1.5 }];
    for (const other of sites) {
      if (other === site) continue;
      const nx = other.x - site.x;
      const ny = other.y - site.y;
      const limit = (other.x ** 2 + other.y ** 2 - site.x ** 2 - site.y ** 2) / 2;
      const clipped: IcePoint[] = [];
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const da = a.x * nx + a.y * ny - limit;
        const db = b.x * nx + b.y * ny - limit;
        if (da <= 0) clipped.push(a);
        if ((da <= 0) !== (db <= 0)) {
          const t = da / (da - db);
          clipped.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
      }
      polygon = clipped;
    }
    const center = polygon.reduce((sum, point) => ({ x: sum.x + point.x / polygon.length, y: sum.y + point.y / polygon.length }), { x: 0, y: 0 });
    return { center, polygon };
  });
}
