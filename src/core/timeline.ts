/**
 * 时间轴编译：把剧本编译成"任意时刻 t 的画面状态"。
 *
 * 设计原则
 * 1. 纯函数：stateAt(t) 只依赖剧本与 t，不依赖播放历史 ⇒ 拖动进度条、导出录屏、逐帧截图完全一致。
 * 2. 卡牌动作用关键帧轨道（Keyframe Track）表达，布局变化、入场、放大、让位都只是往轨道上追加关键帧。
 * 3. 相机同理，但使用更长的缓动，形成电影感的运镜。
 */
import {
  CAMERA_PRESETS, DEFAULT_STAGE,
  type Beat, type CameraId, type Card, type CardPose, type EffectId, type LayoutId,
  type PaletteId, type Project, type TerrainId, type TimeOfDay, type WeatherId,
} from './schema';
import { computeSlots, CARD_W, CARD_H } from './layout';
import { buildCameraKeys, sampleCamera, parkingSpot, stackSpot, focusPose, FOCUS_CARD, type CamPose } from '../three/cameraScript';
import { ASPECT_META } from './schema';
import type { AspectId } from './schema';

export type EaseName = 'linear' | 'smooth' | 'out' | 'in' | 'back' | 'hold';

export interface CardVars {
  x: number; y: number; z: number;
  rx: number; ry: number;
  s: number;
  o: number;
  glow: number;
}

export interface CardKey { t: number; v: CardVars; ease: EaseName }

export interface CardTrack { keys: CardKey[] }

export interface CompiledBeat {
  beat: Beat;
  index: number;
  start: number;
  end: number;
  /** 该幕开始时已登场的卡牌数量 */
  revealedAt: number;
}

export type CameraPose = CamPose;

export interface CardView extends CardVars {
  rz?: number;
  cardId: string;
  card: Card;
  /** 是否为当前讲解的卡 */
  focused: boolean;
}

export interface ActiveEffect {
  key: string;
  effect: EffectId;
  intensity: number;
  start: number;
  end: number;
  target?: string;
  color?: string;
  /** 0..1 淡入淡出后的强度 */
  strength: number;
}

export interface FrameState {
  time: number;
  duration: number;
  beatIndex: number;
  beatProgress: number;
  layout: LayoutId;
  weather: WeatherId;
  terrain: TerrainId;
  timeOfDay: TimeOfDay;
  palette: PaletteId;
  camera: CameraPose;
  cards: CardView[];
  focus: { cardId: string | null; progress: number; panel: number };
  caption: { text: string; style: 'subtitle' | 'quote' | 'chapter'; alpha: number; progress: number } | null;
  title: { kind: 'prologue' | 'outro'; title: string; subtitle?: string; lines?: string[]; alpha: number } | null;
  effects: ActiveEffect[];
  /** 转场黑场遮罩 0..1 */
  fade: number;
  /** 画幅比例（16/9、9/16…），叠层排版与录制共用 */
  aspect: number;
  chapter?: { label: string; alpha: number };
}

export interface CompiledTimeline {
  duration: number;
  beats: CompiledBeat[];
  cards: Card[];
  stateAt(t: number): FrameState;
  /** 剧情节点的绝对时间，供时间轴吸附 */
  marks: number[];
}

/* --------------------------------- 缓动 --------------------------------- */

const easings: Record<EaseName, (u: number) => number> = {
  linear: (u) => u,
  smooth: (u) => u * u * (3 - 2 * u),
  in: (u) => u * u,
  out: (u) => 1 - (1 - u) * (1 - u),
  back: (u) => {
    // 落卡回弹：末尾轻微过冲
    const c = 1.70158;
    const p = u - 1;
    return p * p * ((c + 1) * p + c) + 1;
  },
  hold: () => 0,
};

export function ease(name: EaseName, u: number) {
  return easings[name](Math.min(1, Math.max(0, u)));
}

export function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1)));
  return t * t * (3 - 2 * t);
}

/* ------------------------------- 轨道采样 ------------------------------- */

const REST_VARS: CardVars = { x: 0, y: 0.03, z: 0, rx: -Math.PI / 2, ry: 0, s: 1, o: 1, glow: 0 };

export function sampleTrack(track: CardTrack | undefined, t: number): CardVars {
  if (!track || track.keys.length === 0) return { ...REST_VARS, o: 0 };
  const keys = track.keys;
  if (t <= keys[0].t) return { ...keys[0].v, o: keys[0].v.o };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const u = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
      const e = ease(b.ease, u);
      return {
        x: a.v.x + (b.v.x - a.v.x) * e,
        y: a.v.y + (b.v.y - a.v.y) * e,
        z: a.v.z + (b.v.z - a.v.z) * e,
        rx: a.v.rx + (b.v.rx - a.v.rx) * e,
        ry: a.v.ry + (b.v.ry - a.v.ry) * e,
        s: a.v.s + (b.v.s - a.v.s) * e,
        o: a.v.o + (b.v.o - a.v.o) * e,
        glow: a.v.glow + (b.v.glow - a.v.glow) * e,
      };
    }
  }
  return { ...keys[keys.length - 1].v };
}

/* ------------------------------ 卡牌目标位 ------------------------------ */

function slotVars(x: number, z: number, ry: number, scale: number): CardVars {
  return { x, y: 0.03, z, rx: -Math.PI / 2, ry, s: scale, o: 1, glow: 0 };
}

/** 讲解位：卡牌立起并靠近镜头 */
export const FOCUS_CARD_VARS: CardVars = {
  x: FOCUS_CARD.x, y: FOCUS_CARD.y, z: FOCUS_CARD.z,
  rx: -0.05, ry: 0.1, s: FOCUS_CARD.s, o: 1, glow: 0.8,
};

/**
 * 插入关键帧：必须按时间有序（二分插入）。
 * 同一张卡会同时被"入场""布局""讲解"三条逻辑驱动，插入顺序天然乱序，
 * 若直接 push 会破坏插值（历史 bug：整场卡牌塌到 x=0）。
 */
function pushKey(track: CardTrack, t: number, v: CardVars, easeName: EaseName) {
  const keys = track.keys;
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].t < t - 1e-4) lo = mid + 1;
    else hi = mid;
  }
  if (lo < keys.length && Math.abs(keys[lo].t - t) < 1e-4) {
    keys[lo].v = v;
    keys[lo].ease = easeName;
  } else {
    keys.splice(lo, 0, { t, v, ease: easeName });
  }
}

/* --------------------------------- 主编译 -------------------------------- */

export function compileTimeline(project: Project): CompiledTimeline {
  const script = project.script;
  const deck = project.deck;
  const stage = { ...DEFAULT_STAGE, ...deck.stage };
  // 竖屏：弧阵在横向很宽，直接沿用横屏间距会把镜头推到 60 米外、卡牌小成米粒。
  // 这里按画幅收紧排布（只在非横屏生效），让"排得开"和"看得清"兼得。
  const aspectRatio = ASPECT_META[(stage.aspect ?? '16:9') as AspectId].ratio;
  const narrow = aspectRatio < 1.2;
  const spacing = (stage.spacing ?? 1) * (narrow ? 0.62 : 1);
  const cardScale = stage.cardScale ?? 1;
  const byId = new Map(deck.cards.map((c) => [c.id, c]));

  const beats: CompiledBeat[] = [];
  let cursor = 0;
  let revealed = 0;
  for (let i = 0; i < script.beats.length; i++) {
    const beat = script.beats[i];
    const start = cursor;
    const dur = Math.max(0.3, beat.duration ?? 3);
    cursor += dur;
    beats.push({ beat, index: i, start, end: cursor, revealedAt: revealed });
    if (beat.type === 'card') revealed++;
  }
  const duration = Math.max(1, cursor);

  const tracks = new Map<string, CardTrack>();
  for (const card of deck.cards) tracks.set(card.id, { keys: [] });
  const camKeysBuilt = buildCameraKeys({
    beats: beats.map((b) => ({ beat: b.beat, start: b.start, end: b.end })),
    layout: stage.layout,
    spacing,
    baseCamera: stage.camera,
    aspect: aspectRatio,
    countAt: (i) => beats.slice(0, i + 1).filter((b) => b.beat.type === 'card').length,
  });

  /* ---- 1. 预扫描：每张卡首次登场时间 ---- */
  const revealTime = new Map<string, number>();
  for (const cb of beats) {
    if (cb.beat.type === 'card' && !revealTime.has(cb.beat.cardId) && byId.has(cb.beat.cardId)) {
      revealTime.set(cb.beat.cardId, cb.start);
    }
  }

  /* ---- 2. 状态机：逐幕生成关键帧 ---- */
  let layout: LayoutId = stage.layout;
  let weather: WeatherId = stage.weather;
  let terrain: TerrainId = stage.terrain;
  let tod: TimeOfDay = stage.timeOfDay;
  let palette: PaletteId = stage.palette;
  let camera: CameraId = stage.camera;
  let moveOverrides = new Map<string, { x: number; z: number; rot?: number }>();
  let asideIds = new Set<string>();
  let stackIds = new Set<string>();
  let focusId: string | null = null;
  let onStage: string[] = [];
  const parkedIds: string[] = [];

  const targets = () => {
    const ids = [...onStage];
    const slots = computeSlots(layout, ids.length, spacing);
    const map = new Map<string, CardVars>();
    ids.forEach((id, i) => {
      const slot = slots[i];
      const ov = moveOverrides.get(id);
      const x = ov ? ov.x : slot.x;
      const z = ov ? ov.z : slot.z;
      const ry = ov?.rot !== undefined ? (ov.rot * Math.PI) / 180 : slot.rot;
      let v = slotVars(x, z, ry, cardScale);
      if (parkedIds.includes(id) && !stackIds.has(id)) {
        const spot = parkingSpot(Math.max(0, parkedIds.indexOf(id)));
        v = { ...slotVars(spot.x, spot.z, spot.ry, cardScale * spot.s), o: spot.o };
      }
      if (asideIds.has(id)) {
        v = { ...v, x: x + (x >= 0 ? 1 : -1) * 2.6, z: z + 1.1, s: cardScale * 0.86, o: 0.72, ry: ry + (x >= 0 ? -0.25 : 0.25) };
      }
      if (stackIds.has(id) && focusId && id !== focusId) {
        const sp = stackSpot([...stackIds].indexOf(id));
        v = { ...v, ...slotVars(sp.x, sp.z, sp.ry, cardScale * sp.s), o: sp.o };
      }
      map.set(id, v);
    });
    return map;
  };

  /** 把当前所有已登场卡牌的关键帧推到 t 时刻 */
  function layoutAt(t: number, dur: number, easeName: EaseName = 'smooth') {
    const map = targets();
    for (const [id, v] of map) {
      const track = tracks.get(id)!;
      pushKey(track, t, sampleTrack(track, t), 'linear');
      pushKey(track, t + dur, v, easeName);
    }
  }

  function focusAt(t: number, id: string | null, dur: number) {
    const prev = focusId;
    if (prev && prev !== id) {
      // 讲解结束：回到沙盘
      const track = tracks.get(prev);
      if (track) {
        pushKey(track, t, sampleTrack(track, t), 'linear');
        const map = targets();
        const back = map.get(prev) ?? slotVars(0, 0, 0, cardScale);
        pushKey(track, t + dur * 0.85, { ...back, glow: 0 }, 'smooth');
      }
    }
    if (!id) parkedIds.length = 0;
    focusId = id;
    if (id) {
      parkedIds.length = 0;
      // 悬空的入场卡（还没落位成功）不要拖进停靠区，否则会从画面里飞出去
      onStage
        .filter((x) => x !== id && !stackIds.has(x) && !asideIds.has(x))
        .forEach((x) => parkedIds.push(x));
    }
    if (id) {
      const track = tracks.get(id);
      if (track) {
        pushKey(track, t, sampleTrack(track, t), 'linear');
        pushKey(track, t + dur, { ...FOCUS_CARD_VARS, s: FOCUS_CARD_VARS.s * cardScale, glow: 0.85 }, 'smooth');
      }
      // 其余卡牌停靠到左下角，让出画面右侧给文字面板
      const parked = onStage.filter((x) => x !== id);
      parked.forEach((other, idx) => {
        const tr = tracks.get(other);
        if (!tr) return;
        const cur = sampleTrack(tr, t);
        const spot = parkingSpot(idx);
        pushKey(tr, t, cur, 'linear');
        pushKey(tr, t + dur, { ...slotVars(spot.x, spot.z, spot.ry, cardScale * spot.s), o: spot.o, glow: 0 }, 'smooth');
      });
    }
  }

  for (const cb of beats) {
    const { beat, start: s, end: e } = cb;
    switch (beat.type) {
      case 'prologue': {
        camera = 'crown';
        break;
      }
      case 'scene': {
        if (beat.weather) weather = beat.weather;
        if (beat.terrain) terrain = beat.terrain;
        if (beat.timeOfDay) tod = beat.timeOfDay;
        if (beat.palette) palette = beat.palette;
        if (beat.camera) camera = beat.camera;
        else if (beat.weather === 'rain' || beat.weather === 'storm') camera = 'chronicle';
        layoutAt(s + 0.2, 1.2);
        break;
      }
      case 'layout': {
        layout = beat.preset;
        layoutAt(s, 1.15);
        break;
      }
      case 'card': {
        const id = beat.cardId;
        const card = byId.get(id);
        if (!card) break;
        const isNew = !revealTime.has(id) || revealTime.get(id) === s;
        if (!onStage.includes(id)) onStage.push(id);
        const track = tracks.get(id)!;
        const pose: CardPose = beat.pose ?? 'enter';
        // 入场目标位一律以"不含自身停靠/叠放状态"的槽位为准，否则会从屏幕外飞入
        const slotTarget = (() => {
          const idx = onStage.indexOf(id);
          const slots = computeSlots(layout, onStage.length, spacing);
          const slot = slots[idx] ?? { x: 0, z: 0, rot: 0 };
          const ov = moveOverrides.get(id);
          return slotVars(ov ? ov.x : slot.x, ov ? ov.z : slot.z, ov?.rot !== undefined ? (ov.rot * Math.PI) / 180 : slot.rot, cardScale);
        })();
        if (isNew) {
          const target = slotTarget;
          if (pose === 'slam') {
            pushKey(track, s, { ...target, y: 7.5, s: target.s * 1.55, o: 0, glow: 1.2, ry: target.ry + 0.7 }, 'linear');
            pushKey(track, s + 0.78, { ...target, glow: 0.35 }, 'back');
            pushKey(track, s + 1.6, { ...target, glow: 0.12 }, 'smooth');
          } else {
            // 从画面外侧滑入（距离按卡牌所在侧决定，避免从镜头背后飞过）
            const fromLeft = onStage.length % 2 === 0;
            const enterFrom = target.x + (target.x >= 0 ? 1 : -1) * 5.5 * (fromLeft ? 1 : 1);
            pushKey(track, s, { ...target, x: enterFrom, z: target.z + 1.2, o: 0, s: target.s * 0.92 }, 'linear');
            pushKey(track, s + 0.85, { ...target, glow: 0.18 }, 'smooth');
          }
        }
        if (beat.detail || pose === 'focus') {
          focusAt(s + 0.12, id, 0.95);
        } else {
          if (focusId && focusId !== id) focusAt(s, null, 0.7);
          if (pose === 'aside') {
            asideIds.add(id);
            layoutAt(s + 0.1, 0.9);
          } else if (pose === 'stack') {
            stackIds.add(id);
            layoutAt(s + 0.1, 1.0);
          } else if (pose === 'return') {
            asideIds.delete(id);
            stackIds.delete(id);
            layoutAt(s + 0.1, 0.9);
          } else {
            // enter 时其余卡轻微让位
            layoutAt(s + 0.1, 0.9);
          }
          const cam = beat.camera ?? (pose === 'slam' ? 'hero' : pose === 'stack' ? 'duel' : camera);
          camera = beat.camera ?? camera;
        }
        // 当前卡牌高光
        pushKey(track, s + 1.2, { ...sampleTrack(track, s + 1.2), glow: 0.28 }, 'smooth');
        break;
      }
      case 'move': {
        if (!onStage.includes(beat.cardId)) onStage.push(beat.cardId);
        moveOverrides.set(beat.cardId, { x: beat.x, z: beat.z, rot: beat.rot });
        layoutAt(s + 0.1, 1.0);
        break;
      }
      case 'effect': {
        if (beat.effect === 'rain' || beat.effect === 'storm') weather = beat.effect === 'storm' ? 'storm' : 'rain';
        break;
      }
      case 'outro': {
        focusAt(s, null, 0.6);
        layoutAt(s + 0.2, 1.4);
        break;
      }
      default:
        break;
    }
    // 未登场的卡保持隐藏
    for (const card of deck.cards) {
      if (!onStage.includes(card.id) && !revealTime.has(card.id)) {
        const tr = tracks.get(card.id)!;
        if (tr.keys.length === 0) {
          pushKey(tr, 0, { ...slotVars(0, 0, 0, cardScale), o: 0, y: -1.2 }, 'linear');
        }
      }
    }
    void e;
  }

  // 收尾：保证每条轨道最后有一个长驻关键帧
  for (const [, track] of tracks) {
    if (track.keys.length === 0) {
      pushKey(track, 0, { ...slotVars(0, 0, 0, cardScale), o: 0, y: -1.2 }, 'linear');
    }
  }
  /* ---- 3. 特效 / 场景的逐帧推导 ---- */
  const ambientTimeline: { t: number; weather: WeatherId; palette: PaletteId; tod: TimeOfDay; terrain: TerrainId }[] = [
    { t: 0, weather: stage.weather, palette: stage.palette, tod: stage.timeOfDay, terrain: stage.terrain },
  ];
  const transient: { effect: EffectId; start: number; end: number; target?: string; intensity: number; color?: string; key: string }[] = [];
  const titles: { kind: 'prologue' | 'outro'; start: number; end: number; title: string; subtitle?: string; lines?: string[] }[] = [];
  const captions: { start: number; end: number; text: string; style: 'subtitle' | 'quote' | 'chapter' }[] = [];

  for (const cb of beats) {
    const b = cb.beat;
    if (b.type === 'scene') {
      const prev = ambientTimeline[ambientTimeline.length - 1];
      ambientTimeline.push({
        t: cb.start,
        weather: b.weather ?? prev.weather,
        palette: b.palette ?? prev.palette,
        tod: b.timeOfDay ?? prev.tod,
        terrain: b.terrain ?? prev.terrain,
      });
    }
    if (b.type === 'effect') {
      transient.push({
        effect: b.effect, start: cb.start, end: cb.end,
        target: b.target, intensity: b.intensity ?? 1, color: b.color,
        key: `${b.id}-${b.effect}`,
      });
      if (b.effect === 'rain' || b.effect === 'storm' || b.effect === 'snow' || b.effect === 'fog') {
        const prev = ambientTimeline[ambientTimeline.length - 1];
        ambientTimeline.push({ ...prev, t: cb.start, weather: b.effect === 'storm' ? 'storm' : (b.effect as WeatherId) });
      }
    }
    if (b.type === 'prologue') titles.push({ kind: 'prologue', start: cb.start, end: cb.end, title: b.title, subtitle: b.subtitle });
    if (b.type === 'outro') titles.push({ kind: 'outro', start: cb.start, end: cb.end, title: b.title, subtitle: b.subtitle, lines: b.lines });
    if ((b.type === 'caption') || (b.caption && b.type !== 'prologue' && b.type !== 'outro')) {
      const text = b.type === 'caption' ? b.text : b.caption!;
      const style = (b.type === 'caption' ? b.style : b.captionStyle) ?? 'subtitle';
      if (text) captions.push({ start: cb.start, end: cb.end, text, style });
    }
  }

  // 讲解窗口：从 focus 幕开始，到下一张出牌幕结束
  const focusWindows: { cardId: string; start: number; end: number }[] = [];
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i].beat;
    if (b.type !== 'card') continue;
    if (!(b.pose === 'focus' || b.detail)) continue;
    let end = duration;
    for (let j = i + 1; j < beats.length; j++) {
      const nb = beats[j].beat;
      if (nb.type === 'card' || nb.type === 'outro' || nb.type === 'prologue') {
        end = beats[j].start;
        break;
      }
    }
    focusWindows.push({ cardId: b.cardId, start: beats[i].start, end: Math.max(beats[i].start + 1.4, end) });
  }

  const marks = beats.map((b) => b.start);

  function stateAt(time: number): FrameState {
    const t = Math.min(duration, Math.max(0, time));
    // 找到当前幕
    let bi = 0;
    for (let i = 0; i < beats.length; i++) {
      if (t >= beats[i].start && t < beats[i].end) { bi = i; break; }
      if (t >= beats[beats.length - 1].end) bi = beats.length - 1;
    }
    const cb = beats[bi];
    const beatProgress = cb ? (t - cb.start) / Math.max(0.001, cb.end - cb.start) : 0;

    // 场景参数
    let amb = ambientTimeline[0];
    for (const a of ambientTimeline) if (a.t <= t) amb = a;

    // 特效
    const effects: ActiveEffect[] = [];
    const transients = transient.filter((e) => t >= e.start - 0.2 && t <= e.end + 0.6);
    for (const e of transients) {
      const strength = smoothstep(e.start - 0.2, e.start + 0.7, t) * (1 - smoothstep(e.end - 0.3, e.end + 0.6, t));
      if (strength > 0.01) {
        effects.push({ key: e.key, effect: e.effect, intensity: e.intensity, start: e.start, end: e.end, target: e.target, color: e.color, strength });
      }
    }
    // 环境天气常驻
    if (amb.weather !== 'clear') {
      const kind: EffectId = amb.weather === 'storm' ? 'storm' : (amb.weather as EffectId);
      const changing = ambientTimeline.some((a) => a.t > t - 1.6 && a.t <= t && a.weather !== amb.weather);
      const strength = changing ? 0.6 : 1;
      effects.push({ key: `ambient-${kind}`, effect: kind, intensity: 1, start: 0, end: duration, strength });
    }

    // 字幕
    const cap = captions.find((c) => t >= c.start - 0.15 && t <= c.end + 0.25);
    const caption = cap
      ? {
        text: cap.text,
        style: cap.style,
        alpha: smoothstep(cap.start - 0.15, cap.start + 0.35, t) * (1 - smoothstep(cap.end - 0.25, cap.end + 0.25, t)),
        progress: Math.min(1, Math.max(0, (t - cap.start) / Math.max(0.4, (cap.text.length / 9)))),
      }
      : null;

    // 标题卡
    const titleWin = titles.find((x) => t >= x.start - 0.2 && t <= x.end + 0.4);
    const title = titleWin
      ? {
        kind: titleWin.kind,
        title: titleWin.title,
        subtitle: titleWin.subtitle,
        lines: titleWin.lines,
        alpha: smoothstep(titleWin.start - 0.2, titleWin.start + 0.9, t) * (1 - smoothstep(titleWin.end - 0.7, titleWin.end + 0.4, t)),
      }
      : null;

    // 卡牌
    const fw = focusWindows.find((w) => t >= w.start && t <= w.end) ?? null;
    const focusCardId: string | null = fw ? fw.cardId : null;
    const focusProgress = fw
      ? smoothstep(fw.start, fw.start + 1.05, t) * (1 - smoothstep(fw.end - 0.35, fw.end, t))
      : 0;
    const panel = fw
      ? smoothstep(fw.start + 0.45, fw.start + 1.3, t) * (1 - smoothstep(fw.end - 0.3, fw.end + 0.1, t))
      : 0;

    const cards: CardView[] = [];
    for (const card of deck.cards) {
      const v = sampleTrack(tracks.get(card.id), t);
      if (v.o < 0.01) continue;
      cards.push({
        ...v,
        cardId: card.id,
        card,
        focused: card.id === focusCardId,
      });
    }

    // 转场：每幕开头做 0.45s 的轻微压暗
    const localT = t - cb.start;
    const fade = cb.beat.transition === 'cut' || cb.beat.transition === 'sweep' ? 0 : 0.42 * (1 - smoothstep(0, 0.45, localT));

    return {
      time: t,
      duration,
      beatIndex: bi,
      beatProgress,
      layout,
      weather: amb.weather,
      terrain: amb.terrain,
      timeOfDay: amb.tod,
      palette: amb.palette,
      camera: sampleCamera(camKeysBuilt, t),
      cards,
      focus: { cardId: focusCardId, progress: focusProgress, panel },
      caption,
      title,
      effects,
      fade,
      aspect: ASPECT_META[(stage.aspect ?? '16:9') as AspectId].ratio,
      chapter: undefined,
    };
  }

  // 场景参数随 amb 变化，需要按 t 计算 —— 重新实现一个包装（保持闭包简洁）
  const baseStateAt = stateAt;
  const finalStateAt = (t: number): FrameState => {
    const st = baseStateAt(t);
    let amb = ambientTimeline[0];
    for (const a of ambientTimeline) if (a.t <= st.time) amb = a;
    return { ...st, weather: amb.weather, terrain: amb.terrain, timeOfDay: amb.tod, palette: amb.palette };
  };

  return { duration, beats, cards: deck.cards, stateAt: finalStateAt, marks };
}

/** 依据当前画面给出"讲解位"卡片应有的文字面板位置（供 UI 使用） */
export function focusPanelText(card: Card): string {
  return card.details || card.summary || '';
}

export const CARD_DIMENSIONS = { width: CARD_W, height: CARD_H };
