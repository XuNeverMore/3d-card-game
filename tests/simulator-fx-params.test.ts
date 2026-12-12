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

function renderControls(state: SimulatorState, edit = vi.fn()) {
  const noop = () => {};
  render(createElement(SimulatorControls, {
    state,
    setCard: noop,
    addManyToLibrary: noop, dragToStage: noop, removeFromStage: noop, replaceStageCard: noop,
    setScalePreset: noop, applyScalePreset: noop, setDragCardId: noop,
    loadLibrary: noop, importingFromLibrary: false, libraryDecks: [], libraryError: null,
    addCard: () => 'x', selection: 'card:c1', select: noop, selectCards: noop, spaceCards: noop, setCardsParam: noop, applyLayout: () => null, reflowLayout: () => null, setAutoReflow: noop, restoreLayout: noop,
    edit, showInspector: noop,
    saveTitle: '', setSaveTitle: noop, setEnv: noop, setCamera: noop,
    addText: () => 'x', removeText: noop, addLayer: () => 'x', removeLayer: noop,
    addEffect: () => 'x', removeEffect: noop, setSpeed: noop, reset: noop, onReplayCardEffect: noop,
  }));
  return edit;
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

it('调整参数写入当前单次特效的参数包', () => {
  const edit = renderControls({ ...DEFAULT_SIM_STATE, cards: [card], selectedCardId: 'c1' });
  fireEvent.change(screen.getByLabelText('侵蚀速度'), { target: { value: '2' } });
  expect(edit).toHaveBeenCalledWith('card:c1', { cardSingleFx: { id: 'sand-sweep', params: { speed: 2 } } });
  fireEvent.change(screen.getByLabelText('风力'), { target: { value: '1.5' } });
  expect(edit).toHaveBeenLastCalledWith('card:c1', { cardSingleFx: { id: 'sand-sweep', params: { wind: 1.5 } } });
});

it('新模型支持多个循环特效和一个带次数的单次特效', () => {
  renderControls({ ...DEFAULT_SIM_STATE, selectedCardId: 'c1', cards: [{ ...card,
    cardLoopFx: [{ id: 'float' }, { id: 'blue-aura', duration: 6 }],
    cardSingleFx: { id: 'sand-sweep', repeat: 3 },
  }] });
  expect(screen.getByText('上下浮动 · 循环')).toBeTruthy();
  expect(screen.getByText('蓝焰斗气 · 循环')).toBeTruthy();
  expect(screen.getByText('沙化 · 单次')).toBeTruthy();
  expect((screen.getByLabelText('播放次数') as HTMLInputElement).value).toBe('3');
});

it('旧存档里的 cardFxSpeed 仍会体现在控件上', () => {
  renderControls({
    ...DEFAULT_SIM_STATE, cards: [{ ...card, cardFxSpeed: 2.2 }], selectedCardId: 'c1',
  });
  expect((screen.getByLabelText('侵蚀速度') as HTMLInputElement).value).toBe('2.2');
});

it('上下浮动在模拟器面板里显示浮动幅度与浮动速率，改值写入循环特效参数包', () => {
  const floatCard: SimCard = { ...card, cardFx: 'float' };
  const edit = renderControls({ ...DEFAULT_SIM_STATE, cards: [floatCard], selectedCardId: 'c1' });
  expect((screen.getByLabelText('浮动幅度') as HTMLInputElement).value).toBe('0.12');
  expect((screen.getByLabelText('浮动速率') as HTMLInputElement).value).toBe('1');
  fireEvent.change(screen.getByLabelText('浮动幅度'), { target: { value: '0.4' } });
  expect(edit).toHaveBeenCalledWith('card:c1', { cardLoopFx: [{ id: 'float', params: { amplitude: 0.4 } }] });
  fireEvent.change(screen.getByLabelText('浮动速率'), { target: { value: '2' } });
  expect(edit).toHaveBeenLastCalledWith('card:c1', { cardLoopFx: [{ id: 'float', params: { speed: 2 } }] });
});
