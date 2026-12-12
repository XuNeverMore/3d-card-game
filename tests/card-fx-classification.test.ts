import { describe, expect, it } from 'vitest';
import { bindingActive, bindingDuration, cardFxBindings, cardFxKind, clampFxRepeat } from '../src/fx/cardFx';
import { SAND_CYCLE } from '../src/fx/duration';

describe('卡牌特效分类与播放规则', () => {
  it('火焰和浮动属于循环，沙化和刀光属于单次', () => {
    expect(cardFxKind('float')).toBe('loop');
    expect(cardFxKind('blue-aura')).toBe('loop');
    expect(cardFxKind('sand-sweep')).toBe('once');
    expect(cardFxKind('arc-light')).toBe('once');
    expect(cardFxKind('blade-cut')).toBe('once');
  });

  it('旧单特效存档自动归入对应分类', () => {
    expect(cardFxBindings({ cardFx: 'float' }).loops.map((item) => item.id)).toEqual(['float']);
    expect(cardFxBindings({ cardFx: 'sand-sweep' }).single?.id).toBe('sand-sweep');
  });

  it('多个循环特效保留，单次特效只保留新数据里的一个', () => {
    const result = cardFxBindings({
      cardFx: 'sand-sweep',
      cardLoopFx: [{ id: 'float' }, { id: 'blue-aura' }, { id: 'sand-sweep' }],
      cardSingleFx: { id: 'arc-light', repeat: 3 },
    });
    expect(result.loops.map((item) => item.id)).toEqual(['float', 'blue-aura']);
    expect(result.single?.id).toBe('arc-light');
  });

  it('单次特效总时长等于每轮自然时长乘播放次数', () => {
    const binding = { id: 'sand-sweep' as const, repeat: 3, params: { speed: 2 } };
    expect(bindingDuration(binding)).toBeCloseTo(SAND_CYCLE / 2 * 3);
    expect(bindingActive(binding, SAND_CYCLE / 2 * 3 - 0.01)).toBe(true);
    expect(bindingActive(binding, SAND_CYCLE / 2 * 3)).toBe(false);
  });

  it('循环特效不设时长时一直活跃，设时长后到点结束', () => {
    expect(bindingDuration({ id: 'float' })).toBe(0);
    expect(bindingActive({ id: 'float' }, 999)).toBe(true);
    expect(bindingActive({ id: 'float', duration: 5 }, 4.99)).toBe(true);
    expect(bindingActive({ id: 'float', duration: 5 }, 5)).toBe(false);
  });

  it('播放次数始终收敛到 1..99', () => {
    expect(clampFxRepeat(0)).toBe(1);
    expect(clampFxRepeat(3.4)).toBe(3);
    expect(clampFxRepeat(100)).toBe(99);
  });
});
