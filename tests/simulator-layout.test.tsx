// @vitest-environment jsdom
/**
 * 「排列」面板与 applyLayout：
 *   · 面板在 2D / 3D 都显示（布局与显示模式无关）
 *   · 无选中 → 排全部卡；有选中 → 只排选中的卡
 *   · 默认 allKeys：卡牌基础值与轨道上**所有**关键帧一起改（只改当前帧会在播放时跳回）
 *   · 撤销一次排列能整组还原
 */
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimulatorControls } from '../src/simulator/SimulatorControls';
import { useAnimationEditor, type AnimationEditor } from '../src/simulator/useAnimationEditor';
import { useSimulator } from '../src/simulator/useSimulator';
import { DEFAULT_SIM_STATE, type SimCard, type SimulatorState } from '../src/simulator/types';

afterEach(cleanup);

const card = (id: string, x: number, y: number, selected = false): SimCard => ({
  id,
  card: { id: 'k-' + id, name: id, kind: 'person' },
  x, y, z: 0, rx: 0, ry: 0, rz: 0, s: 0.5, o: 1,
  selected,
});

function renderControls(state: SimulatorState) {
  const noop = () => {};
  const applyLayout = vi.fn(() => null);
  render(createElement(SimulatorControls, {
    state,
    setCard: vi.fn(),
    addManyToLibrary: noop, dragToStage: noop, removeFromStage: noop, replaceStageCard: noop,
    setScalePreset: noop, applyScalePreset: noop, setDragCardId: noop,
    loadLibrary: noop, importingFromLibrary: false, libraryDecks: [], libraryError: null,
    addCard: () => 'x', selection: 'env', select: noop, selectCards: noop,
    spaceCards: noop, setCardsParam: noop, applyLayout, reflowLayout: () => null, setAutoReflow: noop, restoreLayout: noop,
    edit: noop, showInspector: noop,
    saveTitle: '', setSaveTitle: noop, setEnv: noop, setCamera: noop,
    addText: () => 'x', removeText: noop, addLayer: () => 'x', removeLayer: noop,
    addEffect: () => 'x', removeEffect: noop, setSpeed: noop, reset: noop, onReplayCardEffect: noop,
  }));
  return { applyLayout };
}

const three = () => [card('a', -1, 1), card('b', 0, 1), card('c', 1, 1)];

it('3D 下也显示排列区，且含 P0+P1 共 16 个布局缩略图', () => {
  const { container } = render(createElement('div', null, null));
  void container;
  renderControls({ ...DEFAULT_SIM_STATE, env: { ...DEFAULT_SIM_STATE.env, renderMode: '3d' }, cards: three() });
  expect(document.querySelector('.sim-layout-section')).toBeTruthy();
  expect(document.querySelectorAll('.sim-layout-chip').length).toBe(16);
  expect(screen.getByText('网格')).toBeTruthy();
  expect(screen.getByText('主次')).toBeTruthy();
  expect(screen.getByText('封面流')).toBeTruthy();
  expect(screen.getByText('时间轴')).toBeTruthy();
});

it('1 张卡时不显示排列区（单卡没有可排布的形态）', () => {
  renderControls({ ...DEFAULT_SIM_STATE, cards: [card('a', 0, 1)] });
  expect(document.querySelector('.sim-layout-section')).toBeNull();
});

it('点扇形 → 作用于全部舞台卡', async () => {
  const { applyLayout } = renderControls({ ...DEFAULT_SIM_STATE, cards: three() });
  fireEvent.click(screen.getByText('扇形'));
  // 面板参数变化后防抖 120ms 再重排
  await waitFor(() => expect(applyLayout).toHaveBeenCalledTimes(1));
  const [ids, opts] = applyLayout.mock.calls[0] as unknown as [string[], { layoutId: string; mode: string }];
  expect(ids).toEqual(['a', 'b', 'c']);
  expect(opts.layoutId).toBe('fan');
  expect(opts.mode).toBe('allKeys');
});

it('有选中时只排选中的卡', async () => {
  const cards = [card('a', -1, 1, true), card('b', 0, 1, true), card('c', 1, 1)];
  const { applyLayout } = renderControls({ ...DEFAULT_SIM_STATE, cards });
  fireEvent.click(screen.getByText('圆环'));
  await waitFor(() => expect(applyLayout).toHaveBeenCalledTimes(1));
  const [ids, opts] = applyLayout.mock.calls[0] as unknown as [string[], { layoutId: string }];
  expect(ids).toEqual(['a', 'b']);
  expect(opts.layoutId).toBe('ring');
});

/* ---------------------- applyLayout：写入与撤销 ---------------------- */

function Host({ state, onReady }: { state: SimulatorState; onReady: (e: AnimationEditor) => void }) {
  const sim = useSimulator(state);
  const editor = useAnimationEditor(sim);
  onReady(editor);
  return null;
}

function renderEditor(state: SimulatorState) {
  let api: AnimationEditor | null = null;
  render(createElement(Host, { state, onReady: (e) => { api = e; } }));
  return () => api!;
}

const animationWithKeys = (id: string) => ({
  version: 1 as const, duration: 100, aspect: '16:9' as const, excluded: [],
  tracks: [{
    target: 'card:' + id, property: 'x',
    keys: [{ frame: 0, value: -1.5, curve: 'linear' as const }, { frame: 100, value: 1.5, curve: 'linear' as const }],
  }],
});

it('applyLayout 默认连轨道上所有关键帧一起改', () => {
  const cards = [card('a', -1.5, 1), card('b', 0, 1), card('c', 1.5, 1)];
  const get = renderEditor({ ...DEFAULT_SIM_STATE, cards, animation: animationWithKeys('a') });

  act(() => { get().applyLayout(['a', 'b', 'c'], { layoutId: 'grid', params: { cols: 3 }, fit: 'fixed', baseScale: 0.5 }); });

  const api = get();
  const base = api.view.cards.find((c) => c.id === 'a')!;
  const keys = api.animation.tracks.find((t) => t.target === 'card:a' && t.property === 'x')!.keys;
  expect(keys.length).toBe(2);
  expect(keys[0].value).toBeCloseTo(base.x, 9);
  expect(keys[1].value).toBeCloseTo(base.x, 9);
  // 网格 3 列：左右两张对称
  expect(api.view.cards.find((c) => c.id === 'a')!.x).toBeCloseTo(-(api.view.cards.find((c) => c.id === 'c')!.x), 9);
});

it('mode=base 时不动已有轨道', () => {
  const cards = [card('a', -1.5, 1), card('b', 0, 1), card('c', 1.5, 1)];
  const get = renderEditor({ ...DEFAULT_SIM_STATE, cards, animation: animationWithKeys('a') });

  act(() => { get().applyLayout(['a', 'b', 'c'], { layoutId: 'grid', params: { cols: 3 }, fit: 'fixed', baseScale: 0.5, mode: 'base' }); });

  const keys = get().animation.tracks.find((t) => t.target === 'card:a' && t.property === 'x')!.keys;
  expect(keys[0].value).toBe(-1.5);
  expect(keys[1].value).toBe(1.5);
});

it('restoreLayout 把位姿与轨道一起还原（撤销一次排列）', () => {
  const cards = [card('a', -1.5, 1), card('b', 0, 1), card('c', 1.5, 1)];
  const get = renderEditor({ ...DEFAULT_SIM_STATE, cards, animation: animationWithKeys('a') });

  let snap: ReturnType<AnimationEditor['applyLayout']> = null;
  act(() => { snap = get().applyLayout(['a', 'b', 'c'], { layoutId: 'fan', fit: 'fixed' }); });
  expect(snap).toBeTruthy();
  expect(get().view.cards.find((c) => c.id === 'a')!.rz).not.toBe(0);

  act(() => { get().restoreLayout(snap!.snapshot); });
  const api = get();
  expect(api.view.cards.find((c) => c.id === 'a')!.x).toBeCloseTo(-1.5, 9);
  expect(api.view.cards.find((c) => c.id === 'a')!.rz).toBe(0);
  const keys = api.animation.tracks.find((t) => t.target === 'card:a' && t.property === 'x')!.keys;
  expect(keys[0].value).toBe(-1.5);
  expect(keys[1].value).toBe(1.5);
});

it('选中的卡少于全部时，布局以选区中心为锚点，其余卡不动', () => {
  const cards = [card('far', 6, 3), card('a', -1, 1, true), card('b', 1, 1, true)];
  const get = renderEditor({ ...DEFAULT_SIM_STATE, cards });
  const api = get();

  act(() => { api.applyLayout(['a', 'b'], { layoutId: 'list', params: { direction: 'horizontal' }, fit: 'fixed' }); });

  const view = get().view;
  expect(view.cards.find((c) => c.id === 'far')!.x).toBe(6);
  const a = view.cards.find((c) => c.id === 'a')!;
  const b = view.cards.find((c) => c.id === 'b')!;
  expect((a.x + b.x) / 2).toBeCloseTo(0, 6);
  expect(b.x).toBeGreaterThan(a.x);
});
