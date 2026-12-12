// @vitest-environment jsdom
import { createElement, type ComponentProps } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EffectsPage } from '../src/ui/EffectsPage';
import { SimulatorStage } from '../src/simulator/SimulatorStage';

vi.mock('../src/simulator/SimulatorStage', () => ({
  SimulatorStage: vi.fn((_props: ComponentProps<typeof SimulatorStage>) => null),
}));
vi.mock('../src/api', () => ({ api: { sample: vi.fn().mockRejectedValue(new Error('offline')) } }));

afterEach(cleanup);

it.each([
  ['记忆松动', '粒子消散', 'particle-dissolve'],
  ['被遗忘', '墨散', 'ink-fade'], ['老将临终', '灯尽', 'lamp-out'],
  ['王朝落幕', '潮退', 'ebbing-tide'], ['将星陨落', '星陨', 'falling-star'],
  ['同盟破裂', '断弦', 'snapped-strings'],
  ['碎裂', '碎裂', 'shatter'],
  ['斩断', '斩断', 'blade-cut'],
])('按「%s」查找退场特效，能查看说明并在模拟器中预览', (query, label, id) => {
  render(createElement(EffectsPage));
  fireEvent.change(screen.getByPlaceholderText('搜索特效名称 / 关键词'), { target: { value: query } });
  fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + label) }));
  expect(screen.getByRole('heading', { name: label })).toBeTruthy();
  expect(screen.getByText('象征含义')).toBeTruthy();
  expect(screen.getByText('适用场景')).toBeTruthy();
  const previewCard = vi.mocked(SimulatorStage).mock.lastCall![0].state.cards[0];
  expect(previewCard.cardSingleFx?.id ?? previewCard.cardLoopFx?.[0]?.id).toBe(id);
});

it('在同一模拟器卡牌实例上调整位姿，重播与切换特效时保留属性', () => {
  render(createElement(EffectsPage));
  const stage = () => vi.mocked(SimulatorStage).mock.lastCall![0];
  const instanceId = stage().state.cards[0].id;
  const originalReplay = stage().replayKey;

  fireEvent.click(screen.getByRole('button', { name: '暂停' }));
  fireEvent.change(screen.getByLabelText('卡牌大小'), { target: { value: '125' } });
  fireEvent.change(screen.getByLabelText('X 位置'), { target: { value: '1.5' } });
  fireEvent.change(screen.getByRole('slider', {name:'旋转 Z (°)滑动调整'}), { target: { value: '90' } });
  expect((screen.getByLabelText('旋转 Z (°)') as HTMLInputElement).value).toBe('90');
  fireEvent.change(screen.getByLabelText('不透明度'), { target: { value: '0.5' } });
  const pose = { id: instanceId, s: 1.25, x: 1.5, rz: Math.PI / 2, o: 0.5 };
  expect(stage().state.cards[0]).toMatchObject(pose);
  expect(stage().state.playing).toBe(false);
  expect(stage().replayKey).toBe(originalReplay);

  fireEvent.click(screen.getByRole('button', { name: '重播' }));
  expect(stage().replayKey).not.toBe(originalReplay);
  expect(stage().state.playing).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /^蓝焰斗气/ }));
  expect(stage().state.cards[0]).toMatchObject({ ...pose, cardLoopFx: [{ id: 'blue-aura' }] });
});
