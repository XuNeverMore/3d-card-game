/**
 * 卡面绘制（新样式）：**主体是一整张图**，边框作为独立的一层**盖在上面**，
 * 边框上只放"名字"，简介收进一个说明图标 ⓘ —— 点它才会运镜放大到屏幕左侧看详情。
 *
 * 这样卡片本身只剩三件事：一张图、一个名字、一个可以问"他是谁"的按钮。
 * 信息密度降下来，画面才像一张牌而不是一张表格。
 *
 * 本模块只负责"往 ctx 上画"，不碰 DOM 也不碰 Node 专有 API，
 * 所以浏览器（src/three/cardTexture.ts）与服务端（lib/card-render.mjs）共用同一份代码。
 */

export interface CardLike {
  id: string;
  name: string;
  kind: string;
  subtitle?: string;
  era?: string;
  summary?: string;
  details?: string;
  tags?: string[];
  caption?: string;
  color?: string;
  portrait?: string;
  stats?: { label: string; value: string }[];
}

export interface CardArtOptions {
  /** 卡面宽度（像素）。高度按 3:4.2 推导 */
  width?: number;
  palette?: string;
  /** 传入图片时用它当主视觉；否则用程序化水墨 */
  image?: unknown | null;
  /** 是否画说明图标（默认画） */
  showInfoIcon?: boolean;
  /** 说明图标的高亮程度 0..1（讲解中会亮起来） */
  infoGlow?: number;
  /** 0..1：说明图标被按下的瞬间（做一次扩散反馈） */
  infoPress?: number;
}

export const CARD_RATIO = 3 / 4.2;
/** 纹理尺寸（卡面贴图） */
export const TEX_W = 1024;
export const TEX_H = Math.round(1024 / CARD_RATIO);

/** 卡面尺寸：宽固定，高按比例 */
export function cardSize(width = 1024) {
  return { w: width, h: Math.round(width / CARD_RATIO) };
}

const KIND_TINT: Record<string, [string, string]> = {
  person: ['#7c5138', '#22150e'],
  event: ['#9c3f2c', '#25110c'],
  place: ['#3f6152', '#101d18'],
  faction: ['#39485d', '#0f151d'],
  artifact: ['#7d6c3c', '#221c10'],
  concept: ['#5f506f', '#181322'],
};

const PALETTE_TINT: Record<string, [string, string]> = {
  ink: ['#2a2a2f', '#0e0e12'],
  ember: ['#4e2718', '#180b07'],
  jade: ['#1e3b33', '#081512'],
  gold: ['#43351a', '#150f06'],
  slate: ['#27303c', '#0b0e13'],
  violet: ['#302840', '#100c17'],
};

/* --------------------------------- 工具 --------------------------------- */

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shade(hex: string, amt: number) {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const num = parseInt(n || '888888', 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const mix = (c: number) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

export function roundRect(ctx: any, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * 反向圆角矩形（逆时针）。
 * 与 roundRect() 一起构成「环」的两条子路径：外圈顺时针 + 内圈逆时针，
 * 用默认的 nonzero 填充规则就能镂空出边框带。
 *
 * 不要依赖 fill('evenodd')：@napi-rs/canvas 对 arcTo 组成的子路径不按这个规则挖洞，
 * 结果会把整张卡糊成一块（踩过一次）。
 */
export function roundRectReverse(ctx: any, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x, y, x, y + h, rr);
  ctx.arcTo(x, y + h, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x + w, y, rr);
  ctx.arcTo(x + w, y, x, y, rr);
  ctx.closePath();
}

/** 中文按字断行 */
export function wrapLines(ctx: any, text: string, maxW: number, maxLines = 99): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') {
      out.push(line);
      line = '';
      continue;
    }
    if (ctx.measureText(line + ch).width > maxW && line) {
      out.push(line);
      line = ch;
      if (out.length >= maxLines) return out;
    } else {
      line += ch;
    }
  }
  if (line && out.length < maxLines) out.push(line);
  return out;
}

function fillTracked(ctx: any, text: string, cx: number, y: number, tracking: number) {
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, chars.length - 1);
  let x = cx - total / 2;
  const align = ctx.textAlign;
  ctx.textAlign = 'left';
  chars.forEach((c, i) => {
    ctx.fillText(c, x, y);
    x += widths[i] + tracking;
  });
  ctx.textAlign = align;
}

/* ------------------------------- 主绘制 ------------------------------- */

/**
 * 画一张卡（正面）：底图 → 压暗 → 边框（盖在上面）→ 名字 → 说明图标
 * 注意绘制顺序：边框是**最后**盖上去的一层，这也是"边框盖在图片上"的字面实现。
 */
export function drawCard(
  ctx: any,
  card: CardLike,
  opts: CardArtOptions = {},
  fonts?: { serif: string; sans: string },
  /** 预加载好的主视觉图片（Node 端传入 @napi-rs/canvas 的 Image） */
  image?: unknown,
) {
  const { w: W, h: H } = cardSize(opts.width ?? 1024);
  const serif = fonts?.serif ?? '"Noto Serif SC", "Songti SC", serif';
  const sans = fonts?.sans ?? '"Noto Sans SC", "PingFang SC", sans-serif';
  const rand = rng(hash(card.id + card.name));
  const palette = opts.palette ?? 'ink';
  const [kindA, kindB] = card.color ? [card.color, shade(card.color, -0.62)] : KIND_TINT[card.kind] ?? KIND_TINT.person;
  const [palA, palB] = PALETTE_TINT[palette] ?? PALETTE_TINT.ink;

  ctx.clearRect(0, 0, W, H);

  // 透明区之外先铺底，避免 PNG 边缘出现黑洞
  ctx.fillStyle = '#0a0908';
  roundRect(ctx, 0, 0, W, H, W * 0.045);
  ctx.fill();

  /* ---------------- 1. 主体：整张图 ---------------- */

  const artX = 0;
  const artY = 0;
  const artW = W;
  const artH = H;

  ctx.save();
  roundRect(ctx, artX, artY, artW, artH, W * 0.045);
  ctx.clip();

  const bg = ctx.createLinearGradient(0, 0, artW * 0.7, artH);
  bg.addColorStop(0, palA);
  bg.addColorStop(0.5, kindB);
  bg.addColorStop(1, palB);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, artW, artH);

  const img = (image ?? opts.image) as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | null | undefined;
  const iw = Number(img?.naturalWidth ?? img?.width ?? 0);
  const ih = Number(img?.naturalHeight ?? img?.height ?? 0);
  if (img && iw > 0 && ih > 0) {
    // cover：图片铺满整张卡（这就是"主体是图片"）
    const scale = Math.max(artW / iw, artH / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img as never, (artW - dw) / 2, (artH - dh) / 2, dw, dh);
  } else {
    drawInkScene(ctx, card, kindA, rand, artW, artH, serif);
    if (typeof process !== 'undefined' && process.env?.CARD_DEBUG) {
      const d = ctx.getImageData(artW / 2, artH * 0.3, 1, 1).data;
      console.log('[dbg] after ink', Array.from(d));
    }
  }

  // 底部压暗：只压最后一段，给名字和图标留可读的暗底（压太狠整张卡就黑了）
  const bottomShade = ctx.createLinearGradient(0, artH * 0.55, 0, artH);
  bottomShade.addColorStop(0, 'rgba(8,6,4,0)');
  bottomShade.addColorStop(0.5, 'rgba(8,6,4,.42)');
  bottomShade.addColorStop(1, 'rgba(8,6,4,.86)');
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, artH * 0.55, artW, artH * 0.45);

  // 顶部压暗：给类型角标留位置
  const topShade = ctx.createLinearGradient(0, 0, 0, artH * 0.3);
  topShade.addColorStop(0, 'rgba(8,6,4,.62)');
  topShade.addColorStop(1, 'rgba(8,6,4,0)');
  ctx.fillStyle = topShade;
  ctx.fillRect(0, 0, artW, artH * 0.3);

  // 暗角：只压四边，中间留亮 —— 主视觉得先看得见，才谈得上"主体是图片"
  const vig = ctx.createRadialGradient(artW / 2, artH * 0.42, artH * 0.3, artW / 2, artH * 0.5, artH * 0.86);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.75, 'rgba(0,0,0,.14)');
  vig.addColorStop(1, 'rgba(0,0,0,.46)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, artW, artH);
  ctx.restore();

  /* ---------------- 2. 边框：盖在图片上的一层 ---------------- */

  drawFrame(ctx, W, H, kindA, rand);

  /* ---------------- 3. 名字（在边框的下半部） ---------------- */

  const nameBandY = H * 0.845;
  const nameBandH = H * 0.115;

  // 名牌底：半透明深色 + 金色描边，像贴在边框上的铜牌。
  // 宽度只占到 80%：右边要留给 ⓘ，两者不要叠在一起。
  const plateX = W * 0.1;
  const plateW = W * 0.68;
  roundRect(ctx, plateX, nameBandY, plateW, nameBandH, nameBandH * 0.24);
  const plate = ctx.createLinearGradient(0, nameBandY, 0, nameBandY + nameBandH);
  plate.addColorStop(0, 'rgba(22,17,12,.88)');
  plate.addColorStop(0.5, 'rgba(38,29,19,.92)');
  plate.addColorStop(1, 'rgba(16,12,9,.9)');
  ctx.fillStyle = plate;
  ctx.fill();
  ctx.strokeStyle = 'rgba(214,180,120,.6)';
  ctx.lineWidth = Math.max(1, W * 0.0028);
  ctx.stroke();

  // 名牌两侧的小菱形装饰
  ctx.fillStyle = 'rgba(226,196,138,.75)';
  for (const sx of [plateX, plateX + plateW]) {
    ctx.save();
    ctx.translate(sx, nameBandY + nameBandH / 2);
    ctx.rotate(Math.PI / 4);
    const d = W * 0.008;
    ctx.fillRect(-d / 2, -d / 2, d, d);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const plateCx = plateX + plateW / 2;
  let nameSize = Math.round(W * 0.095);
  ctx.font = `700 ${nameSize}px ${serif}`;
  while (ctx.measureText(card.name).width > plateW * 0.82 && nameSize > W * 0.034) {
    nameSize -= 2;
    ctx.font = `700 ${nameSize}px ${serif}`;
  }
  ctx.fillStyle = '#f6eeda';
  ctx.shadowColor = 'rgba(0,0,0,.85)';
  ctx.shadowBlur = W * 0.016;
  fillTracked(ctx, card.name, plateCx, nameBandY + nameBandH * (card.subtitle ? 0.38 : 0.52), nameSize * 0.08);
  ctx.shadowBlur = 0;

  if (card.subtitle) {
    // 副标题也要放进名牌里：太长就缩字号 / 截断，别压到右边的 ⓘ 上
    let subSize = Math.round(W * 0.03);
    const subText = card.subtitle.length > 22 ? `${card.subtitle.slice(0, 21)}…` : card.subtitle;
    ctx.font = `400 ${subSize}px ${sans}`;
    while (ctx.measureText(subText).width + W * 0.004 * subText.length > plateW * 0.86 && subSize > W * 0.019) {
      subSize -= 1;
      ctx.font = `400 ${subSize}px ${sans}`;
    }
    ctx.fillStyle = 'rgba(238,226,200,.78)';
    fillTracked(ctx, subText, plateCx, nameBandY + nameBandH * 0.76, W * 0.004);
  }

  /* ---------------- 4. 角标与印章（都在边框层上） ---------------- */

  // 类型角标（左上）
  const gemR = W * 0.058;
  const gemX = W * 0.115;
  const gemY = H * 0.055;
  const gem = ctx.createRadialGradient(gemX - gemR * 0.3, gemY - gemR * 0.35, gemR * 0.1, gemX, gemY, gemR);
  gem.addColorStop(0, '#f3e6c8');
  gem.addColorStop(0.55, shade(kindA, 0.22));
  gem.addColorStop(1, shade(kindA, -0.5));
  ctx.beginPath();
  ctx.arc(gemX, gemY, gemR, 0, Math.PI * 2);
  ctx.fillStyle = gem;
  ctx.fill();
  ctx.strokeStyle = 'rgba(226,196,138,.85)';
  ctx.lineWidth = Math.max(1.5, W * 0.0035);
  ctx.stroke();
  ctx.fillStyle = '#2a2015';
  ctx.font = `700 ${Math.round(gemR * 0.86)}px ${serif}`;
  ctx.fillText(KIND_GLYPH[card.kind] ?? '史', gemX, gemY + gemR * 0.06);

  // 年代印章（右上）
  if (card.era) {
    const sealW = W * 0.34;
    const sealH = H * 0.042;
    const sx = W * 0.86 - sealW;
    const sy = H * 0.036;
    roundRect(ctx, sx, sy, sealW, sealH, sealH * 0.2);
    ctx.fillStyle = 'rgba(18,13,9,.6)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(226,196,138,.4)';
    ctx.lineWidth = Math.max(1, W * 0.0018);
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,226,196,.86)';
    ctx.font = `400 ${Math.round(sealH * 0.48)}px ${sans}`;
    ctx.textAlign = 'center';
    ctx.fillText(card.era.length > 13 ? `${card.era.slice(0, 12)}…` : card.era, sx + sealW / 2, sy + sealH * 0.55);
  }

  /* ---------------- 5. 说明图标 ⓘ（简介的入口） ---------------- */

  if (opts.showInfoIcon !== false) {
    // 默认带一点柔光：ⓘ 是简介的唯一入口，缩略图和远景里也得一眼看见
    const infoGlow = Math.max(0, Math.min(1, opts.infoGlow ?? 0.22));
    const ir = W * 0.062;
    const ix = W * 0.86;
    const iy = H * 0.845 + H * 0.0575;

    // 外发光
    if (infoGlow > 0.01) {
      const glow = ctx.createRadialGradient(ix, iy, ir * 0.85, ix, iy, ir * 2.1);
      glow.addColorStop(0, `rgba(240,206,140,${0.42 * infoGlow})`);
      glow.addColorStop(1, 'rgba(240,206,140,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(ix - ir * 2.1, iy - ir * 2.1, ir * 4.2, ir * 4.2);
    }

    const disc = ctx.createRadialGradient(ix - ir * 0.3, iy - ir * 0.35, ir * 0.15, ix, iy, ir);
    disc.addColorStop(0, '#f6ead0');
    disc.addColorStop(0.7, '#d9bd88');
    disc.addColorStop(1, '#9c7c48');
    ctx.beginPath();
    ctx.arc(ix, iy, ir, 0, Math.PI * 2);
    ctx.fillStyle = disc;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,22,14,.55)';
    ctx.lineWidth = Math.max(1, W * 0.002);
    ctx.stroke();

    // 用路径画 ⓘ，避免依赖字体里有没有这个字形
    ctx.fillStyle = '#2a2015';
    const dotR = ir * 0.13;
    ctx.beginPath();
    ctx.arc(ix, iy - ir * 0.4, dotR, 0, Math.PI * 2);
    ctx.fill();
    roundRect(ctx, ix - ir * 0.11, iy - ir * 0.1, ir * 0.22, ir * 0.56, ir * 0.11);
    ctx.fill();

    // 按下反馈：一圈向外扩散的描边
    const press = Math.max(0, Math.min(1, opts.infoPress ?? 0));
    if (press > 0.01 && press < 0.999) {
      ctx.beginPath();
      ctx.arc(ix, iy, ir * (1 + press * 1.6), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(240,206,140,${(1 - press) * 0.75})`;
      ctx.lineWidth = Math.max(1.5, W * 0.004);
      ctx.stroke();
    }
  }

  // 高光
  const gloss = ctx.createLinearGradient(0, 0, W * 0.65, H * 0.45);
  gloss.addColorStop(0, 'rgba(255,255,255,.09)');
  gloss.addColorStop(0.4, 'rgba(255,255,255,0)');
  ctx.save();
  roundRect(ctx, 0, 0, W, H, W * 0.045);
  ctx.clip();
  ctx.fillStyle = gloss;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

const KIND_GLYPH: Record<string, string> = {
  person: '侠', event: '变', place: '境', faction: '旗', artifact: '器', concept: '势',
};

/** 边框：石质 + 金线 + 四角花饰，画在最上层 */
function drawFrame(ctx: any, W: number, H: number, kindA: string, rand: () => number) {
  const bw = Math.max(6, W * 0.028); // 边框厚度
  const r = W * 0.045;

  ctx.save();
  roundRect(ctx, 0, 0, W, H, r);
  ctx.clip();

  // 四条边：从外侧的深色到内侧的金属
  const edge = ctx.createLinearGradient(0, 0, W, H);
  edge.addColorStop(0, shade(kindA, -0.62));
  edge.addColorStop(0.28, '#241d15');
  edge.addColorStop(0.55, shade(kindA, 0.1));
  edge.addColorStop(0.8, '#1d1710');
  edge.addColorStop(1, shade(kindA, -0.5));

  // 外圈实心带：外轮廓顺时针 + 内轮廓逆时针 → 中间自然镂空
  ctx.beginPath();
  roundRect(ctx, 0, 0, W, H, r);
  roundRectReverse(ctx, bw, bw, W - bw * 2, H - bw * 2, r * 0.8);
  ctx.fillStyle = edge;
  ctx.fill();

  // 金属颗粒
  for (let i = 0; i < 900; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const inside = x < bw || y < bw || x > W - bw || y > H - bw;
    if (!inside) continue;
    ctx.fillStyle = `rgba(${210 + rand() * 45},${188 + rand() * 40},${146 + rand() * 35},${rand() * 0.07})`;
    ctx.fillRect(x, y, W * 0.002, W * 0.002);
  }

  ctx.restore();

  // 金色描边：外沿 + 内沿
  roundRect(ctx, W * 0.012, W * 0.012, W * 0.976, H - W * 0.024, r * 0.9);
  ctx.strokeStyle = 'rgba(214,180,120,.42)';
  ctx.lineWidth = Math.max(1.5, W * 0.0035);
  ctx.stroke();

  roundRect(ctx, bw, bw, W - bw * 2, H - bw * 2, r * 0.8);
  ctx.strokeStyle = 'rgba(232,201,138,.65)';
  ctx.lineWidth = Math.max(2, W * 0.0045);
  ctx.stroke();

  // 内沿再压一道细线，增加"框套框"的层次
  roundRect(ctx, bw * 1.9, bw * 1.9, W - bw * 3.8, H - bw * 3.8, r * 0.7);
  ctx.strokeStyle = 'rgba(30,23,16,.55)';
  ctx.lineWidth = Math.max(1, W * 0.002);
  ctx.stroke();

  // 四角花饰
  const corner = W * 0.075;
  const arms: [number, number, number, number][] = [
    [0, 0, 1, 1],
    [W, 0, -1, 1],
    [0, H, 1, -1],
    [W, H, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of arms) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    ctx.strokeStyle = 'rgba(226,196,138,.75)';
    ctx.lineWidth = Math.max(1.5, W * 0.0032);
    ctx.beginPath();
    ctx.moveTo(corner * 0.25, corner * 0.62);
    ctx.quadraticCurveTo(corner * 0.3, corner * 0.3, corner * 0.62, corner * 0.25);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(corner * 0.5, corner * 0.5);
    ctx.lineTo(corner * 0.9, corner * 0.36);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(corner * 0.32, corner * 0.32, W * 0.008, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(226,196,138,.8)';
    ctx.fill();
    ctx.restore();
  }
}

/**
 * 没有图片时的程序化主视觉：一张「画」出来的水墨山水。
 *
 * 卡片主体必须是图片 —— 没有立绘时不能留一块空渐变，所以这里按远近三层山、
 * 雾带、水面、宣纸颗粒，加上一枚很淡的大字水印，画出一张能当主视觉用的画面。
 */
export function drawInkScene(ctx: any, card: CardLike, color: string, rand: () => number, w: number, h: number, serif: string) {
  // 1. 天空：宣纸色的亮部，往地平线压暖。必须够亮 —— 卡面下半部还会再压暗一次。
  const sky = ctx.createLinearGradient(0, 0, w * 0.3, h * 0.95);
  sky.addColorStop(0, shade(color, 0.78));
  sky.addColorStop(0.3, shade(color, 0.6));
  sky.addColorStop(0.6, shade(color, 0.36));
  sky.addColorStop(1, shade(color, 0.1));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 2. 一轮淡日 + 光晕
  const sunX = w * (0.18 + rand() * 0.12);
  const sunY = h * (0.17 + rand() * 0.06);
  const sunR = w * 0.1;
  const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.6, sunX, sunY, sunR * 4);
  halo.addColorStop(0, 'rgba(255,251,240,.5)');
  halo.addColorStop(1, 'rgba(255,251,240,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR * 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,252,244,.8)';
  ctx.fill();

  // 3. 云气（比天空更亮的横向雾团，给画面空气感）
  for (let i = 0; i < 6; i++) {
    const cx = rand() * w;
    const cy = h * (0.1 + rand() * 0.42);
    const r = w * (0.24 + rand() * 0.32);
    const g2 = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g2.addColorStop(0, `rgba(255,252,246,${0.18 + rand() * 0.14})`);
    g2.addColorStop(1, 'rgba(255,252,246,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // 4. 三重山：越近越暗、越高；山脊用二次曲线画，避免一堆三角形
  const ridge = (baseY: number, amp: number, alpha: number, dark: number, seed: number) => {
    const pts: [number, number][] = [];
    const steps = 9;
    for (let i = 0; i <= steps; i++) {
      const x = (-0.08 + (i / steps) * 1.16) * w;
      const noise =
        Math.sin(i * 1.7 + seed) * 0.34 +
        Math.sin(i * 0.53 + seed * 2.3) * 0.5 +
        (rand() - 0.5) * 0.28;
      const y = baseY - (0.45 + noise) * amp;
      pts.push([x, y]);
    }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], h);
    ctx.lineTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [px, py] = pts[i - 1];
      const [cx0, cy0] = pts[i];
      const mx = (px + cx0) / 2;
      const my = (py + cy0) / 2;
      ctx.quadraticCurveTo(px, py, mx, my);
      if (i === pts.length - 1) ctx.quadraticCurveTo(cx0, cy0, cx0, cy0);
    }
    ctx.lineTo(w * 1.08, h);
    ctx.closePath();
    const g3 = ctx.createLinearGradient(0, baseY - amp, 0, h);
    g3.addColorStop(0, shade(color, dark + 0.12));
    g3.addColorStop(0.42, shade(color, dark - 0.14));
    g3.addColorStop(1, shade(color, dark - 0.38));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g3;
    ctx.fill();
    ctx.globalAlpha = 1;
    return pts;
  };

  // 远山
  ridge(h * 0.5, h * 0.16, 0.55, -0.24, 1.1);
  // 层间雾
  const mist1 = ctx.createLinearGradient(0, h * 0.46, 0, h * 0.66);
  mist1.addColorStop(0, 'rgba(248,244,236,0)');
  mist1.addColorStop(0.55, 'rgba(248,244,236,.34)');
  mist1.addColorStop(1, 'rgba(248,244,236,0)');
  ctx.fillStyle = mist1;
  ctx.fillRect(0, h * 0.46, w, h * 0.22);

  // 中山
  const mid = ridge(h * 0.63, h * 0.14, 0.82, -0.45, 3.4);
  // 山脊高光：一道淡金的亮线
  ctx.beginPath();
  ctx.moveTo(mid[0][0], mid[0][1]);
  for (let i = 1; i < mid.length; i++) {
    const [px, py] = mid[i - 1];
    const [cx0, cy0] = mid[i];
    ctx.quadraticCurveTo(px, py, (px + cx0) / 2, (py + cy0) / 2);
  }
  ctx.strokeStyle = 'rgba(255,250,236,.35)';
  ctx.lineWidth = Math.max(1, w * 0.0018);
  ctx.stroke();

  // 近山（更暗，几乎剪影）
  ridge(h * 0.78, h * 0.1, 0.95, -0.62, 5.8);

  // 5. 水面：下半部的横向波纹
  const water = ctx.createLinearGradient(0, h * 0.78, 0, h);
  water.addColorStop(0, 'rgba(10,8,6,0)');
  water.addColorStop(1, 'rgba(8,6,5,.62)');
  ctx.fillStyle = water;
  ctx.fillRect(0, h * 0.78, w, h * 0.22);
  ctx.strokeStyle = 'rgba(252,246,232,.12)';
  ctx.lineWidth = Math.max(1, w * 0.0014);
  for (let i = 0; i < 26; i++) {
    const y = h * (0.8 + rand() * 0.19);
    const x0 = rand() * w * 0.7;
    const len = w * (0.1 + rand() * 0.36);
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo(x0 + len * 0.5, y - h * 0.004, x0 + len, y);
    ctx.stroke();
  }

  // 6. 大字水印：没有立绘的卡，靠这一笔认出是谁（只用填充，不做描边）
  const glyph = card.name.slice(0, 1);
  const cx = w * 0.5;
  const cy = h * 0.4;
  const size = Math.min(w, h) * 0.6;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(size)}px ${serif}`;
  // 用浓墨而不是白字：白字压在亮天空上会变成一块方方的色块，像残留的矩形
  ctx.globalAlpha = 0.13;
  ctx.fillStyle = shade(color, -0.78);
  ctx.fillText(glyph, cx, cy);
  ctx.restore();

  // 7. 朱砂小印：压在山脊与水面之间
  const sealSize = w * 0.078;
  const sx = cx + w * 0.2;
  const sy = h * 0.72;
  ctx.save();
  ctx.globalAlpha = 0.62;
  ctx.strokeStyle = 'rgba(176,72,50,.95)';
  ctx.lineWidth = Math.max(1.5, w * 0.003);
  roundRect(ctx, sx, sy, sealSize, sealSize, sealSize * 0.12);
  ctx.stroke();
  ctx.fillStyle = 'rgba(176,72,50,.95)';
  ctx.font = `700 ${Math.round(sealSize * 0.52)}px ${serif}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('史', sx + sealSize / 2, sy + sealSize * 0.54);
  ctx.restore();

  // 8. 宣纸颗粒
  const grain = Math.round((w * h) / 1600);
  for (let i = 0; i < grain; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle = rand() > 0.5
      ? `rgba(255,250,238,${rand() * 0.05})`
      : `rgba(10,8,6,${rand() * 0.05})`;
    ctx.fillRect(x, y, 1 + rand() * 1.5, 1 + rand() * 1.5);
  }
}

/* ------------------------------- 卡背 ------------------------------- */

export function drawBack(ctx: any, W = 1024, H = 1434, palette = 'ink') {
  const [a, b] = PALETTE_TINT[palette] ?? PALETTE_TINT.ink;
  const rand = rng(97);
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, a);
  g.addColorStop(0.5, b);
  g.addColorStop(1, '#0a0908');
  roundRect(ctx, 0, 0, W, H, W * 0.045);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  roundRect(ctx, 0, 0, W, H, W * 0.045);
  ctx.clip();
  ctx.strokeStyle = 'rgba(226,196,138,.12)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 90; i++) {
    ctx.beginPath();
    const a1 = rand() * Math.PI * 2;
    const r1 = W * 0.1 + rand() * W * 0.45;
    ctx.arc(W / 2, H / 2, r1, a1, a1 + 0.4 + rand());
    ctx.stroke();
  }
  ctx.restore();

  drawFrame(ctx, W, H, a, rand);
}
