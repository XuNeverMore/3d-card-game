/**
 * 校验与规整：所有进入系统的牌组 / 剧本都必须先过一遍这里。
 * agent 生成的 JSON 往往有缺字段、时长非法、引用不存在的卡牌等问题，这里统一兜底。
 */
import { z } from 'zod';
import {
  CARD_KINDS, EFFECTS, LAYOUTS, CAMERA_PRESETS, PALETTES, TERRAINS, TIMES, WEATHERS, ASPECTS,
  DEFAULT_STAGE, DEFAULT_THEME,
  type Beat, type Card, type Deck, type Project, type Script, type Stage, type Theme,
} from './schema';
import { slugify } from './canonical';

const zStat = z.object({ label: z.string().max(16), value: z.string().max(24) });
/** 水墨插画配置：必须声明进 schema，否则 parseProject 会把这些字段剥掉 */
const zInkArt = z.object({
  series: z.string().max(64),
  variant: z.string().max(64),
  palette: z.enum(PALETTES).catch('ink'),
  customColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  animated: z.boolean().optional(),
});

export const CardSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  kind: z.enum(CARD_KINDS).catch('concept'),
  name: z.string().min(1).max(48),
  subtitle: z.string().max(48).optional(),
  era: z.string().max(48).optional(),
  tags: z.array(z.string().max(16)).max(8).optional(),
  summary: z.string().max(120).optional(),
  details: z.string().max(6000).optional(),
  stats: z.array(zStat).max(3).optional(),
  portrait: z.string().max(4_500_000).optional(),
  video: z.string().regex(/^\/api\/card-media\/[a-f0-9]{64}\.(mp4|webm)$/).optional(),
  color: z.string().max(32).optional(),
  weather: z.enum(WEATHERS).optional(),
  terrain: z.enum(TERRAINS).optional(),
  caption: z.string().max(48).optional(),
  styleId: z.string().max(64).optional(),
  frontInk: zInkArt.optional(),
  backInk: zInkArt.optional(),
});

const beatBase = {
  voiceover: z.string().regex(/^\/audio\/[a-zA-Z0-9_/-]+\.(mp3|wav|ogg)$/).optional().catch(undefined),
  id: z.string().optional(),
  duration: z.number().optional(),
  caption: z.string().max(200).optional(),
  captionStyle: z.enum(['subtitle', 'quote', 'chapter']).optional(),
  transition: z.enum(['fade', 'cut', 'sweep', 'rise']).optional(),
  note: z.string().max(500).optional(),
};

export const BeatSchema = z.discriminatedUnion('type', [
  z.object({ ...beatBase, type: z.literal('prologue'), title: z.string().max(60), subtitle: z.string().max(120).optional() }),
  z.object({
    ...beatBase, type: z.literal('scene'),
    weather: z.enum(WEATHERS).optional(), terrain: z.enum(TERRAINS).optional(),
    timeOfDay: z.enum(TIMES).optional(), palette: z.enum(PALETTES).optional(),
    camera: z.enum(CAMERA_PRESETS).optional(),
  }),
  z.object({
    ...beatBase, type: z.literal('card'), cardId: z.string(),
    pose: z.enum(['enter', 'focus', 'stack', 'aside', 'return', 'slam']).catch('enter'),
    camera: z.enum(CAMERA_PRESETS).optional(), detail: z.boolean().optional(),
  }),
  z.object({ ...beatBase, type: z.literal('caption'), text: z.string().max(400), style: z.enum(['subtitle', 'quote', 'chapter']).optional() }),
  z.object({
    ...beatBase, type: z.literal('effect'), effect: z.enum(EFFECTS),
    target: z.string().optional(), intensity: z.number().min(0).max(2).optional(), color: z.string().optional(),
  }),
  z.object({ ...beatBase, type: z.literal('layout'), preset: z.enum(LAYOUTS) }),
  z.object({ ...beatBase, type: z.literal('move'), cardId: z.string(), x: z.number(), z: z.number(), rot: z.number().optional() }),
  z.object({ ...beatBase, type: z.literal('outro'), title: z.string().max(60), subtitle: z.string().max(160).optional(), lines: z.array(z.string().max(120)).max(8).optional() }),
]);

export const ScriptSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1).max(80),
  logline: z.string().max(300).optional(),
  beats: z.array(BeatSchema).min(1).max(400),
  options: z.object({
    captions: z.boolean().optional(),
    autoCamera: z.boolean().optional(),
    fps: z.number().min(12).max(60).optional(),
  }).optional(),
});

export const ThemeSchema = z.object({
  name: z.string().max(40).catch(DEFAULT_THEME.name),
  palette: z.enum(PALETTES).catch(DEFAULT_THEME.palette),
  preset: z.enum(['ink', 'scroll', 'bronze', 'night']).catch(DEFAULT_THEME.preset),
  accent: z.string().max(32).catch(DEFAULT_THEME.accent),
  paper: z.string().max(32).catch(DEFAULT_THEME.paper),
  fontHeading: z.string().max(200).catch(DEFAULT_THEME.fontHeading),
  fontBody: z.string().max(200).catch(DEFAULT_THEME.fontBody),
});

export const StageSchema = z.object({
  layout: z.enum(LAYOUTS).catch(DEFAULT_STAGE.layout),
  camera: z.enum(CAMERA_PRESETS).catch(DEFAULT_STAGE.camera),
  weather: z.enum(WEATHERS).catch(DEFAULT_STAGE.weather),
  terrain: z.enum(TERRAINS).catch(DEFAULT_STAGE.terrain),
  timeOfDay: z.enum(TIMES).catch(DEFAULT_STAGE.timeOfDay),
  palette: z.enum(PALETTES).catch(DEFAULT_STAGE.palette),
  spacing: z.number().min(0.4).max(3).catch(1),
  cardScale: z.number().min(0.5).max(2).catch(1),
  showLabels: z.boolean().catch(true),
  vignette: z.number().min(0).max(1).catch(0.55),
  aspect: z.enum(ASPECTS).optional(),
  backdropInk: zInkArt.optional(),
});

export const DeckSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1).max(80),
  subtitle: z.string().max(120).optional(),
  era: z.string().max(60).optional(),
  theme: ThemeSchema.optional(),
  stage: StageSchema.optional(),
  cards: z.array(CardSchema).min(1).max(120),
});

export const ProjectSchema = z.object({
  schemaVersion: z.number().optional(),
  id: z.string().optional(),
  title: z.string().max(80).optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  deck: DeckSchema,
  script: ScriptSchema,
  cover: z.string().optional(),
});

/* --------------------------- 语义层：去重、补 ID --------------------------- */

export const MIN_BEAT = 0.3;
export const MAX_BEAT = 60;

export function normalizeCard(raw: z.infer<typeof CardSchema>, index: number): Card {
  const id = raw.id?.trim() || slugify(`${raw.kind}-${raw.name}`, 'card');
  return {
    ...raw,
    id: normalizeId(id, `card-${index}`),
    kind: raw.kind,
    name: raw.name.trim(),
    stats: (raw.stats ?? []).filter((s) => s.label && s.value).slice(0, 3),
    tags: (raw.tags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 8),
  };
}

export function normalizeId(id: string, fallback: string): string {
  const cleaned = id.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned.length >= 1 ? cleaned : fallback;
}

export function normalizeBeat(raw: Beat, index: number, cardIds: Set<string>): Beat {
  const beat = { ...raw } as Beat;
  (beat as { id: string }).id = beat.id?.trim() || `b${index + 1}`;
  beat.duration = clampDuration(beat.duration ?? defaultDuration(beat));
  if (!beat.transition) beat.transition = 'fade';
  if (beat.type === 'card' && !cardIds.has(beat.cardId)) {
    // 引用不存在的卡牌时，替换为旁白，避免整段渲染崩溃
    const text = beat.caption ?? `（缺失卡牌：${beat.cardId}）`;
    return { id: beat.id, duration: beat.duration, transition: beat.transition, voiceover: beat.voiceover, type: 'caption', text, style: 'subtitle' } as Beat;
  }
  return beat;
}

export function clampDuration(d: number): number {
  if (!Number.isFinite(d)) return 3;
  return Math.min(MAX_BEAT, Math.max(MIN_BEAT, Math.round(d * 10) / 10));
}

export function defaultDuration(beat: Partial<Beat> & { type: string }): number {
  switch (beat.type) {
    case 'prologue': return 4;
    case 'outro': return 6;
    case 'scene': return 2.5;
    case 'card': return (beat as { pose?: string }).pose === 'focus' ? 8 : 4;
    case 'caption': return 4;
    case 'effect': return 4;
    case 'layout': return 2;
    case 'move': return 2;
    default: return 3;
  }
}

export function normalizeScript(raw: z.infer<typeof ScriptSchema>, deckTitle: string, cardIds: Set<string>): Script {
  const beats = raw.beats.map((b, i) => normalizeBeat(b as Beat, i, cardIds));
  return {
    id: raw.id ?? slugify(`script-${raw.title}`, 'script'),
    title: raw.title || deckTitle,
    logline: raw.logline,
    beats,
    options: { captions: true, autoCamera: true, fps: 30, ...raw.options },
  };
}

export function normalizeDeck(raw: z.infer<typeof DeckSchema>): Deck {
  const cards = raw.cards.map(normalizeCard);
  const seen = new Set<string>();
  for (const c of cards) {
    let id = c.id;
    let n = 2;
    while (seen.has(id)) id = `${c.id}-${n++}`;
    c.id = id;
    seen.add(id);
  }
  const stage: Stage = { ...DEFAULT_STAGE, ...(raw.stage ?? {}) } as Stage;
  const theme: Theme = { ...DEFAULT_THEME, ...(raw.theme ?? {}) } as Theme;
  return {
    id: raw.id ?? slugify(`deck-${raw.title}`, 'deck'),
    title: raw.title,
    subtitle: raw.subtitle,
    era: raw.era,
    theme,
    stage,
    cards,
  };
}

export interface ParseResult {
  ok: boolean;
  project?: Project;
  issues: string[];
  warnings: string[];
}

/** 主入口：接受任意 JSON（或 agent 返回的字符串），输出可渲染的 Project */
export function parseProject(input: unknown): ParseResult {
  const issues: string[] = [];
  const warnings: string[] = [];
  let data = input;
  if (typeof data === 'string') {
    const extracted = extractJson(data);
    if (!extracted) return { ok: false, issues: ['没有在文本中找到 JSON 对象'], warnings };
    data = extracted;
  }
  // 兼容 agent 直接输出 { deck, script } 或 { project }
  if (data && typeof data === 'object' && 'project' in (data as object)) data = (data as { project: unknown }).project;
  if (data && typeof data === 'object' && !('deck' in (data as object)) && 'cards' in (data as object)) {
    data = { deck: data, script: (data as { script?: unknown }).script };
  }
  const parsed = ProjectSchema.safeParse(data);
  if (!parsed.success) {
    for (const issue of parsed.error.issues.slice(0, 12)) {
      issues.push(`${issue.path.join('.') || '(root)'}: ${issue.message}`);
    }
    return { ok: false, issues, warnings };
  }
  const deck = normalizeDeck(parsed.data.deck);
  const ids = new Set(deck.cards.map((c) => c.id));
  const script = normalizeScript(parsed.data.script, deck.title, ids);
  const unused = deck.cards.filter((c) => !script.beats.some((b) => (b as { cardId?: string }).cardId === c.id));
  if (unused.length) warnings.push(`${unused.length} 张卡未在剧本中使用：${unused.map((c) => c.name).join('、')}`);
  if (!script.beats.some((b) => b.type === 'prologue')) warnings.push('剧本没有片头（prologue），成片会直接从第一幕开始');
  const now = new Date().toISOString();
  const project: Project = {
    schemaVersion: 1,
    id: parsed.data.id ?? slugify(`project-${deck.title}`, 'project'),
    title: parsed.data.title ?? deck.title,
    createdAt: parsed.data.createdAt ?? now,
    updatedAt: now,
    deck,
    script,
    cover: parsed.data.cover,
  };
  return { ok: true, project, issues, warnings };
}

/** 从 agent 回复中抽取最外层 JSON（容忍 ```json 代码块与前后说明文字） */
export function extractJson(text: string): unknown | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fenced?.[1], text];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const trimmed = candidate.trim();
    const start = trimmed.indexOf('{');
    if (start < 0) continue;
    const end = trimmed.lastIndexOf('}');
    if (end <= start) continue;
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      /* 继续尝试下一个 */
    }
  }
  return null;
}
