// @vitest-environment jsdom
import { createElement, type ComponentProps } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EffectsPage } from '../src/ui/EffectsPage';
import { SimulatorStage } from '../src/simulator/SimulatorStage';
import { loadFxTrash } from '../src/fx/fxTrash';

vi.mock('../src/simulator/SimulatorStage', () => ({
  SimulatorStage: vi.fn((_props: ComponentProps<typeof SimulatorStage>) => null),
}));

const trashed: { id: string; label: string; group: string; deletedAt: string }[] = [];
const listTrashEffects = vi.fn(async () => ({ items: [...trashed] }));
const trashFx = vi.fn(async (entry: { id: string; label?: string; group?: string }) => {
  trashed.unshift({ id: entry.id, label: entry.label ?? entry.id, group: entry.group ?? '', deletedAt: '2026-12-11T00:00:00.000Z' });
  return { items: [...trashed] };
});
const restoreFx = vi.fn(async (id: string) => {
  const index = trashed.findIndex((item) => item.id === id);
  if (index >= 0) trashed.splice(index, 1);
  return { restored: index >= 0, items: [...trashed] };
});

vi.mock('../src/api', () => ({
  api: {
    sample: vi.fn().mockRejectedValue(new Error('offline')),
    listTrashEffects: () => listTrashEffects(),
    trashFx: (entry: { id: string; label?: string; group?: string }) => trashFx(entry),
    restoreFx: (id: string) => restoreFx(id),
  },
}));

beforeEach(() => {
  trashed.length = 0;
  listTrashEffects.mockClear();
  trashFx.mockClear();
  restoreFx.mockClear();
});
afterEach(cleanup);

it('左列表默认只展开第一个分组，点分组标题可折叠/展开', () => {
  render(createElement(EffectsPage));
  // 工具栏筛选按钮也叫「卡牌特效」，这里只看左侧列表
  const list = within(screen.getByRole('complementary'));
  const cardGroup = list.getByRole('button', { name: /^卡牌特效/ });
  const weatherGroup = list.getByRole('button', { name: /^天气/ });
  expect(cardGroup.getAttribute('aria-expanded')).toBe('true');
  expect(weatherGroup.getAttribute('aria-expanded')).toBe('false');
  // 第一个分组的内容可见，收起的分组里的条目不在 DOM 里
  expect(screen.getByRole('button', { name: /^放大查看介绍/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^下雨/ })).toBeNull();

  fireEvent.click(cardGroup);
  expect(list.getByRole('button', { name: /^卡牌特效/ }).getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('button', { name: /^放大查看介绍/ })).toBeNull();

  fireEvent.click(weatherGroup);
  expect(screen.getByRole('button', { name: /^下雨/ })).toBeTruthy();
});

it('删除特效先弹二次确认浮层，取消不删、确认才从库里摘掉', async () => {
  render(createElement(EffectsPage));
  const stage = () => vi.mocked(SimulatorStage).mock.lastCall![0];
  expect(screen.getByRole('heading', { name: '放大查看介绍' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: '删除' }));
  // 浮层在页面中间弹出，标题与目标特效都写清楚
  const dialog = screen.getByRole('dialog', { name: '删除特效' });
  expect(dialog).toBeTruthy();
  expect(dialog.textContent).toContain('确定删除「放大查看介绍」？');
  expect(trashFx).not.toHaveBeenCalled();

  // 先取消：什么都不该发生
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  expect(screen.queryByRole('dialog', { name: '删除特效' })).toBeNull();
  expect(trashFx).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: '放大查看介绍' })).toBeTruthy();

  // 再确认：记录写进回收站，条目从列表消失，选中项落到下一个特效
  fireEvent.click(screen.getByRole('button', { name: '删除' }));
  fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
  await waitFor(() => expect(trashFx).toHaveBeenCalledWith({ id: 'focus-detail', label: '放大查看介绍', group: 'card' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: /^放大查看介绍/ })).toBeNull());
  expect(screen.queryByRole('dialog', { name: '删除特效' })).toBeNull();
  expect(screen.getByRole('heading', { name: '沙化' })).toBeTruthy();
  expect(stage().state.cards[0].cardSingleFx?.id).toBe('sand-sweep');
  // 顶部出现回收站入口
  expect(screen.getByRole('button', { name: /已删除 1 · 恢复/ })).toBeTruthy();
});

it('从回收站里恢复后，特效重新回到列表', async () => {
  trashed.push({ id: 'sand-sweep', label: '沙化', group: 'card', deletedAt: '2026-12-11T00:00:00.000Z' });
  // 模块里缓存着上一次的记录，这里强制重读一次
  await loadFxTrash(true);
  render(createElement(EffectsPage));
  await waitFor(() => expect(screen.queryByRole('button', { name: /^沙化/ })).toBeNull());

  fireEvent.click(screen.getByRole('button', { name: /已删除 1 · 恢复/ }));
  fireEvent.click(screen.getByRole('button', { name: '恢复' }));
  await waitFor(() => expect(restoreFx).toHaveBeenCalledWith('sand-sweep'));
  await waitFor(() => expect(screen.getByRole('button', { name: /^沙化/ })).toBeTruthy());
});
