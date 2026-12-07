/** 生成剪辑清单：给外部剪辑软件 / 人工剪辑使用的纯文本描述 */
import type { Project } from './schema';
import { CAMERA_META, EFFECT_META, LAYOUT_META, POSE_META, TERRAIN_META, TIME_META, WEATHER_META } from './schema';

export interface EditListBeat {
  index: number;
  start: number;
  end: number;
  duration: number;
  type: string;
  label: string;
  camera?: string;
  effects?: string[];
  caption?: string;
}

export interface EditList {
  title: string;
  duration: number;
  beats: EditListBeat[];
  text: string;
  srt: string;
}

function t(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function srtTime(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildEditList(project: Project): EditList {
  const cards = new Map(project.deck.cards.map((c) => [c.id, c]));
  const beats: EditListBeat[] = [];
  const subs: { start: number; end: number; text: string }[] = [];
  let cursor = 0;
  for (let i = 0; i < project.script.beats.length; i++) {
    const b = project.script.beats[i];
    const start = cursor;
    cursor += Math.max(0.3, b.duration ?? 3);
    const end = cursor;
    let label: string = b.type;
    let camera: string | undefined;
    const effects: string[] = [];
    let caption = b.caption;
    switch (b.type) {
      case 'prologue': label = `片头：${b.title}`; break;
      case 'outro': label = `片尾：${b.title}`; break;
      case 'scene':
        label = `场景：${b.weather ? WEATHER_META[b.weather].label : ''}${b.terrain ? ' / ' + TERRAIN_META[b.terrain].label : ''}${b.timeOfDay ? ' / ' + TIME_META[b.timeOfDay].label : ''}`;
        camera = b.camera ? CAMERA_META[b.camera].label : undefined;
        break;
      case 'card': {
        const c = cards.get(b.cardId);
        label = `出牌：${c?.name ?? b.cardId} · ${POSE_META[b.pose].label}${b.detail || b.pose === 'focus' ? '（放大讲解）' : ''}`;
        if (b.detail || b.pose === 'focus') camera = '讲解位';
        else camera = b.camera ? CAMERA_META[b.camera].label : undefined;
        break;
      }
      case 'caption':
        label = `旁白：${b.text.slice(0, 32)}`;
        caption = b.text;
        break;
      case 'effect':
        label = `特效：${EFFECT_META[b.effect].label}${b.target ? ` → ${cards.get(b.target)?.name ?? b.target}` : ''}`;
        effects.push(b.effect);
        break;
      case 'layout':
        label = `调度：${LAYOUT_META[b.preset].label}`;
        break;
      case 'move':
        label = `走位：${cards.get(b.cardId)?.name ?? b.cardId} → (${b.x}, ${b.z})`;
        break;
      default: break;
    }
    beats.push({ index: i + 1, start, end, duration: end - start, type: b.type, label, camera, effects, caption });

    // 字幕轨
    if (b.type === 'caption') subs.push({ start, end, text: b.text });
    else if (b.caption) subs.push({ start: start + 0.2, end: end - 0.1, text: b.caption });
    else if (b.type === 'prologue') subs.push({ start: start + 0.8, end: end - 0.2, text: b.title + (b.subtitle ? ` · ${b.subtitle}` : '') });
    else if (b.type === 'outro') subs.push({ start: start + 0.8, end: end - 0.2, text: b.title + (b.subtitle ? ` · ${b.subtitle}` : '') });
  }

  const lines: string[] = [];
  lines.push(`# ${project.title}`);
  lines.push(`牌组：${project.deck.title} · 卡牌 ${project.deck.cards.length} 张 · 总时长 ${cursor.toFixed(1)}s`);
  lines.push(`舞台：${LAYOUT_META[project.deck.stage.layout].label} / ${WEATHER_META[project.deck.stage.weather].label} / ${TERRAIN_META[project.deck.stage.terrain].label} / ${TIME_META[project.deck.stage.timeOfDay].label}`);
  lines.push('');
  lines.push('## 分镜');
  for (const b of beats) {
    lines.push(`${String(b.index).padStart(2, '0')}  ${t(b.start)} → ${t(b.end)}  (${b.duration.toFixed(1)}s)  ${b.label}${b.camera ? `  [机位:${b.camera}]` : ''}`);
    if (b.caption) lines.push(`                                     字幕：${b.caption}`);
  }
  lines.push('');
  lines.push('## 卡牌清单');
  for (const c of project.deck.cards) {
    lines.push(`- ${c.name}${c.subtitle ? `（${c.subtitle}）` : ''} [${c.kind}] ${c.summary ?? ''}`);
    if (c.details) lines.push(`  ${c.details.replace(/\n+/g, ' ').slice(0, 160)}…`);
  }

  const srt = subs
    .map((s, i) => `${i + 1}\n${srtTime(s.start)} --> ${srtTime(s.end)}\n${s.text}\n`)
    .join('\n');

  return { title: project.title, duration: cursor, beats, text: lines.join('\n'), srt };
}
