// @vitest-environment jsdom
/**
 * 舞台卡牌替换：
 *   · reducer 只换卡槽里的 `card` 数据，位姿 / 特效 / 卡槽 id 都留着（轨道才不会断）
 *   · 换下来的卡回到卡牌库的同一条位置，一进一出不多不少
 *   · 属性面板的「替换卡牌」按钮弹出已导入模拟器的卡牌，选中即替换
 */
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimulatorControls } from '../src/simulator/SimulatorControls';
import { simulatorReducer } from '../src/simulator/useSimulator';
import { DEFAULT_SIM_STATE, type SimCard, type SimulatorState } from '../src/simulator/types';

afterEach(cleanup);

const simCard = (id: string, cardId: string, name: string): SimCard => ({
  id, card: { id: cardId, name, kind: 'person' },
  x: 1.5, y: 2, z: 0.25, rx: 0, ry: 0.4, rz: 0, s: 1.2, o: 0.8,
  selected: false,
});

const base = (): SimulatorState => ({
  ...DEFAULT_SIM_STATE,
  cards: [{ ...simCard('stage-1', 'old', '旧卡'), selected: true, cardLoopFx: [{ id: 'sand-sweep' }] }],
  libraryCards: [simCard('lib-1', 'a', '甲'), simCard('lib-2', 'b', '乙')],
  selectedCardId: 'stage-1',
});

it('替换只换卡面数据：卡槽 id、位姿、特效都保留，换下来的卡回到卡牌库', () => {
  const next = simulatorReducer(base(), { type: 'REPLACE_STAGE_CARD', id: 'stage-1', libraryCardId: 'lib-2' });

  const staged = next.cards[0];
  expect(staged.id).toBe('stage-1');
  expect(staged.card.name).toBe('乙');
  expect([staged.x, staged.y, staged.z, staged.ry, staged.s, staged.o]).toEqual([1.5, 2, 0.25, 0.4, 1.2, 0.8]);
  expect(staged.cardLoopFx).toEqual([{ id: 'sand-sweep' }]);

  // 一进一出：库里的条数不变，被换下来的卡落到原来那条库位上
  expect(next.libraryCards).toHaveLength(2);
  expect(next.libraryCards.find((c) => c.id === 'lib-2')!.card.name).toBe('旧卡');
  expect(next.libraryCards.find((c) => c.id === 'lib-1')!.card.name).toBe('甲');
});

it('换成库里的另一张卡会生效；卡槽或库位对不上时状态原样返回', () => {
  const same = simulatorReducer(base(), { type: 'REPLACE_STAGE_CARD', id: 'stage-1', libraryCardId: 'lib-1' });
  expect(same.cards[0].card.name).toBe('甲');
  expect(same.libraryCards.find((c) => c.id === 'lib-1')!.card.name).toBe('旧卡');

  const state = base();
  expect(simulatorReducer(state, { type: 'REPLACE_STAGE_CARD', id: 'nope', libraryCardId: 'lib-2' })).toBe(state);
  expect(simulatorReducer(state, { type: 'REPLACE_STAGE_CARD', id: 'stage-1', libraryCardId: 'nope' })).toBe(state);
});

it('换成舞台上的另一张卡：两张卡面互换，位姿与特效各留各位', () => {
  const two: SimulatorState = {
    ...base(),
    cards: [
      { ...simCard('stage-1', 'old', '旧卡'), selected: true, cardLoopFx: [{ id: 'sand-sweep' }] },
      { ...simCard('stage-2', 'a', '甲'), x: -3, y: 1, s: 0.5 },
    ],
  };
  const next = simulatorReducer(two, { type: 'REPLACE_STAGE_CARD', id: 'stage-1', stageCardId: 'stage-2' });

  const [first, second] = next.cards;
  expect(first.id).toBe('stage-1');
  expect(first.card.name).toBe('甲');
  expect([first.x, first.y, first.s]).toEqual([1.5, 2, 1.2]);
  expect(first.cardLoopFx).toEqual([{ id: 'sand-sweep' }]);
  expect(second.id).toBe('stage-2');
  expect(second.card.name).toBe('旧卡');
  expect([second.x, second.y, second.s]).toEqual([-3, 1, 0.5]);
  // 库里的两条卡位没有被这次互换动过
  expect(next.libraryCards.map((c) => c.card.name)).toEqual(['甲', '乙']);
});

function renderControls(state: SimulatorState) {
  const noop = () => {};
  const replaceStageCard = vi.fn((_stageId: string, _source: { libraryCardId: string } | { stageCardId: string }) => {});
  render(createElement(SimulatorControls, {
    state,
    setCard: vi.fn(),
    addManyToLibrary: noop, dragToStage: noop, removeFromStage: noop, replaceStageCard,
    setScalePreset: noop, applyScalePreset: noop, setDragCardId: noop,
    loadLibrary: noop, importingFromLibrary: false, libraryDecks: [], libraryError: null,
    addCard: () => 'x', selection: 'card:stage-1', select: noop,
    selectCards: noop, spaceCards: noop, setCardsParam: noop,
    applyLayout: () => null, reflowLayout: () => null, setAutoReflow: noop, restoreLayout: noop,
    edit: noop, showInspector: noop,
    saveTitle: '', setSaveTitle: noop, setEnv: noop, setCamera: noop,
    addText: () => 'x', removeText: noop, addLayer: () => 'x', removeLayer: noop,
    addEffect: () => 'x', removeEffect: noop, setSpeed: noop, reset: noop, onReplayCardEffect: noop,
  }));
  return { replaceStageCard };
}

it('属性面板可打开替换浮层，点某张已导入的卡就替换这张舞台卡', () => {
  const { replaceStageCard } = renderControls(base());
  fireEvent.click(screen.getByText('替换卡牌'));

  expect(screen.getByText('卡牌库里已导入的卡牌（2 张）：换下来的卡会回到卡牌库，不会丢。')).toBeTruthy();
  fireEvent.click(screen.getByTitle('用「乙」替换'));

  expect(replaceStageCard).toHaveBeenCalledWith('stage-1', { libraryCardId: 'lib-2' });
  // 选完即关闭
  expect(screen.queryByTitle('用「乙」替换')).toBeNull();
});

it('舞台上的其他卡也能选，点它是互换卡面', () => {
  const { replaceStageCard } = renderControls({
    ...base(),
    cards: [
      { ...simCard('stage-1', 'old', '旧卡'), selected: true },
      simCard('stage-2', 'a', '甲'),
    ],
  });
  fireEvent.click(screen.getByText('替换卡牌'));

  expect(screen.getByText('舞台上已有的卡牌（1 张）：两张卡的卡面互换，位姿与特效各留各位。')).toBeTruthy();
  fireEvent.click(screen.getByTitle('与「甲」互换卡面'));
  expect(replaceStageCard).toHaveBeenCalledWith('stage-1', { stageCardId: 'stage-2' });
});

it('卡牌库与舞台都没有别的卡时给出导入入口，而不是空白浮层', () => {
  const { replaceStageCard } = renderControls({ ...base(), libraryCards: [] });
  fireEvent.click(screen.getByText('替换卡牌'));

  expect(screen.getByText('卡牌库和舞台上都没有别的卡牌。左侧「卡牌库」里可以从牌库导入，也可以直接导入卡牌图片。')).toBeTruthy();
  expect(screen.getByText('去卡牌库导入')).toBeTruthy();
  expect(replaceStageCard).not.toHaveBeenCalled();
});
