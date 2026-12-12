// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useAnimationEditor } from '../src/simulator/useAnimationEditor';
import { useSimulator } from '../src/simulator/useSimulator';
import { emptyAnimation, FPS, type Patch } from '../src/simulator/animation';
import { DEFAULT_SIM_STATE, type SimCard, type SimulatorState } from '../src/simulator/types';
import { SAND_CYCLE } from '../src/fx/duration';

const card: SimCard = {
  id: 'c1',
  card: { id: 'k1', name: '测试卡', kind: 'person' },
  x: 0, y: 3, z: 0, rx: 0, ry: 0, rz: 0, s: 1, o: 1,
  selected: true,
};

function setup(duration = 100, cardOverrides?: Partial<SimCard>) {
  const initial: Partial<SimulatorState> = {
    ...DEFAULT_SIM_STATE,
    cards: [{ ...card, ...cardOverrides }],
    selectedCardId: 'c1',
    animation: { ...emptyAnimation(), duration },
  };
  let editor!: ReturnType<typeof useAnimationEditor>;
  const wrapper = ({ children }: { children: ReactNode }) => {
    const sim = useSimulator(initial);
    editor = useAnimationEditor(sim);
    return createElement('div', null, children);
  };
  renderHook(() => null, { wrapper });
  return { get editor() { return editor; } };
}

afterEach(cleanup);

describe('模拟器自动延长动画片尾', () => {
  it('打开被截断的旧存档时自动补足沙化时长', () => {
    const harness = setup(150, { cardFx: 'sand-sweep' });
    expect(harness.editor.animation.duration).toBe(Math.ceil(SAND_CYCLE * FPS));
  });

  it('用户之后手动缩短时间轴不会被自动改回', () => {
    const harness = setup(150, { cardFx: 'sand-sweep' });
    expect(harness.editor.animation.duration).toBe(Math.ceil(SAND_CYCLE * FPS));
    act(() => harness.editor.update((animation) => ({ ...animation, duration: 100 })));
    expect(harness.editor.animation.duration).toBe(100);
  });

  it('当前帧挂上沙化时创建关键帧，并把片尾延长到自然结束', () => {
    const harness = setup();
    act(() => harness.editor.seek(60));
    act(() => harness.editor.edit('card:c1', { cardFx: 'sand-sweep' }));
    const animation = harness.editor.animation;
    expect(animation.duration).toBe(Math.ceil(60 + SAND_CYCLE * FPS));
    const track = animation.tracks.find((item) => item.target === 'card:c1' && item.property === 'cardFx');
    expect(track?.keys.map((key) => [key.frame, key.value])).toEqual([[0, null], [60, 'sand-sweep']]);
  });

  it('速度调慢时继续延长，调快时不缩短用户时间轴', () => {
    const harness = setup();
    act(() => harness.editor.seek(60));
    act(() => harness.editor.edit('card:c1', { cardFx: 'sand-sweep' }));
    const normalEnd = harness.editor.animation.duration;
    act(() => harness.editor.edit('card:c1', { cardFxParams: { speed: 0.5 } } as unknown as Patch));
    expect(harness.editor.animation.duration).toBe(Math.ceil(60 + SAND_CYCLE * 2 * FPS));
    expect(harness.editor.animation.duration).toBeGreaterThan(normalEnd);
    act(() => harness.editor.edit('card:c1', { cardFxParams: { speed: 2.5 } } as unknown as Patch));
    expect(harness.editor.animation.duration).toBe(Math.ceil(60 + SAND_CYCLE * 2 * FPS));
  });

  it('退场特效按速度参数计算片尾', () => {
    const harness = setup();
    act(() => harness.editor.seek(60));
    act(() => harness.editor.edit('card:c1', { cardFx: 'particle-dissolve', cardFxParams: { releaseSpeed: 2, driftSpeed: 2 } } as unknown as Patch));
    expect(harness.editor.animation.duration).toBe(Math.ceil(60 + 4.6 / 2 * FPS));
  });

  it('循环型特效不改变动画时长', () => {
    const harness = setup(100);
    act(() => harness.editor.seek(60));
    act(() => harness.editor.edit('card:c1', { cardFx: 'float' }));
    expect(harness.editor.animation.duration).toBe(100);
  });

  it('时间轴直接打 cardFx 关键帧也会补足片尾', () => {
    const harness = setup();
    act(() => harness.editor.seek(60));
    act(() => harness.editor.key('card:c1', ['cardFx'], { cardFx: 'sand-sweep' }));
    expect(harness.editor.animation.duration).toBe(Math.ceil(60 + SAND_CYCLE * FPS));
  });

  it('单次特效按播放次数延长片尾，并在当前帧记录起点', () => {
    const harness = setup();
    act(() => harness.editor.seek(60));
    act(() => harness.editor.edit('card:c1', { cardSingleFx: { id: 'sand-sweep', repeat: 3 } } as unknown as Patch));
    expect(harness.editor.animation.duration).toBe(Math.ceil(60 + SAND_CYCLE * 3 * FPS));
    const track = harness.editor.animation.tracks.find((item) => item.property === 'cardFx');
    expect(track?.keys.at(-1)).toMatchObject({ frame: 60, value: 'sand-sweep' });
  });

  it('循环特效只有设置持续时长时才延长片尾', () => {
    const harness = setup(100);
    act(() => harness.editor.seek(60));
    act(() => harness.editor.edit('card:c1', { cardLoopFx: [{ id: 'float' }, { id: 'blue-aura', duration: 5 }] } as unknown as Patch));
    expect(harness.editor.animation.duration).toBe(Math.ceil(60 + 5 * FPS));
  });

  it('已有更长的时间轴不会被缩短', () => {
    const harness = setup(900);
    act(() => harness.editor.edit('card:c1', { cardFx: 'sand-sweep' }));
    expect(harness.editor.animation.duration).toBe(900);
  });
});
