/**
 * 「荧光边缘」：卡牌正面外圈的一层霓虹辉光贴图。
 *
 * 做法是**逐像素按到卡牌圆角矩形的距离**算透明度（有向距离场）：
 *   · 卡牌轮廓上最亮（一条细白芯 + 彩色亮边）
 *   · 向外按高斯衰减，到贴图边缘正好归零
 *   · 卡面范围内的像素完全透明
 *
 * 这样辉光是贴着卡牌轮廓的一圈，而不是铺满整张卡的方块背光
 * （那层方块在浅色背景上会显出明显的黄框/浅色矩形）。
 * 用 SDF 而不是多层描边，是因为描边的宽度会被画布边界裁断，
 * 边缘处永远剩一圈生硬的色块。
 *
 * 贴图长宽比与卡面完全一致（四周等宽留出一圈光带），
 * 贴到同比例平面上圆角与光带宽度都不会被拉伸。
 *
 * 同一份代码服务三处：牌库「立体查看」、项目里的 3D 卡牌、离线预览脚本。
 */
import { CARD_ASPECT, CARD_CORNER_RATIO } from '../core/cardMetrics';

/** 光带宽度占卡宽的比例（平面尺寸 = 卡牌 × (1 + 2×BAND)） */
export const GLOW_BAND = 0.05;

/** 画布尺寸：卡面按 cardTexW 宽、等比例高，四周各留一圈光带 */
export function glowCanvasSize(cardTexW = 512) {
  const pad = Math.max(8, Math.round(cardTexW * GLOW_BAND));
  const cardW = cardTexW;
  const cardH = Math.round(cardTexW / CARD_ASPECT);
  return { w: cardW + pad * 2, h: cardH + pad * 2, pad, cardW, cardH };
}

/** 圆角矩形有向距离（>0 在外，<0 在内） */
function roundedRectDistance(x: number, y: number, hw: number, hh: number, r: number) {
  const qx = Math.abs(x) - (hw - r);
  const qy = Math.abs(y) - (hh - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

/** 六位色 → [r,g,b] */
function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const v = parseInt(n || 'ffffff', 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/**
 * 画一张「卡牌轮廓 + 向外荧光边带」的贴图（卡面范围内与贴图边缘都完全透明）。
 * 返回前会把像素直接写进画布，调用方不需要再合成。
 *
 * 当 `flowPhase` 在 [0,1] 之间给出时，会在轮廓上叠加一段随相位移动的亮带——
 * 这就是「边缘流光」：一道光沿卡牌圆角矩形的周边一圈一圈地流动，而不会
 * 铺成一块死气沉沉的背光方块。
 */
export function drawGlowEdge(
  ctx: CanvasRenderingContext2D,
  color: string,
  cardTexW = 512,
  cornerRatio = CARD_CORNER_RATIO,
  flowPhase?: number,
): void {
  const { w, h, pad, cardW, cardH } = glowCanvasSize(cardTexW);
  const image = ctx.createImageData(w, h);
  const data = image.data;
  const [cr, cg, cb] = rgb(color);
  const hw = cardW / 2;
  const hh = cardH / 2;
  const r = Math.min(hw, hh, cardW * cornerRatio);
  const band = pad;                      // 可用光带宽度
  const sigma = band * 0.42;             // 高斯衰减尺度
  const cx = w / 2;
  const cy = h / 2;
  // 流光：相位 0~1 映射到圆周角 -PI~PI，亮带半宽约 0.75 弧度
  const flow = flowPhase != null ? ((flowPhase % 1 + 1) % 1) * 2 * Math.PI - Math.PI : null;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = roundedRectDistance(dx, dy, hw, hh, r);
      const i = (y * w + x) * 4;
      if (d <= 0) continue; // 卡面范围内不画（否则就是「铺满整张卡的背光」）
      // 到贴图边缘的距离：保证最外圈 alpha = 0，不出现硬边方框
      const edgeFade = Math.min(1, (band - d) / (band * 0.55));
      if (edgeFade <= 0) continue;
      // 高斯光晕 + 贴边的一道亮芯
      const halo = Math.exp(-((d / sigma) ** 2)) * 0.55;
      const coreBase = Math.exp(-((d / (band * 0.16)) ** 2)) * 0.95;
      let core = coreBase;
      // 流光亮段：只在轮廓外侧（d>0）且贴近边缘的地方才生效，沿圆周角扫过
      if (flow != null && d < band * 0.9) {
        const angle = Math.atan2(dy, dx); // -PI ~ PI
        let diff = angle - flow;
        diff = ((diff + Math.PI) % (2 * Math.PI)) - Math.PI; // 规整到 -PI ~ PI
        const sweep = Math.exp(-(diff * diff) / (2 * 0.75 * 0.75)); // 亮段，中心最亮
        core = Math.min(1, coreBase * (1 + sweep * 1.6));
      }
      const a = Math.min(1, (halo + core) * edgeFade);
      if (a <= 0.002) continue;
      // 亮芯偏白，外圈是荧光色
      const white = Math.min(1, Math.exp(-((d / (band * 0.12)) ** 2)) * 0.75);
      data[i] = Math.round(cr + (255 - cr) * white);
      data[i + 1] = Math.round(cg + (255 - cg) * white);
      data[i + 2] = Math.round(cb + (255 - cb) * white);
      data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** 生成一张可直接给 THREE.CanvasTexture 用的辉光画布（浏览器环境） */
export function makeGlowCanvas(
  color: string,
  cardTexW = 512,
  cornerRatio = CARD_CORNER_RATIO,
  flowPhase?: number,
): HTMLCanvasElement {
  const { w, h } = glowCanvasSize(cardTexW);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) drawGlowEdge(ctx, color, cardTexW, cornerRatio, flowPhase);
  return canvas;
}
