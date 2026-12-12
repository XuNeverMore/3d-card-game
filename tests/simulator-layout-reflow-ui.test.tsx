// @vitest-environment jsdom
/**
 * 阶段 2 后半：面板「一键重排」+ autoReflow 开关 + 当前布局参数回填。
 *
 * 验收口径（docs/卡牌排列布局设计与接口方案.md §5.2 / §6.2 / §10 阶段 2）：
 *   · 一键重排按 state.layout 记住的参数重新套用，强制 allKeys
 *   · 有非常量轨道时先确认再执行；取消则不改动画
 *   · 开关只改 layout.autoReflow，其余契约字段不动
 *   · 载入存档后展开参数用已保存值回填，不用默认值覆盖存档参数
 */
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimulatorControls } from '../src/simulator/SimulatorControls';
import { useAnimationEditor, type AnimationEditor } from '../src/simulator/useAnimationEditor';
import { useSimulator } from '../src/simulator/useSimulator';
import { DEFAULT_SIM_STATE, type SimCard, type SimulatorState } from '../src/simulator/types';
import type { SimLayoutState } from '../src/core/layoutState';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const card = (id: string, x: number): SimCard => ({
  id, card: { id: 'k-' + id, name: id, kind: 'person' },
  x, y: 1, z: 0, rx: 0, ry: 0, rz: 0, s: 0.5, o: 1, selected: false,
});
const three = () => [card('a', -1), card('b', 0), card('c', 1)];

const fanLayout: SimLayoutState = {
  id: 'fan', builder: 'fan', params: { spanX: 0.7, spacingX: 1.35 }, order: 'x',
};

function renderControls(state: SimulatorState, extra: {
  reflowBlocked?: boolean;
  reflowLayout?: () => null;
  setAutoReflow?: (v: boolean) => void;
} = {}) {
  const noop = () => {};
  const applyLayout = vi.fn(() => null);
  const reflowLayout = vi.fn(extra.reflowLayout ?? (() => null));
  const setAutoReflow = vi.fn(extra.setAutoReflow ?? noop);
  render(createElement(SimulatorControls, {
    state,
    setCard: vi.fn(),
    addManyToLibrary: noop, dragToStage: noop, removeFromStage: noop, replaceStageCard: noop,
    setScalePreset: noop, applyScalePreset: noop, setDragCardId: noop,
    loadLibrary: noop, importingFromLibrary: false, libraryDecks: [], libraryError: null,
    addCard: () => 'x', selection: 'env', select: noop, selectCards: noop, spaceCards: noop, setCardsParam: noop,
    applyLayout, reflowLayout, setAutoReflow, restoreLayout: noop,
    edit: noop, showInspector: noop,
    saveTitle: '', setSaveTitle: noop, setEnv: noop, setCamera: noop,
    addText: () => 'x', removeText: noop, addLayer: () => 'x', removeLayer: noop,
    addEffect: () => 'x', removeEffect: noop, setSpeed: noop, reset: noop, onReplayCardEffect: noop,
  }));
  return { applyLayout, reflowLayout, setAutoReflow };
}

/* --------------------------- 一键重排 / 开关 UI --------------------------- */

it('有当前布局时显示一键重排与自动重排开关；没有布局时不显示', () => {
  renderControls({ ...DEFAULT_SIM_STATE, cards: three(), layout: fanLayout });
  expect(screen.getByText('一键重排')).toBeTruthy();
  expect(screen.getByLabelText('增删卡自动重排')).toBeTruthy();
  cleanup();

  renderControls({ ...DEFAULT_SIM_STATE, cards: three() });
  expect(document.querySelector('.sim-layout-status')).toBeNull();
  expect(screen.queryByText('一键重排')).toBeNull();
});

it('autoReflow 缺省视为开启，显式 false 时开关关闭', () => {
  renderControls({ ...DEFAULT_SIM_STATE, cards: three(), layout: fanLayout });
  expect((screen.getByLabelText('增删卡自动重排') as HTMLInputElement).checked).toBe(true);
  cleanup();

  renderControls({ ...DEFAULT_SIM_STATE, cards: three(), layout: { ...fanLayout, autoReflow: false } });
  expect((screen.getByLabelText('增删卡自动重排') as HTMLInputElement).checked).toBe(false);
});

it('点一键重排调用 onReflow，没有动画时不弹确认', () => {
  const confirmSpy = vi.fn(() => true);
  vi.stubGlobal('confirm', confirmSpy);
  const { reflowLayout } = renderControls({ ...DEFAULT_SIM_STATE, cards: three(), layout: fanLayout });

  fireEvent.click(screen.getByText('一键重排'));
  expect(reflowLayout).toHaveBeenCalledTimes(1);
  expect(confirmSpy).not.toHaveBeenCalled();
});

it('有非常量轨道时：取消确认不重排，确认后重排一次', () => {
  const animation = {
    version: 1 as const, duration: 100, aspect: '16:9' as const, excluded: [],
    tracks: [{ target: 'card:a', property: 'x',
      keys: [{ frame: 0, value: -1, curve: 'linear' as const }, { frame: 100, value: 1, curve: 'linear' as const }] }],
  };
  const state = { ...DEFAULT_SIM_STATE, cards: three(), animation, layout: fanLayout };
  vi.stubGlobal('confirm', vi.fn(() => false));
  const { reflowLayout: cancelled } = renderControls(state);
  expect(screen.getByText('该卡有动画，重排需手动确认')).toBeTruthy();
  fireEvent.click(screen.getByText('一键重排'));
  expect(cancelled).not.toHaveBeenCalled();
  cleanup();
  vi.unstubAllGlobals();

  const confirmSpy = vi.fn(() => true);
  vi.stubGlobal('confirm', confirmSpy);
  const { reflowLayout: confirmed } = renderControls(state);
  fireEvent.click(screen.getByText('一键重排'));
  expect(confirmSpy).toHaveBeenCalledTimes(1);
  expect(confirmed).toHaveBeenCalledTimes(1);
});

it('开关切换把值传给 setAutoReflow，不动其它布局字段', () => {
  const { setAutoReflow } = renderControls({ ...DEFAULT_SIM_STATE, cards: three(), layout: fanLayout });
  fireEvent.click(screen.getByLabelText('增删卡自动重排'));
  expect(setAutoReflow).toHaveBeenCalledWith(false);
  // 面板仍是「布局：扇形 · 当前 3 张」，缩略图高亮不变
  expect(screen.getByText(/布局：扇形 · 当前 3 张/)).toBeTruthy();
  expect(document.querySelector('.sim-layout-chip.on')?.textContent).toContain('扇形');
});

it('自定义布局定义已删除时一键重排禁用（不猜测位姿）', () => {
  renderControls({ ...DEFAULT_SIM_STATE, cards: three(),
    layout: { id: 'my-fan', builder: 'fan', params: {}, order: 'x' } });
  expect(screen.getByText(/自定义布局（已删除）/)).toBeTruthy();
  expect((screen.getByText('一键重排') as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText('编辑参数')).toBeNull();
});

/* --------------------------- 当前布局参数回填 --------------------------- */

it('点「编辑参数」把存档参数回填到控件，不用默认值覆盖', async () => {
  const { applyLayout } = renderControls({ ...DEFAULT_SIM_STATE, cards: three(), layout: fanLayout });
  fireEvent.click(screen.getByText('编辑参数'));
  expect(document.querySelector('.sim-layout-params')).toBeTruthy();
  await waitFor(() => expect(applyLayout).toHaveBeenCalledTimes(1));

  const [ids, opts] = applyLayout.mock.calls[0] as unknown as [string[], { layoutId: string; params: Record<string, number> }];
  expect(ids).toEqual(['a', 'b', 'c']);
  expect(opts.layoutId).toBe('fan');
  expect(opts.params.spanX).toBe(0.7);
  expect(opts.params.spacingX).toBe(1.35);
});

it('直接点高亮的当前布局缩略图同样回填参数', async () => {
  const { applyLayout } = renderControls({ ...DEFAULT_SIM_STATE, cards: three(), layout: fanLayout });
  fireEvent.click(screen.getByText('扇形'));
  await waitFor(() => expect(applyLayout).toHaveBeenCalledTimes(1));
  const [, opts] = applyLayout.mock.calls[0] as unknown as [string[], { params: Record<string, number> }];
  expect(opts.params.spanX).toBe(0.7);
});

/* --------------------------- 编辑器 reflowLayout --------------------------- */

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

it('reflowLayout 用 state.layout 的参数重排，按 allKeys 改轨道且保留开关状态', () => {
  const animation = {
    version: 1 as const, duration: 100, aspect: '16:9' as const, excluded: [],
    tracks: [{ target: 'card:a', property: 'x',
      keys: [{ frame: 0, value: -1.5, curve: 'linear' as const }, { frame: 100, value: 1.5, curve: 'linear' as const }] }],
  };
  const layout: SimLayoutState = { id: 'grid', builder: 'grid', params: { cols: 3 }, order: 'stage', autoReflow: false };
  const get = renderEditor({ ...DEFAULT_SIM_STATE, cards: [card('a', -1.5), card('b', 0), card('c', 1.5)], animation, layout });

  let result: ReturnType<AnimationEditor['reflowLayout']> = null;
  act(() => { result = get().reflowLayout(); });
  expect(result).toBeTruthy();
  expect(result!.layoutId).toBe('grid');

  const api = get();
  const a = api.view.cards.find(c => c.id === 'a')!;
  const keys = api.animation.tracks.find(t => t.target === 'card:a' && t.property === 'x')!.keys;
  expect(keys.every(k => k.value === a.x)).toBe(true);       // 两个关键帧都被改写
  expect(api.view.cards.find(c => c.id === 'a')!.x).toBeCloseTo(-(api.view.cards.find(c => c.id === 'c')!.x), 9);
  expect(api.view.layout?.autoReflow).toBe(false);          // 开关状态原样保留
  expect(api.view.layout?.params?.cols).toBe(3);
});

it('没有当前布局时 reflowLayout 返回 null，不动卡牌', () => {
  const get = renderEditor({ ...DEFAULT_SIM_STATE, cards: three() });
  const before = get().view.cards.map(c => c.x);
  let result: ReturnType<AnimationEditor['reflowLayout']> = null;
  act(() => { result = get().reflowLayout(); });
  expect(result).toBeNull();
  expect(get().view.cards.map(c => c.x)).toEqual(before);
});
