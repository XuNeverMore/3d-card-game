import { CARD_KIND_META, CARD_KINDS, type CardKind } from '../core/schema';

export { CARD_KIND_META, CARD_KINDS };

export const KIND_GLYPH: Record<CardKind, string> = {
  person: '侠', event: '变', place: '境', faction: '旗', artifact: '器', concept: '势',
};

export const KIND_META: Record<CardKind, { color: string; color2: string }> = {
  person: { color: '#8a5a3b', color2: '#3b2417' },
  event: { color: '#a3442f', color2: '#3a1812' },
  place: { color: '#4a6b57', color2: '#16241d' },
  faction: { color: '#3f5068', color2: '#141d28' },
  artifact: { color: '#8d7a44', color2: '#2c2415' },
  concept: { color: '#6b5a7a', color2: '#221b2a' },
};
