/**
 * 卡牌排列布局内核（Layout Kernel）
 *
 * 纯函数、无 React、无 Node 依赖：浏览器、导出脚本、外部接口（阶段 3）共用同一份实现。
 * 只输出**世界坐标位姿**，不关心 2D 正交还是 3D 透视——模式差异由调用方算好 `frame` 传进来。
 *
 * 设计约束（见 docs/卡牌排列布局设计与接口方案.md）：
 *   · 参数在「基准画幅」下等于世界单位（16:9 / fov 33.7 / margin 0.94 = REF_FRAME）；
 *     换画幅时按 safe 半宽半高比例缩放，所以 9:16 不会出框。
 *   · 布局只决定相对位置，`fit` 决定整体多大；`spacing` 在两者之间缩放相对偏移。
 *   · 叠压类布局的 z 必须与显示序号同向（单调），否则会穿模；`spacing` 不改变 z。
 */

import { CARD_WORLD_H, CARD_WORLD_W } from './cardMetrics';
import { seeded } from './random';

/* --------------------------------- 类型 --------------------------------- */

export type LayoutId =
  | 'grid' | 'list' | 'fan' | 'arc' | 'ring' | 'stack' | 'scatter' | 'hero'
  | 'masonry' | 'stagger' | 'vee' | 'hand' | 'coverflow' | 'spiral' | 'versus' | 'timeline';
export type LayoutOrder = 'stage' | 'x' | 'id';
export type FitMode = 'contain' | 'fixed' | 'fill';

/** 六族（设计文档 §4.1）；外部接口的 family 字段用它，不另维护一份目录 */
export const LAYOUT_FAMILIES = {
  array: '规整阵列', arc: '弧线', ring: '环形', stack: '堆叠', narrative: '叙事', random: '随机',
} as const;
export type LayoutFamily = keyof typeof LAYOUT_FAMILIES;
export const LAYOUT_FAMILY_BY_ID: Record<LayoutId, LayoutFamily> = {
  grid: 'array', list: 'array', masonry: 'array', stagger: 'array', vee: 'array',
  fan: 'arc', arc: 'arc', hand: 'arc', coverflow: 'arc',
  ring: 'ring', spiral: 'ring',
  stack: 'stack',
  hero: 'narrative', versus: 'narrative', timeline: 'narrative',
  scatter: 'random',
};

/** 白名单生成器：内置 P0 八种 + 后续 P1/P2 + explicit（见设计文档 §7.1） */
export const LAYOUT_BUILDERS = [
  'grid', 'list', 'fan', 'arc', 'ring', 'stack', 'scatter', 'hero',
  'masonry', 'stagger', 'vee', 'hand', 'coverflow', 'spiral',
  'versus', 'timeline', 'carousel', 'helix', 'split', 'burst', 'explicit',
] as const;
export type LayoutBuilder = typeof LAYOUT_BUILDERS[number];
export const LAYOUT_ORDERS = ['stage', 'x', 'id'] as const;

export type LayoutParams = Record<string, number | boolean | string | null | undefined>;
export type LayoutParamValue = number | boolean | string | null;

export interface LayoutFrame {
  /** 安全框半宽（世界单位，已含 margin） */
  safeHalfW: number;
  /** 安全框半高 */
  safeHalfH: number;
  cardW: number;
  cardH: number;
  aspect: number;
  /** 安全框系数（0.94）：`framing` 是相对安全框的，乘上它才等于旧的「出框比」 */
  margin: number;
}

export interface LayoutPose {
  x: number; y: number; z: number;
  rx: number; ry: number; rz: number;
  s: number; o: number;
}

export type LayoutWarningCode = 'count' | 'overlap' | 'framing' | 'param';

export interface LayoutWarning {
  code: LayoutWarningCode;
  message: string;
}

export interface LayoutParamSpec {
  key: string;
  label: string;
  kind: 'number' | 'boolean' | 'select';
  min?: number;
  max?: number;
  step?: number;
  rangeMax?: number;
  unit?: '世界' | '倍' | '度' | 'rad' | '比例' | '个' | '圈';
  options?: Record<string, string>;
  default: LayoutParamValue;
  hint?: string;
}

interface BuildContext {
  n: number;
  /** 数值参数（已收敛到 min/max） */
  p: Record<string, number>;
  /** 枚举参数（值已校验在 options 内） */
  sel: Record<string, string>;
  /** 布尔参数 */
  flag: Record<string, boolean>;
  frame: LayoutFrame;
  center: [number, number];
  s: number;
}

export interface LayoutDefinition {
  id: LayoutId;
  name: string;
  group: string;
  hint: string;
  /** 默认显示顺序：谁占第几位 */
  order: LayoutOrder;
  /** fit=fixed 时的卡牌缩放 */
  baseScale: number;
  /** 超过该卡数给警告 */
  maxCount?: number;
  params: LayoutParamSpec[];
  /** 返回 n 个位姿（绝对坐标，含 center），s 已含在位姿里 */
  build: (ctx: BuildContext) => LayoutPose[];
}

export interface LayoutResolution {
  placements: LayoutPose[];
  /** 最终生效的卡牌缩放 */
  s: number;
  /** 整组取景比（相对安全框；>1 表示出画） */
  framing: number;
  /** 同一取景比换算到整幅画面（相对安全框 × margin），与旧脚本的「出框比」口径一致 */
  frameRatio: number;
  warnings: LayoutWarning[];
}

const TAU = Math.PI * 2;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 位姿构造：只写需要改的字段，其余取中性值（避免 `...DEFAULTS` 覆盖已写的 x/y/z） */
const pose = (v: Partial<LayoutPose>): LayoutPose => ({
  x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, o: 1, ...v,
});

/* ------------------------------- 取景 frame ------------------------------- */

/**
 * 由相机参数推安全框：正交与「3D 正视机位」都适用（同一公式）。
 * 俯视 3D 机位同样走这里——那是镜头问题，不是布局问题（面板给「正视机位」预设）。
 */
export function layoutFrame(
  camera: { px: number; py: number; pz: number; tx: number; ty: number; tz: number; fov: number },
  aspect: number,
  margin = 0.94,
): LayoutFrame {
  const distance = Math.max(0.1, Math.hypot(camera.px - camera.tx, camera.py - camera.ty, camera.pz - camera.tz));
  const halfH = distance * Math.tan(((camera.fov * Math.PI) / 180) / 2);
  const halfW = halfH * aspect;
  return {
    safeHalfW: halfW * margin,
    safeHalfH: halfH * margin,
    cardW: CARD_WORLD_W,
    cardH: CARD_WORLD_H,
    aspect,
    margin,
  };
}

/** 基准画幅：默认机位 pz 7.6 / fov 33.7 / 16:9 / margin 0.94。参数数值以它为世界单位 */
const REF_CAMERA = { px: 0, py: 1.68, pz: 7.6, tx: 0, ty: 1.68, tz: 0, fov: 33.7 };
export const REF_FRAME = layoutFrame(REF_CAMERA, 16 / 9, 0.94);

/** 世界参数 → 当前画幅的实际偏移（16:9 时为 1，竖屏自动收窄） */
const kx = (frame: LayoutFrame) => frame.safeHalfW / REF_FRAME.safeHalfW;
const ky = (frame: LayoutFrame) => frame.safeHalfH / REF_FRAME.safeHalfH;

/* --------------------------------- 参数 --------------------------------- */

const num = (
  key: string, label: string, def: number,
  o: { min?: number; max?: number; step?: number; rangeMax?: number; unit?: LayoutParamSpec['unit']; hint?: string } = {},
): LayoutParamSpec => ({ key, label, kind: 'number', default: def, ...o });

const bool = (key: string, label: string, def: boolean): LayoutParamSpec =>
  ({ key, label, kind: 'boolean', default: def });

const choose = (key: string, label: string, def: string, options: Record<string, string>): LayoutParamSpec =>
  ({ key, label, kind: 'select', default: def, options });

/** 所有布局共用：整体 / 横向 / 纵向间距倍数（缩放相对偏移，不改卡大小） */
const COMMON: LayoutParamSpec[] = [
  num('spacing', '整体间距', 1, { min: 0.3, max: 2.5, step: 0.01, unit: '倍', hint: '围绕中心缩放全部相对偏移' }),
  num('spacingX', '横向间距', 1, { min: 0.3, max: 2.5, step: 0.01, unit: '倍', hint: '覆盖整体间距' }),
  num('spacingY', '纵向间距', 1, { min: 0.3, max: 2.5, step: 0.01, unit: '倍', hint: '覆盖整体间距' }),
];

/* --------------------------------- 布局 --------------------------------- */

export const LAYOUTS: LayoutDefinition[] = [
  {
    id: 'grid', name: '网格', group: '规整', order: 'stage', baseScale: 0.484,
    hint: '等距行列，最稳的底排版',
    params: [
      num('cols', '列数', 0, { min: 0, max: 20, step: 1, unit: '个', hint: '0 = 按张数自动' }),
      num('gapX', '列距', 1.35, { min: 0.8, max: 2.5, step: 0.01, unit: '倍' }),
      num('gapY', '行距', 1.1, { min: 0.8, max: 2.5, step: 0.01, unit: '倍' }),
      choose('fill', '填充方向', 'row', { row: '先行后列', col: '先列后行' }),
      num('depth', '层间深度', 0, { min: 0, max: 0.12, step: 0.005, unit: '世界' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, flag, frame, center, s }) => {
      const cols = Math.max(1, Math.min(n, p.cols > 0 ? Math.round(p.cols) : Math.ceil(Math.sqrt(n * 1.6))));
      const rows = Math.ceil(n / cols);
      const stepX = frame.cardW * s * p.gapX;
      const stepY = frame.cardH * s * p.gapY;
      return range(n).map((i) => {
        const col = sel.fill === 'col' ? Math.floor(i / rows) : i % cols;
        const row = sel.fill === 'col' ? i % rows : Math.floor(i / cols);
        return pose({
          x: center[0] + (col - (cols - 1) / 2) * stepX,
          y: center[1] - (row - (rows - 1) / 2) * stepY,
          z: p.depth ? i * p.depth : 0,
          s, o: 1,
        });
      });
    },
  },

  {
    id: 'list', name: '列表', group: '规整', order: 'stage', baseScale: 0.5,
    hint: '单行或单列，信息条 / 卡表',
    params: [
      choose('direction', '方向', 'vertical', { vertical: '竖排', horizontal: '横排' }),
      num('gap', '间距', 1.12, { min: 0.6, max: 3, step: 0.01, unit: '倍' }),
      choose('align', '对齐', 'center', { start: '起始', center: '居中', end: '末尾' }),
      num('depth', '层间深度', 0, { min: 0, max: 0.1, step: 0.005, unit: '世界' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, flag, frame, center, s }) => {
      const vertical = sel.direction !== 'horizontal';
      const step = vertical ? frame.cardH * s * p.gap : frame.cardW * s * p.gap;
      const offset = sel.align === 'start' ? 0 : sel.align === 'end' ? n - 1 : (n - 1) / 2;
      return range(n).map((i) => pose({
        x: center[0] + (vertical ? 0 : (i - offset) * step),
        y: center[1] - (vertical ? (i - offset) * step : 0),
        z: p.depth ? i * p.depth : 0,
        s, o: 1,
      }));
    },
  },

  {
    id: 'fan', name: '扇形', group: '弧线', order: 'x', baseScale: 0.532,
    hint: '中间高、两侧低、外倾，手里摊开',
    params: [
      num('spanX', '左右跨度', 2.55, { min: 0.5, max: 5, step: 0.01, unit: '世界' }),
      num('arch', '中间抬高', 0.34, { min: 0, max: 1.5, step: 0.01, unit: '世界' }),
      num('lift', '整体高度', -0.1, { min: -1.5, max: 1.5, step: 0.01, unit: '世界' }),
      num('tilt', '边缘外倾', 0.46, { min: 0, max: 0.8, step: 0.01, unit: 'rad' }),
      num('zStep', '逐张错层', 0.042, { min: 0, max: 0.12, step: 0.002, unit: '世界' }),
      num('zBase', '基础深度', 0.18, { min: -1, max: 1, step: 0.01, unit: '世界' }),
      num('sTaper', '边缘缩小', 0.0414, { min: 0, max: 0.3, step: 0.001, unit: '比例' }),
      num('oBase', '边缘不透明度', 0.9, { min: 0.2, max: 1, step: 0.01, unit: '比例' }),
      num('oGain', '中间增量', 0.1, { min: 0, max: 0.5, step: 0.01, unit: '比例' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, flag, frame, center, s }) => {
      const span = p.spanX * kx(frame);
      const arch = p.arch * ky(frame);
      const lift = p.lift * ky(frame);
      return range(n).map((i) => {
        const u = n === 1 ? 0 : (i - (n - 1) / 2) / ((n - 1) / 2);
        return pose({
          x: center[0] + u * span,
          y: center[1] + lift + arch * (1 - u * u),
          z: p.zBase + (i - (n - 1) / 2) * p.zStep,
          rz: -u * p.tilt,
          s: s * (1 - p.sTaper * Math.abs(u)),
          o: p.oBase + (1 - Math.abs(u)) * p.oGain,
        });
      });
    },
  },

  {
    id: 'arc', name: '弧形', group: '弧线', order: 'x', baseScale: 0.5,
    hint: '大半径浅弧，一排卡挂在弧墙上',
    params: [
      num('radius', '弧半径', 14, { min: 6, max: 40, step: 0.5, unit: '世界' }),
      num('spread', '总张角', 1.2, { min: 0.2, max: 2.2, step: 0.01, unit: 'rad' }),
      num('tilt', '外倾', 0.26, { min: 0, max: 0.6, step: 0.01, unit: 'rad' }),
      num('lift', '高度补偿', 0, { min: -1, max: 1, step: 0.01, unit: '世界' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, flag, frame, center, s }) => {
      const radius = p.radius * kx(frame);
      const lift = p.lift * ky(frame);
      const half = Math.max(1e-6, p.spread / 2);
      return range(n).map((i) => {
        const th = (n === 1 ? 0 : (i - (n - 1) / 2) / (n - 1)) * p.spread;
        return pose({
          x: center[0] + radius * Math.sin(th),
          y: center[1] + radius * (Math.cos(th) - 1) + lift,
          rz: (-th * p.tilt) / half,
          s, o: 1,
        });
      });
    },
  },

  {
    id: 'ring', name: '圆环', group: '环形', order: 'id', baseScale: 0.42, maxCount: 24,
    hint: '以画面中心为原点向外辐射',
    params: [
      num('radiusX', '横向半径', 3.1, { min: 0.5, max: 5, step: 0.01, unit: '世界' }),
      num('radiusY', '纵向半径', 1.45, { min: 0.5, max: 2.2, step: 0.01, unit: '世界' }),
      num('startAngle', '起始角', -90, { min: -180, max: 180, step: 1, unit: '度', hint: '-90 = 第一张在正上方' }),
      choose('clockwise', '方向', 'true', { true: '顺时针', false: '逆时针' }),
      bool('rzFollow', '卡面沿切线', false),
      num('sEnd', '远端缩小', 0.82, { min: 0.3, max: 1.2, step: 0.01, unit: '比例' }),
      num('depthByAngle', '按角度后退', 0, { min: 0, max: 0.6, step: 0.01, unit: '世界' }),
      num('zStep', '层间深度', 0, { min: 0, max: 0.12, step: 0.005, unit: '世界' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, flag, frame, center, s }) => {
      const rx = p.radiusX * kx(frame);
      const ry = p.radiusY * ky(frame);
      const start = (p.startAngle * Math.PI) / 180;
      const dir = flag.clockwise ? 1 : -1;
      return range(n).map((i) => {
        const a = start + dir * ((i * TAU) / Math.max(1, n));
        // 角度按「屏幕钟面」解释：-90° = 正上方（世界 y 向上，所以 sin 取负）
        return pose({
          x: center[0] + rx * Math.cos(a),
          y: center[1] - ry * Math.sin(a),
          z: (i - (n - 1) / 2) * p.zStep + p.depthByAngle * Math.sin(a),
          rz: flag.rzFollow ? -Math.PI / 2 - a : 0,
          s: s * (1 - (1 - p.sEnd) * (0.5 + 0.5 * Math.sin(a))),
          o: 1,
        });
      });
    },
  },

  {
    id: 'stack', name: '叠牌', group: '堆叠', order: 'stage', baseScale: 0.5, maxCount: 30,
    hint: '一摞牌，微错位；最后一张在顶层',
    params: [
      num('gapX', '横向错位', 0.018, { min: 0, max: 0.08, step: 0.001, unit: '世界' }),
      num('gapY', '纵向错位', 0.012, { min: 0, max: 0.08, step: 0.001, unit: '世界' }),
      num('zStep', '层间距', 0.05, { min: 0.01, max: 0.12, step: 0.002, unit: '世界' }),
      num('jitter', '角度抖动', 0.02, { min: 0, max: 0.05, step: 0.001, unit: 'rad' }),
      choose('face', '朝向', 'front', { front: '正面堆', back: '背面堆' }),
      choose('anchor', '锚点', 'center', { center: '中心', bottom: '底部' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, flag, frame, center, s }) => {
      const back = sel.face === 'back' ? Math.PI : 0;
      const rnd = seeded('stack:' + n);
      return range(n).map((i) => {
        const k = sel.anchor === 'bottom' ? i : i - (n - 1) / 2;
        return pose({
          x: center[0] + k * p.gapX * kx(frame),
          y: center[1] + k * p.gapY * ky(frame),
          z: i * p.zStep,
          ry: back,
          rz: (rnd.next() * 2 - 1) * p.jitter,
          s, o: 1,
        });
      });
    },
  },

  {
    id: 'scatter', name: '散落', group: '随机', order: 'stage', baseScale: 0.42,
    hint: '固定种子的随机布点，漫天卡牌',
    params: [
      num('seed', '种子', 1, { min: 1, max: 9999, step: 1, unit: '个', hint: '同种子同结果，录屏不闪' }),
      num('radiusX', '横向半径', 3.4, { min: 1, max: 5, step: 0.01, unit: '世界' }),
      num('radiusY', '纵向半径', 1.8, { min: 0.5, max: 2.2, step: 0.01, unit: '世界' }),
      num('minDist', '最小间距', 1.15, { min: 0.8, max: 2, step: 0.01, unit: '倍' }),
      num('rotJitter', '旋转抖动', 0.25, { min: 0, max: 0.6, step: 0.01, unit: 'rad' }),
      num('scaleJitter', '缩放抖动', 0.12, { min: 0, max: 0.3, step: 0.01, unit: '比例' }),
      num('depthJitter', '深度抖动', 0.3, { min: 0, max: 0.8, step: 0.01, unit: '世界' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, flag, frame, center, s }) => {
      const rnd = seeded('scatter:' + Math.round(p.seed));
      const rx = p.radiusX;
      const ry = p.radiusY;
      const diag = Math.hypot(frame.cardW * s, frame.cardH * s);
      const minGap = p.minDist * diag;
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < n; i++) {
        let placed = false;
        for (let attempt = 0; attempt < 400; attempt++) {
          const a = rnd.next() * TAU;
          const r = Math.sqrt(rnd.next());
          const x = Math.cos(a) * rx * r;
          const y = Math.sin(a) * ry * r;
          if (pts.every((q) => Math.hypot(q.x - x, q.y - y) >= minGap)) { pts.push({ x, y }); placed = true; break; }
        }
        if (!placed) {
          // 降级：网格 + 抖动，仍保证可复现
          const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
          pts.push({
            x: ((i % cols) - (cols - 1) / 2) * rx * 0.5 + rnd.range(-0.1, 0.1),
            y: (Math.floor(i / cols) - (Math.ceil(n / cols) - 1) / 2) * ry * 0.5 + rnd.range(-0.1, 0.1),
          });
        }
      }
      // z 按序号单调（随机步长），既保留纵深又不会前后互换 → 不穿模
      const gaps = range(n).map(() => 0.7 + rnd.next() * 0.6);
      const total = gaps.reduce((a, b) => a + b, 0) || 1;
      let acc = 0;
      return pts.map((q, i) => {
        const z = (acc / total - 0.5) * p.depthJitter;
        acc += gaps[i];
        return pose({
          x: center[0] + q.x * kx(frame),
          y: center[1] + q.y * ky(frame),
          z,
          rz: (rnd.next() * 2 - 1) * p.rotJitter,
          s: s * (1 + (rnd.next() * 2 - 1) * p.scaleJitter),
          o: 1,
        });
      });
    },
  },

  {
    id: 'hero', name: '主次', group: '叙事', order: 'stage', baseScale: 0.46,
    hint: '主卡居中放大，副卡分列两侧',
    params: [
      num('heroIndex', '主卡序号', -1, { min: -1, max: 40, step: 1, unit: '个', hint: '-1 = 取中间那张' }),
      num('heroScale', '主卡放大', 1.35, { min: 1, max: 2.2, step: 0.01, unit: '倍' }),
      num('heroLift', '主卡高度', 0.2, { min: -1, max: 1, step: 0.01, unit: '世界' }),
      choose('side', '副卡分布', 'both', { both: '两侧', left: '仅左', right: '仅右' }),
      num('sideArc', '副卡弯度', 0.18, { min: 0, max: 0.6, step: 0.01, unit: '世界' }),
      num('sideGap', '副卡间距', 0.92, { min: 0.6, max: 1.5, step: 0.01, unit: '倍' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, flag, frame, center, s }) => {
      const heroIdx = p.heroIndex >= 0 ? clamp(Math.round(p.heroIndex), 0, n - 1) : Math.floor((n - 1) / 2);
      const out: LayoutPose[] = range(n).map(() => pose({ s, o: 1 }));
      const heroS = s * p.heroScale;
      const front = (n - 1) * 0.03;

      out[heroIdx] = pose({
        x: center[0],
        y: center[1] + p.heroLift * ky(frame),
        z: front,
        s: heroS,
        o: 1,
      });

      const others = range(n).filter((i) => i !== heroIdx);
      const leftCount = sel.side === 'right' ? 0 : sel.side === 'left' ? others.length : Math.ceil(others.length / 2);
      const halfHero = (frame.cardW * heroS) / 2;
      const colW = frame.cardW * s;

      others.forEach((cardIdx, k) => {
        const sgn = k < leftCount ? -1 : 1;
        const j = k < leftCount ? k : k - leftCount;
        const perSide = sgn === -1 ? leftCount : others.length - leftCount;
        const bow = Math.abs(j - (perSide - 1) / 2) * (p.sideArc * kx(frame)) * 0.12;
        out[cardIdx] = pose({
          x: center[0] + sgn * (halfHero + colW * 0.30 + j * colW * 0.16 + bow),
          y: center[1] - (j - (perSide - 1) / 2) * frame.cardH * s * p.sideGap,
          z: front - (j + 1) * 0.03,
          rz: -sgn * (0.05 + 0.02 * j),
          s,
          o: 1 - Math.min(0.2, 0.03 * j),
        });
      });
      return out;
    },
  },

  /* ------------------------------ P1 八种（阶段 3） ------------------------------ */

  {
    id: 'masonry', name: '瀑布流', group: '规整', order: 'stage', baseScale: 0.44,
    hint: '多列错落，奇偶列纵向错开',
    params: [
      num('columns', '列数', 3, { min: 1, max: 10, step: 1, unit: '个' }),
      num('colGap', '列距', 1.15, { min: 0.8, max: 2.5, step: 0.01, unit: '倍' }),
      num('rowGap', '行距', 0.35, { min: 0, max: 1.5, step: 0.01, unit: '倍' }),
      num('offsetEveryOther', '奇偶错开', 0.6, { min: 0, max: 1.5, step: 0.01, unit: '倍' }),
      ...COMMON,
    ],
    build: ({ n, p, frame, center, s }) => {
      const cols = clamp(Math.round(p.columns), 1, n);
      const rows = Math.ceil(n / cols);
      const stepX = frame.cardW * s * p.colGap;
      const stepY = frame.cardH * s * (1 + p.rowGap);
      return range(n).map((i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        return pose({
          x: center[0] + (col - (cols - 1) / 2) * stepX,
          y: center[1] - (row - (rows - 1) / 2) * stepY - (col % 2) * p.offsetEveryOther * frame.cardH * s * 0.5,
          s, o: 1,
        });
      });
    },
  },

  {
    id: 'stagger', name: '斜列', group: '规整', order: 'stage', baseScale: 0.46,
    hint: '沿对角线逐张递进，z 同步推进成阶梯纵深',
    params: [
      num('dx', '横向步进', 0.62, { min: 0.05, max: 1.5, step: 0.01, unit: '世界' }),
      num('dy', '纵向步进', -0.42, { min: -1.2, max: 1.2, step: 0.01, unit: '世界' }),
      choose('direction', '方向', 'down-right', {
        'down-right': '↘ 右下', 'down-left': '↙ 左下', 'up-right': '↗ 右上', 'up-left': '↖ 左上',
      }),
      num('zStep', '层间深度', 0.06, { min: 0, max: 0.12, step: 0.002, unit: '世界' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, frame, center, s }) => {
      const sx = sel.direction.endsWith('right') ? 1 : -1;
      const sy = sel.direction.startsWith('down') ? -1 : 1;
      return range(n).map((i) => {
        const u = i - (n - 1) / 2;
        return pose({
          x: center[0] + sx * u * p.dx * kx(frame),
          y: center[1] + sy * u * Math.abs(p.dy) * ky(frame),
          z: i * p.zStep,
          s, o: 1,
        });
      });
    },
  },

  {
    id: 'vee', name: '雁阵', group: '规整', order: 'stage', baseScale: 0.46,
    hint: '左右两臂对称展开，顶点卡最前最高',
    params: [
      num('armAngle', '张臂角度', 0.42, { min: 0.1, max: 1.2, step: 0.01, unit: 'rad' }),
      num('armGap', '臂上间距', 0.78, { min: 0.4, max: 1.6, step: 0.01, unit: '倍' }),
      choose('apex', '顶点位置', 'lead', { lead: '第一张', center: '中间那张' }),
      ...COMMON,
    ],
    build: ({ n, p, sel, frame, center, s }) => {
      const apex = sel.apex === 'center' ? Math.floor((n - 1) / 2) : 0;
      const out: LayoutPose[] = range(n).map(() => pose({ s, o: 1 }));
      out[apex] = pose({ x: center[0], y: center[1], z: (n - 1) * 0.03, s, o: 1 });
      const step = frame.cardW * s * p.armGap;
      const others = range(n).filter((i) => i !== apex);
      others.forEach((idx, k) => {
        const side = k % 2 === 0 ? -1 : 1;
        const j = Math.floor(k / 2) + 1;
        out[idx] = pose({
          x: center[0] + side * j * step,
          y: center[1] - j * step * Math.tan(p.armAngle),
          z: (n - 1 - j) * 0.03,
          rz: -side * p.armAngle * 0.4,
          s, o: 1,
        });
      });
      return out;
    },
  },

  {
    id: 'hand', name: '手牌', group: '弧线', order: 'x', baseScale: 0.5, maxCount: 15,
    hint: '底部弧形叠压，只露每张顶部；z 从左到右递增',
    params: [
      num('spread', '展开宽度', 0.9, { min: 0.3, max: 2, step: 0.01, unit: '倍' }),
      num('bottomOffset', '底部下沉', -1.6, { min: -3, max: 0, step: 0.01, unit: '世界' }),
      num('overlap', '叠压比例', 0.32, { min: 0, max: 0.85, step: 0.01, unit: '比例' }),
      num('lift', '中间抬高', 0.12, { min: 0, max: 0.6, step: 0.01, unit: '世界' }),
      num('tilt', '边缘外倾', 0.3, { min: 0, max: 0.8, step: 0.01, unit: 'rad' }),
      num('zStep', '层间深度', 0.042, { min: 0, max: 0.12, step: 0.002, unit: '世界' }),
      ...COMMON,
    ],
    build: ({ n, p, frame, center, s }) => {
      const step = frame.cardW * s * (1 - p.overlap) * p.spread;
      return range(n).map((i) => {
        const u = n === 1 ? 0 : (i - (n - 1) / 2) / ((n - 1) / 2);
        return pose({
          x: center[0] + u * ((n - 1) / 2) * step,
          y: center[1] + p.bottomOffset * ky(frame) + p.lift * ky(frame) * (1 - u * u),
          z: i * p.zStep,
          rz: -u * p.tilt,
          s, o: 1,
        });
      });
    },
  },

  {
    id: 'coverflow', name: '封面流', group: '弧线', order: 'stage', baseScale: 0.5, maxCount: 15,
    hint: '中央卡最大正对，两侧依次缩小、后退、绕 Y 轴转向',
    params: [
      num('step', '横向步进', 0.62, { min: 0.2, max: 1.5, step: 0.01, unit: '世界' }),
      num('zBack', '两侧后退', 0.42, { min: 0, max: 1.5, step: 0.01, unit: '世界' }),
      num('ry', '转向角度', 0.55, { min: 0, max: 1.2, step: 0.01, unit: 'rad' }),
      num('sEnd', '远端缩小', 0.72, { min: 0.3, max: 1, step: 0.01, unit: '比例' }),
      ...COMMON,
    ],
    build: ({ n, p, frame, center, s }) => {
      const mid = (n - 1) / 2;
      return range(n).map((i) => {
        const u = mid === 0 ? 0 : (i - mid) / mid;
        return pose({
          x: center[0] + (i - mid) * p.step * kx(frame),
          y: center[1],
          z: -Math.abs(u) * p.zBack,
          ry: u * p.ry,
          s: s * (1 - (1 - p.sEnd) * Math.abs(u)),
          o: 1,
        });
      });
    },
  },

  {
    id: 'spiral', name: '螺旋', group: '环形', order: 'stage', baseScale: 0.4, maxCount: 24,
    hint: '角度均分、半径收缩，z 随序号递增形成旋涡纵深',
    params: [
      num('turns', '圈数', 1.6, { min: 0.4, max: 4, step: 0.05, unit: '圈' }),
      num('rStart', '起始半径', 3.2, { min: 0.5, max: 5, step: 0.01, unit: '世界' }),
      num('rEnd', '结束半径', 0.9, { min: 0.2, max: 5, step: 0.01, unit: '世界' }),
      num('zStep', '层间深度', 0.05, { min: 0, max: 0.12, step: 0.002, unit: '世界' }),
      choose('inward', '旋向', 'true', { true: '向内收', false: '向外放' }),
      ...COMMON,
    ],
    build: ({ n, p, flag, frame, center, s }) => {
      return range(n).map((i) => {
        const t = n === 1 ? 0 : i / (n - 1);
        const r0 = flag.inward ? p.rStart : p.rEnd;
        const r1 = flag.inward ? p.rEnd : p.rStart;
        const r = r0 + (r1 - r0) * t;
        const a = t * p.turns * TAU;
        return pose({
          x: center[0] + r * Math.cos(a) * kx(frame),
          y: center[1] + r * Math.sin(a) * ky(frame),
          z: i * p.zStep,
          s, o: 1,
        });
      });
    },
  },

  {
    id: 'versus', name: '对垒', group: '叙事', order: 'stage', baseScale: 0.44,
    hint: '左右两组各自成网格、镜像外倾，用于两方对峙',
    params: [
      num('groupGap', '阵营间距', 1.8, { min: 0.4, max: 4, step: 0.01, unit: '世界' }),
      num('colGap', '组内列距', 1.1, { min: 0.8, max: 2, step: 0.01, unit: '倍' }),
      num('tilt', '外倾', 0.06, { min: 0, max: 0.4, step: 0.01, unit: 'rad' }),
      ...COMMON,
    ],
    build: ({ n, p, frame, center, s }) => {
      const half = Math.ceil(n / 2);
      return range(n).map((i) => {
        const side = i < half ? -1 : 1;
        const k = i < half ? i : i - half;
        const localRows = i < half ? Math.ceil(half / 2) : Math.ceil((n - half) / 2);
        const col = k % 2;
        const row = Math.floor(k / 2);
        return pose({
          x: center[0] + side * (p.groupGap * kx(frame) + (col - 0.5) * frame.cardW * s * p.colGap),
          y: center[1] - (row - (localRows - 1) / 2) * frame.cardH * s * 1.05,
          rz: side * p.tilt,
          s, o: 1,
        });
      });
    },
  },

  {
    id: 'timeline', name: '时间轴', group: '叙事', order: 'stage', baseScale: 0.42,
    hint: '水平主线，卡上下交替挂在节点上',
    params: [
      num('axisY', '主线高度', 0, { min: -1.5, max: 1.5, step: 0.01, unit: '世界' }),
      num('step', '节点间距', 1.05, { min: 0.4, max: 2, step: 0.01, unit: '世界' }),
      num('alternate', '上下错开', 0.55, { min: 0.1, max: 1.5, step: 0.01, unit: '世界' }),
      num('tick', '节点倾角', 0.12, { min: 0, max: 0.5, step: 0.01, unit: 'rad' }),
      ...COMMON,
    ],
    build: ({ n, p, frame, center, s }) => {
      return range(n).map((i) => {
        const sign = i % 2 === 0 ? 1 : -1;
        return pose({
          x: center[0] + (i - (n - 1) / 2) * p.step * kx(frame),
          y: center[1] + (p.axisY + sign * p.alternate) * ky(frame),
          rz: sign * p.tick,
          s, o: 1,
        });
      });
    },
  },
];

const BY_ID = new Map(LAYOUTS.map((l) => [l.id, l]));

export function getLayout(id: string): LayoutDefinition | undefined {
  return BY_ID.get(id as LayoutId);
}

/* ------------------------------- 参数解析 ------------------------------- */

function resolveParams(def: LayoutDefinition, input: LayoutParams | undefined) {
  const p: Record<string, number> = {};
  const sel: Record<string, string> = {};
  const flag: Record<string, boolean> = {};
  for (const spec of def.params) {
    const raw = input?.[spec.key];
    if (spec.kind === 'number') {
      const n = typeof raw === 'number' ? raw : Number(raw);
      const lo = spec.min ?? -Infinity;
      const hi = spec.max ?? Infinity;
      p[spec.key] = raw != null && Number.isFinite(n) ? clamp(n, lo, hi) : Number(spec.default);
    } else if (spec.kind === 'boolean') {
      flag[spec.key] = typeof raw === 'boolean' ? raw : String(raw) === 'true';
    } else {
      const valid = spec.options != null && raw != null && Object.hasOwn(spec.options, String(raw));
      sel[spec.key] = valid ? String(raw) : String(spec.default);
    }
  }
  // spacingX / spacingY 未显式给出时跟随 spacing
  const spacing = p.spacing ?? 1;
  if (input?.spacingX == null) p.spacingX = spacing;
  if (input?.spacingY == null) p.spacingY = spacing;
  return { p, sel, flag };
}

/* --------------------------------- 测量 --------------------------------- */

/** 位姿包围盒（正交正视投影；rz 滚转参与，ry 转身在正视下只压窄宽度，忽略） */
function measure(poses: LayoutPose[], cardW: number, cardH: number) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const q of poses) {
    const hw = 0.5 * cardW * q.s * Math.abs(Math.cos(q.rz)) + 0.5 * cardH * q.s * Math.abs(Math.sin(q.rz));
    const hh = 0.5 * cardW * q.s * Math.abs(Math.sin(q.rz)) + 0.5 * cardH * q.s * Math.abs(Math.cos(q.rz));
    minX = Math.min(minX, q.x - hw); maxX = Math.max(maxX, q.x + hw);
    minY = Math.min(minY, q.y - hh); maxY = Math.max(maxY, q.y + hh);
  }
  return { halfW: (maxX - minX) / 2, halfH: (maxY - minY) / 2 };
}

/* --------------------------------- 解析 --------------------------------- */

export interface ResolveOptions {
  params?: LayoutParams;
  frame: LayoutFrame;
  count: number;
  /** 布局中心（世界坐标）；默认 [0, 1.68] */
  center?: [number, number];
  fit?: FitMode;
  /** fit=fixed 时的卡牌缩放；缺省按布局默认 */
  baseScale?: number;
  /** contain 时的卡牌缩放上限，避免单卡被放大到占满画面 */
  maxScale?: number;
}

/**
 * 解析布局：算出每张卡的最终位姿。
 *
 * fit 是**整组等比缩放**（位置与卡大小同乘 k），不是只缩卡——所以 `arc` 这种
 * 位置由绝对半径决定的布局也能被正确放进画面，闭式解一步到位，无需迭代。
 */
export function resolveLayout(id: string, opts: ResolveOptions): LayoutResolution {
  const def = getLayout(id);
  if (!def) throw new Error(`未知布局：${id}`);
  const { frame, count } = opts;
  const fit = opts.fit ?? 'contain';
  const center = opts.center ?? [0, 1.68];
  const base = opts.baseScale ?? def.baseScale;
  const maxScale = opts.maxScale ?? 1.2;
  const { p, sel, flag } = resolveParams(def, opts.params);
  const warnings: LayoutWarning[] = [];

  if (count <= 0) return { placements: [], s: base, framing: 0, frameRatio: 0, warnings };

  // 单卡：所有布局都退化为「居中单卡」，不参与 fit（否则 contain 会把它放到占满画面）
  if (count === 1) {
    const only = pose({ x: center[0], y: center[1], s: base, o: 1 });
    const b = measure([only], frame.cardW, frame.cardH);
    const f = Math.max(b.halfW / frame.safeHalfW, b.halfH / frame.safeHalfH);
    return { placements: [only], s: base, framing: f, frameRatio: f * frame.margin, warnings };
  }

  const sp = { x: Number(p.spacingX), y: Number(p.spacingY) };
  const buildAt = (s: number) =>
    def.build({ n: count, p, sel, flag, frame, center, s }).map((q) => pose({
      ...q,
      x: center[0] + (q.x - center[0]) * sp.x,
      y: center[1] + (q.y - center[1]) * sp.y,
    }));

  const built = buildAt(base);
  const box = measure(built, frame.cardW, frame.cardH);
  const need = Math.max(box.halfW / frame.safeHalfW, box.halfH / frame.safeHalfH);
  const cover = Math.min(box.halfW / frame.safeHalfW, box.halfH / frame.safeHalfH);

  let k = 1;
  if (count > 1) {
    if (fit === 'contain' && need > 1e-6) k = Math.min(1 / need, maxScale / base);
    else if (fit === 'fill' && cover > 1e-6) k = 1 / cover;
  }
  // fixed / 单卡：保持布局自己的 size
  const s = base * k;
  const poses = k === 1 ? built : built.map((q) => pose({
    ...q,
    x: center[0] + (q.x - center[0]) * k,
    y: center[1] + (q.y - center[1]) * k,
    s: q.s * k,
  }));

  const finalBox = k === 1 ? box : measure(poses, frame.cardW, frame.cardH);
  const framing = Math.max(finalBox.halfW / frame.safeHalfW, finalBox.halfH / frame.safeHalfH);
  const frameRatio = framing * frame.margin;

  if (fit !== 'contain' && framing > 1.002) {
    warnings.push({
      code: 'framing',
      message: `取景 ${frameRatio.toFixed(2)}×，有卡牌出画（${fit} 不自动缩小，可换 contain 或调小间距）`,
    });
  }
  if (def.maxCount && count > def.maxCount) {
    warnings.push({ code: 'count', message: `${def.name}超过 ${def.maxCount} 张会挤在一起` });
  }
  if (id === 'ring') {
    // 用真实相邻间距判断（椭圆环上间距不均匀，按半径估会误报）
    let gap = Infinity;
    for (let i = 0; i < count; i++) {
      const a = poses[i], b = poses[(i + 1) % count];
      gap = Math.min(gap, Math.hypot(b.x - a.x, b.y - a.y));
    }
    if (gap < frame.cardW * poses[0].s * 1.02) {
      warnings.push({ code: 'overlap', message: '圆环相邻卡牌会重叠：调大半径或减少张数' });
    }
  }
  return { placements: poses, s, framing, frameRatio, warnings };
}

/* --------------------------------- 排序 --------------------------------- */

/** 重排前先排序、再按序取位（不要“每张卡找最近的位置”，动画里会跳） */
export function orderCards<T extends { id: string; x: number }>(cards: T[], order: LayoutOrder): T[] {
  if (order === 'x') return [...cards].sort((a, b) => a.x - b.x || a.id.localeCompare(b.id));
  if (order === 'id') return [...cards].sort((a, b) => a.id.localeCompare(b.id));
  return [...cards];
}

/** 选区包围盒中心（布局应用到部分卡牌时的 center） */
export function selectionCenter(cards: { x: number; y: number }[]): [number, number] {
  if (!cards.length) return [0, 1.68];
  const xs = cards.map((c) => c.x);
  const ys = cards.map((c) => c.y);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** 面板/文档用：布局参数表（含默认值） */
export function layoutParamSpecs(id: string): LayoutParamSpec[] {
  return getLayout(id)?.params ?? [];
}

/**
 * 已收敛的完整参数表（默认值 + 越界钳制 + 枚举校验）。
 * 写进 `state.layout.params` 的就是它：自定义布局定义被删除后，
 * 存档仍能靠 builder + params 复现同一套位姿（阶段 3 接口也用）。
 */
export function resolveLayoutParams(id: string, input?: LayoutParams): Record<string, number | boolean | string> {
  const def = getLayout(id);
  if (!def) {
    // 自定义布局：内核不认识，原样保留（由 layoutState.cleanLayout 统一清洗）
    const out: Record<string, number | boolean | string> = {};
    for (const [k, v] of Object.entries(input ?? {})) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
      else if (typeof v === 'boolean' || typeof v === 'string') out[k] = v;
    }
    return out;
  }
  const { p, sel, flag } = resolveParams(def, input);
  return { ...p, ...sel, ...flag };
}
