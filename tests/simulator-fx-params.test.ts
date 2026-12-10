// @vitest-environment jsdom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimulatorControls } from '../src/simulator/SimulatorControls';
import { DEFAULT_SIM_STATE, type SimCard, type SimulatorState } from '../src/simulator/types';

afterEach(cleanup);

/** 一张挂着沙化特效、且已在模拟器里选中的卡牌 */
const card: SimCard = {
  id: 'c1',
  card: { id: 'k1', name: '测试卡', kind: 'person' },
  x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, o: 1,
  selected: true, cardFx: 'sand-sweep',
};

function renderControls(state: SimulatorState, setCard = vi.fn()) {
  const noop = () => {};
  render(createElement(SimulatorControls, {
    state,
    setCard,
    addManyToLibrary: noop, dragToStage: noop, removeFromStage: noop,
    setScalePreset: noop, applyScalePreset: noop, setDragCardId: noop,
    loadLibrary: noop, importingFromLibrary: false, libraryDecks: [], libraryError: null,
    addCard: () => 'x', selection: 'card:c1', select: noop, selectCards: noop, spaceCards: noop, setCardsParam: noop,
    edit: noop, showInspector: noop,
    saveTitle: '', setSaveTitle: noop, setEnv: noop, setCamera: noop,
    addText: () => 'x', removeText: noop, addLayer: () => 'x', removeLayer: noop,
    addEffect: () => 'x', removeEffect: noop, setSpeed: noop, reset: noop, onReplayCardEffect: noop,
  }));
  return setCard;
}

it('模拟器选中卡牌后按参数表渲染控件，范围与预览页一致', () => {
  renderControls({ ...DEFAULT_SIM_STATE, cards: [card], selectedCardId: 'c1' });
  const speed = screen.getByLabelText('侵蚀速度') as HTMLInputElement;
  expect(speed.min).toBe('0.3');
  expect(speed.max).toBe('2.5');
  expect(speed.value).toBe('1');
  expect((screen.getByLabelText('沙粒密度') as HTMLInputElement).max).toBe('1.6');
  expect(screen.getByLabelText('沙粒颜色')).toBeTruthy();
});

it('调整参数写入 cardFxParams，而不是旧的单字段', () => {
  const setCard = renderControls({ ...DEFAULT_SIM_STATE, cards: [card], selectedCardId: 'c1' });
  fireEvent.change(screen.getByLabelText('侵蚀速度'), { target: { value: '2' } });
  expect(setCard).toHaveBeenCalledWith('c1', { cardFxParams: { speed: 2 } });
  fireEvent.change(screen.getByLabelText('风力'), { target: { value: '1.5' } });
  expect(setCard).toHaveBeenLastCalledWith('c1', { cardFxParams: { wind: 1.5 } });
});

it('旧存档里的 cardFxSpeed 仍会体现在控件上', () => {
  renderControls({
    ...DEFAULT_SIM_STATE, cards: [{ ...card, cardFxSpeed: 2.2 }], selectedCardId: 'c1',
  });
  expect((screen.getByLabelText('侵蚀速度') as HTMLInputElement).value).toBe('2.2');
});
