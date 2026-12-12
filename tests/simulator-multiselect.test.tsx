// @vitest-environment jsdom
/**
 * 2D 正交舞台的「全选卡牌」批量编辑：
 *   · 只在 renderMode='2d' 时出现全选按钮
 *   · 全选 → 属性面板切到批量模式
 *   · 调间距按倍数交给 spaceCards（锚点与关键帧处理在 useAnimationEditor）
 */
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimulatorControls } from '../src/simulator/SimulatorControls';
import { useAnimationEditor, type AnimationEditor } from '../src/simulator/useAnimationEditor';
import { useSimulator } from '../src/simulator/useSimulator';
import { DEFAULT_SIM_STATE, type SimCard, type SimulatorState } from '../src/simulator/types';

afterEach(cleanup);

const card = (id: string, x: number, y: number, selected = false): SimCard => ({
  id,
  card: { id: 'k-' + id, name: id, kind: 'person' },
  x, y, z: 0, rx: 0, ry: 0, rz: 0, s: 1, o: 1,
  selected,
});

function renderControls(state: SimulatorState) {
  const noop = () => {};
  const selectCards = vi.fn((_ids: string[]) => {});
  const spaceCards = vi.fn((_ids: string[], _kx: number, _ky: number) => {});
  const setCardsParam = vi.fn((_ids: string[], _property: string, _value: number) => {});
  render(createElement(SimulatorControls, {
    state,
    setCard: vi.fn(),
    addManyToLibrary: noop, dragToStage: noop, removeFromStage: noop, replaceStageCard: noop,
    setScalePreset: noop, applyScalePreset: noop, setDragCardId: noop,
    loadLibrary: noop, importingFromLibrary: false, libraryDecks: [], libraryError: null,
    addCard: () => 'x', selection: 'env', select: noop, selectCards, spaceCards, setCardsParam,
    applyLayout: () => null, reflowLayout: () => null, setAutoReflow: noop, restoreLayout: noop,
    edit: noop, showInspector: noop,
    saveTitle: '', setSaveTitle: noop, setEnv: noop, setCamera: noop,
    addText: () => 'x', removeText: noop, addLayer: () => 'x', removeLayer: noop,
    addEffect: () => 'x', removeEffect: noop, setSpeed: noop, reset: noop, onReplayCardEffect: noop,
  }));
  return { selectCards, spaceCards, setCardsParam };
}

const twoD = (cards: SimCard[], selectedCardId: string | null): SimulatorState => ({
  ...DEFAULT_SIM_STATE,
  env: { ...DEFAULT_SIM_STATE.env, renderMode: '2d' },
  cards,
  selectedCardId,
});

it('只有 2D 正交模式才显示全选按钮，点击后选中全部卡牌', () => {
  const cards = [card('a', 0, 1, true), card('b', -1, 0), card('c', 1, 0)];
  const { selectCards } = renderControls(twoD(cards, 'a'));
  fireEvent.click(screen.getByTitle('选中舞台上的全部卡牌，批量调间距 / 缩放'));
  expect(selectCards).toHaveBeenCalledWith(['a', 'b', 'c']);
});

it('3D 透视模式下没有全选按钮', () => {
  const cards = [card('a', 0, 1, true), card('b', -1, 0)];
  renderControls({ ...DEFAULT_SIM_STATE, cards, selectedCardId: 'a' });
  expect(screen.queryByTitle('选中舞台上的全部卡牌，批量调间距 / 缩放')).toBeNull();
});

it('全选后属性面板切到批量模式，拉滑块按倍数交给 spaceCards', () => {
  const cards = [card('a', 0, 0, true), card('b', -1, 0, true), card('c', 1, 0, true)];
  const { spaceCards } = renderControls(twoD(cards, 'a'));

  expect(screen.getByText('已选 3 张卡牌')).toBeTruthy();
  expect(screen.queryByDisplayValue('a')).toBeNull();   // 不再显示单卡的只读名称

  const slider = screen.getByLabelText('横向间距倍数') as HTMLInputElement;
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value: '1.2' } });
  expect(spaceCards).toHaveBeenLastCalledWith(['a', 'b', 'c'], 1.2, 1);
});

it('纵向滑块只影响纵向倍数', () => {
  const cards = [card('a', 0, 2.3, true), card('b', 0, 1.06, true)];
  const { spaceCards } = renderControls(twoD(cards, 'a'));

  const slider = screen.getByLabelText('纵向间距倍数') as HTMLInputElement;
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value: '0.5' } });
  expect(spaceCards).toHaveBeenLastCalledWith(['a', 'b'], 1, 0.5);
});

/* ------------------ 间距数学与关键帧：直接调 editor.spaceCards ------------------ */

function Host({ state, onReady }: { state: SimulatorState; onReady: (editor: AnimationEditor) => void }) {
  const editor = useAnimationEditor(useSimulator(state));
  onReady(editor);
  return null;
}

it('spaceCards 以选区中心拉开静态位置，不只是改当前帧', () => {
  const cards = [card('a', 0, 0), card('b', -1, 0), card('c', 1, 0)];
  const animation = {
    version: 1 as const, duration: 192, aspect: '16:9' as const, excluded: [],
    tracks: [{
      target: 'card:b', property: 'x',
      keys: [{ frame: 0, value: -1, curve: 'linear' as const }, { frame: 192, value: -1, curve: 'linear' as const }],
    }],
  };
  let api: AnimationEditor | null = null;
  render(createElement(Host, {
    state: { ...DEFAULT_SIM_STATE, cards, animation },
    onReady: (editor) => { api = editor; },
  }));

  act(() => { api!.spaceCards(['a', 'b', 'c'], 1.2, 1); });

  const x = (id: string) => api!.view.cards.find((c) => c.id === id)!.x;
  expect(x('a')).toBeCloseTo(0, 6);
  expect(x('b')).toBeCloseTo(-1.2, 6);
  expect(x('c')).toBeCloseTo(1.2, 6);

  // 轨道上第 0 帧与末帧必须一起改，否则播放到片尾会跳回原布局
  const keys = api!.animation.tracks.find((t) => t.target === 'card:b' && t.property === 'x')!.keys;
  expect(keys.find((k) => k.frame === 0)!.value).toBeCloseTo(-1.2, 6);
  expect(keys.find((k) => k.frame === 192)!.value).toBeCloseTo(-1.2, 6);
});

it('setCardsParam 统一缩放同时改静态值与所有关键帧', () => {
  const cards = [card('a', 0, 0), card('b', -1, 0)];
  const animation = {
    version: 1 as const, duration: 100, aspect: '16:9' as const, excluded: [],
    tracks: [{
      target: 'card:a', property: 's',
      keys: [{ frame: 0, value: 0.5, curve: 'linear' as const }, { frame: 100, value: 0.9, curve: 'linear' as const }],
    }],
  };
  let api: AnimationEditor | null = null;
  render(createElement(Host, {
    state: { ...DEFAULT_SIM_STATE, cards, animation },
    onReady: (editor) => { api = editor; },
  }));

  act(() => { api!.setCardsParam(['a', 'b'], 's', 0.7); });

  expect(api!.view.cards.find((c) => c.id === 'b')!.s).toBeCloseTo(0.7, 6);
  const keys = api!.animation.tracks.find((t) => t.target === 'card:a' && t.property === 's')!.keys;
  expect(keys.every((k) => k.value === 0.7)).toBe(true);
});
