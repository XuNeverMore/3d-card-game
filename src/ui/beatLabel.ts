import {
  EFFECT_META, LAYOUT_META, POSE_META, WEATHER_META, type Beat,
} from '../core/schema';

/** 分镜的一句话摘要（时间轴、检查器、剪辑清单共用） */
export function beatLabel(b: Beat): string {
  switch (b.type) {
    case 'prologue': return `片头 · ${b.title}`;
    case 'outro': return `片尾 · ${b.title}`;
    case 'scene': return `场景 · ${b.weather ? WEATHER_META[b.weather].label : '延续'}`;
    case 'card': return `出牌 · ${POSES[b.pose]}`;
    case 'caption': return `旁白 · ${b.text.slice(0, 14)}`;
    case 'effect': return `特效 · ${EFFECT_META[b.effect].label}`;
    case 'layout': return `调度 · ${LAYOUT_META[b.preset].label}`;
    case 'move': return `走位 · ${b.cardId}`;
    default: return '未知';
  }
}

const POSES = POSE_META;
