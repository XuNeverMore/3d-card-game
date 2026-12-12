// @vitest-environment jsdom
/**
 * 阶段 2 前半：`state.layout` 持久化。
 *
 * 验收口径（docs/卡牌排列布局设计与接口方案.md §10 阶段 2 / §7.2）：
 *   · 旧存档没有 layout → 行为完全不变（零迁移，不补默认值）
 *   · 合法 layout 通过 validateSave / saveJsonSchema；非法值给出具体路径
 *   · 载入时统一收敛契约；applyLayout 记住排列，撤销整组还原
 */
import { createElement } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getLayout, LAYOUT_BUILDERS } from '../src/core/cardLayouts';
import {
  MAX_LAYOUT_PARAMS, normalizeLayout, type SimLayoutState,
} from '../src/core/layoutState';
import { stateFields } from '../src/simulator/capabilities';
import { saveJsonSchema, validateSave } from '../src/simulator/saveContract';
import { SimulatorControls } from '../src/simulator/SimulatorControls';
import { simulatorReducer } from '../src/simulator/useSimulator';
import { useAnimationEditor, type AnimationEditor } from '../src/simulator/useAnimationEditor';
import { useSimulator } from '../src/simulator/useSimulator';
import { DEFAULT_SIM_STATE, type SimCard, type SimulatorState } from '../src/simulator/types';

afterEach(cleanup);

const card = (id: string, x: number): SimCard => ({
  id, card: { id: 'k-' + id, name: id, kind: 'person' },
  x, y: 1, z: 0, rx: 0, ry: 0, rz: 0, s: 0.5, o: 1, selected: false,
});
const three = () => [card('a', -1), card('b', 0), card('c', 1)];
const validLayout: SimLayoutState = {
  id: 'fan', builder: 'fan', params: { spanX: 2.4, spacingX: 1.2 },
  order: 'x', autoReflow: false, appliedAt: '2026-12-11T00:00:00.000Z',
};
const issuePaths = (doc: unknown) => validateSave(doc).map(i => i.path.join('.'));

/* ------------------------------ 契约规范化 ------------------------------ */

it('normalizeLayout 收敛出合法契约，缺省 order 取布局默认值', () => {
  expect(normalizeLayout(validLayout)).toEqual(validLayout);
  expect(normalizeLayout({ id: 'grid', builder: 'grid' })).toEqual({ id: 'grid', builder: 'grid', order: 'stage' });
  expect(getLayout('fan')!.order).toBe('x');
});

it('非法 id / builder / 非对象一律丢弃（当作没有布局）', () => {
  expect(normalizeLayout(undefined)).toBeUndefined();
  expect(normalizeLayout(null)).toBeUndefined();
  expect(normalizeLayout([])).toBeUndefined();
  expect(normalizeLayout({ id: 'A_B', builder: 'grid' })).toBeUndefined();
  expect(normalizeLayout({ id: 'x', builder: 'grid' })).toBeUndefined(); // 至少 2 字符
  expect(normalizeLayout({ id: 'grid', builder: 'eval' })).toBeUndefined();
  expect(normalizeLayout({ id: 'grid', builder: 3 })).toBeUndefined();
  expect(LAYOUT_BUILDERS).toContain('explicit');
});

it('params 只保留有限数值 / 布尔 / 字符串，且最多 32 个键', () => {
  const raw = {
    id: 'fan', builder: 'fan',
    params: { good: 1, nope: Infinity, nan: NaN, obj: {}, flag: true, word: 'row', ...Object.fromEntries(
      Array.from({ length: 50 }, (_, i) => ['k' + i, i]),
    ) },
  };
  const out = normalizeLayout(raw)!;
  expect(Object.keys(out.params!).length).toBeLessThanOrEqual(MAX_LAYOUT_PARAMS);
  expect(out.params!.good).toBe(1);
  expect(out.params!.flag).toBe(true);
  expect(out.params!.word).toBe('row');
  expect('nope' in out.params! || 'nan' in out.params! || 'obj' in out.params!).toBe(false);
});

/* ------------------------------ 存档校验器 ------------------------------ */

it('旧存档无 layout 时校验结果为空，行为完全不变', () => {
  expect(validateSave({ state: { ...DEFAULT_SIM_STATE, cards: three() } })).toEqual([]);
  expect(validateSave({ state: { env: DEFAULT_SIM_STATE.env } })).toEqual([]);
});

it('合法 layout 通过校验，schema 与 capabilities 都反映该字段', () => {
  const doc = { state: { ...DEFAULT_SIM_STATE, cards: three(), layout: validLayout } };
  expect(validateSave(doc)).toEqual([]);
  const schema = saveJsonSchema() as unknown as { properties: { state: { properties: Record<string, unknown> } } };
  expect(schema.properties.state.properties.layout).toBeTruthy();
  expect(stateFields.layout.path).toBe('state.layout');
  expect(stateFields.layout.builders).toContain('fan');
  expect(stateFields.layout.maxParams).toBe(32);
});

it('内置布局的 builder 必须与 id 一致，参数越界/超量都给出具体路径', () => {
  expect(issuePaths({ state: { ...DEFAULT_SIM_STATE, layout: { ...validLayout, id: 'grid' } } }))
    .toContain('state.layout.builder');
  expect(issuePaths({ state: { ...DEFAULT_SIM_STATE, layout: { ...validLayout, builder: 'no-such-builder' } } }))
    .toContain('state.layout.builder');
  expect(issuePaths({ state: { ...DEFAULT_SIM_STATE, layout: { ...validLayout, params: { a: Infinity } } } }))
    .toContain('state.layout.params.a');
  const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['k' + i, i]));
  expect(issuePaths({ state: { ...DEFAULT_SIM_STATE, layout: { ...validLayout, params: many } } }))
    .toContain('state.layout.params');
});

/* ------------------------------- reducer ------------------------------- */

it('SET_LAYOUT 写入并收敛；传 null 清除字段', () => {
  const base: SimulatorState = { ...DEFAULT_SIM_STATE, cards: three() };
  const set = simulatorReducer(base, { type: 'SET_LAYOUT', layout: { ...validLayout, params: { a: 1 } } as SimLayoutState });
  expect(set.layout).toMatchObject({ id: 'fan', builder: 'fan', params: { a: 1 } });
  const cleared = simulatorReducer(set, { type: 'SET_LAYOUT', layout: null });
  expect('layout' in cleared).toBe(false);
  expect(cleared.cards).toEqual(base.cards);
});

it('LOAD_STATE：旧存档不带 layout 键，非法 layout 丢弃，合法 layout 保留', () => {
  const old = simulatorReducer(DEFAULT_SIM_STATE, { type: 'LOAD_STATE', state: { ...DEFAULT_SIM_STATE, cards: three() } });
  expect('layout' in old).toBe(false);

  const bad = simulatorReducer(DEFAULT_SIM_STATE, {
    type: 'LOAD_STATE', state: { ...DEFAULT_SIM_STATE, layout: { id: 'grid', builder: 'eval' } as unknown as SimLayoutState },
  });
  expect('layout' in bad).toBe(false);

  const good = simulatorReducer(DEFAULT_SIM_STATE, {
    type: 'LOAD_STATE', state: { ...DEFAULT_SIM_STATE, layout: validLayout },
  });
  expect(good.layout).toEqual(validLayout);
  expect(simulatorReducer(good, { type: 'RESET' }).layout).toBeUndefined();
});

/* --------------------- applyLayout 写入 / 撤销还原 --------------------- */

function Host({ state, onReady }: {
  state: SimulatorState;
  onReady: (e: AnimationEditor, s: SimulatorState) => void;
}) {
  const sim = useSimulator(state);
  const editor = useAnimationEditor(sim);
  onReady(editor, sim.state);
  return null;
}
function renderEditor(state: SimulatorState) {
  let api: AnimationEditor | null = null;
  let current: SimulatorState | null = null;
  render(createElement(Host, { state, onReady: (e, s) => { api = e; current = s; } }));
  return { get: () => api!, state: () => current! };
}

it('applyLayout 记住布局：builder / 收敛后完整参数 / order / appliedAt，且校验器认可', () => {
  const { get, state } = renderEditor({ ...DEFAULT_SIM_STATE, cards: three() });
  expect(state().layout).toBeUndefined();

  act(() => { get().applyLayout(['a', 'b', 'c'], { layoutId: 'fan', params: { spanX: 99 } }); });

  const l = state().layout!;
  expect(l.id).toBe('fan');
  expect(l.builder).toBe('fan');
  expect(l.order).toBe('x');
  expect(l.params?.spanX).toBe(5);          // 越界参数按内核上限收敛后再写盘
  expect(l.params?.spacingX).toBe(1);       // 默认值补齐，被删定义后仍可复现
  expect(l.params?.tilt).toBe(0.46);
  expect(typeof l.appliedAt).toBe('string');
  expect(Number.isNaN(Date.parse(l.appliedAt!))).toBe(false);
  expect(validateSave({ state: state() })).toEqual([]);
});

it('撤销一次排列会还原套用前的 state.layout；原来没有布局则清掉', () => {
  const { get, state } = renderEditor({ ...DEFAULT_SIM_STATE, cards: three(), layout: validLayout });
  let snap: ReturnType<AnimationEditor['applyLayout']> = null;
  act(() => { snap = get().applyLayout(['a', 'b', 'c'], { layoutId: 'grid', params: { cols: 3 } }); });
  expect(state().layout?.id).toBe('grid');
  expect(state().layout?.params?.cols).toBe(3);

  act(() => { get().restoreLayout(snap!.snapshot); });
  expect(state().layout).toEqual(validLayout);

  const fresh = renderEditor({ ...DEFAULT_SIM_STATE, cards: three() });
  let snap2: ReturnType<AnimationEditor['applyLayout']> = null;
  act(() => { snap2 = fresh.get().applyLayout(['a', 'b', 'c'], { layoutId: 'grid' }); });
  expect(fresh.state().layout?.id).toBe('grid');
  act(() => { fresh.get().restoreLayout(snap2!.snapshot); });
  expect(fresh.state().layout).toBeUndefined();
});

/* --------------------------- 面板状态标识 --------------------------- */

it('面板显示已持久化的布局，且不展开参数、不自动重排', () => {
  const noop = () => {};
  const applyLayout = vi.fn(() => null);
  render(createElement(SimulatorControls, {
    state: { ...DEFAULT_SIM_STATE, cards: three(), layout: validLayout },
    setCard: vi.fn(),
    addManyToLibrary: noop, dragToStage: noop, removeFromStage: noop, replaceStageCard: noop,
    setScalePreset: noop, applyScalePreset: noop, setDragCardId: noop,
    loadLibrary: noop, importingFromLibrary: false, libraryDecks: [], libraryError: null,
    addCard: () => 'x', selection: 'env', select: noop, selectCards: noop, spaceCards: noop, setCardsParam: noop,
    applyLayout, reflowLayout: () => null, setAutoReflow: noop, restoreLayout: noop,
    edit: noop, showInspector: noop,
    saveTitle: '', setSaveTitle: noop, setEnv: noop, setCamera: noop,
    addText: () => 'x', removeText: noop, addLayer: () => 'x', removeLayer: noop,
    addEffect: () => 'x', removeEffect: noop, setSpeed: noop, reset: noop, onReplayCardEffect: noop,
  }));
  expect(screen.getByText(/布局：扇形 · 当前 3 张/)).toBeTruthy();
  expect(document.querySelector('.sim-layout-chip.on')?.textContent).toContain('扇形');
  expect(document.querySelector('.sim-layout-params')).toBeNull();
  expect(applyLayout).not.toHaveBeenCalled();
});
