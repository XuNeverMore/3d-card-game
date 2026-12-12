// @vitest-environment jsdom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SimulatorControls } from '../src/simulator/SimulatorControls';
import { useSimulator } from '../src/simulator/useSimulator';
import { useAnimationEditor } from '../src/simulator/useAnimationEditor';
import { DEFAULT_SIM_STATE } from '../src/simulator/types';
import { StageInspector } from '../src/simulator/StageInspector';

vi.mock('../src/cards/stageArt', async importOriginal => ({
  ...await importOriginal<typeof import('../src/cards/stageArt')>(), stageThumb: () => '',
}));
afterEach(cleanup);

function Workspace() {
  const sim = useSimulator({ env: { ...DEFAULT_SIM_STATE.env, terrain: 'ridge', stageTexture: 'stage:ink-wash' } });
  const editor = useAnimationEditor(sim);
  return createElement(SimulatorControls, {
    ...sim, state: editor.view, selection: editor.selection, select: editor.select, edit: editor.edit,
    selectCards: editor.selectCards, spaceCards: editor.spaceCards, setCardsParam: editor.setCardsParam,
    applyLayout: editor.applyLayout, reflowLayout: editor.reflowLayout, setAutoReflow: () => {}, restoreLayout: editor.restoreLayout,
    setEnv: patch => editor.edit('env', patch), showInspector: () => {}, saveTitle: '', setSaveTitle: () => {},
    setDragCardId: () => {}, loadLibrary: () => {}, importingFromLibrary: false, libraryDecks: [], libraryError: null,
    onReplayCardEffect: editor.replayEffect,
  });
}

const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const button = (name: string) => screen.getByRole('button', { name });

it('已有宫殿存档定位到混合布景，地形列表单独展示', () => {
  const edit = vi.fn();
  render(createElement(StageInspector, { env: { ...DEFAULT_SIM_STATE.env, stageTexture: 'set:palace-court' }, edit, upload: null }));
  expect(screen.getByRole('tab', {name:'混合布景', selected:true})).toBeTruthy();
  expect(button('宫殿庭院').getAttribute('aria-pressed')).toBe('true');
  tab('地形');
  expect(screen.queryByRole('button', {name:'宫殿庭院'})).toBeNull();
  tab('混合布景');
  fireEvent.click(button('宫殿庭院'));
  expect(edit).toHaveBeenCalledWith({stageTexture:'set:palace-court'});
});

it('恢复混合存档并在地形和程序插画间切换，天气与时段独立保留', () => {
  render(createElement(Workspace));
  expect(screen.getByRole('button', { name: /^水墨远山\s*动态$/ }).getAttribute('aria-pressed')).toBe('true');
  tab('地形');
  expect(button('山岭').getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(button('江岸'));
  tab('天气');
  fireEvent.change(screen.getByRole('combobox', { name: '天气' }), { target: { value: 'rain' } });
  tab('时间');
  fireEvent.change(screen.getByRole('combobox', { name: '时间' }), { target: { value: 'dusk' } });
  tab('舞台');
  expect(button('江岸').getAttribute('aria-pressed')).toBe('true');
  tab('程序插画');
  fireEvent.click(button('宫阙雪夜'));
  tab('时间');
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('dusk');
  tab('天气');
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('rain');
  tab('舞台');
  expect(button('宫阙雪夜').getAttribute('aria-pressed')).toBe('true');
});

it('添加文字与特效后编辑选中对象，场景列表可以重新选中它们', () => {
  render(createElement(Workspace));
  fireEvent.click(button('添加文字'));
  const inspector = within(screen.getByRole('complementary', { name: '属性面板' }));
  fireEvent.change(inspector.getByLabelText('内容'), { target: { value: '江上夜色' } });
  tab('特效库');
  tab('战场');
  fireEvent.click(screen.getByRole('button', { name: /战场火焰/ }));
  fireEvent.change(inspector.getByLabelText('强度'), { target: { value: '0.4' } });
  tab('场景');
  fireEvent.click(button('江上夜色'));
  expect((inspector.getByLabelText('内容') as HTMLInputElement).value).toBe('江上夜色');
  fireEvent.click(button('战场火焰'));
  expect((inspector.getByLabelText('强度') as HTMLInputElement).value).toBe('0.4');
});
