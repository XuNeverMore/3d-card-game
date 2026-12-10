// @vitest-environment jsdom
/**
 * 牌库详情浮层：展示卡牌 ID（区分同名卡），按 ID 编辑名称。
 */
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card } from '../src/core/schema';
import { api } from '../src/api';
import { CardViewer } from '../src/ui/CardViewer';

const card: Card = {
  id: 'wang_late', kind: 'person', name: '王忠嗣', subtitle: '贬任汉阳', era: '盛唐',
};

beforeEach(() => {
  // jsdom 没实现 dialog 的原生方法；showModal 要真的置 open，否则浮层内容对无障碍查询不可见。
  // 卡面 canvas 拿不到 2d 上下文时会安全跳过绘制。
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value: function (this: HTMLDialogElement) { this.open = true; },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true, value: function (this: HTMLDialogElement) { this.open = false; },
  });
  vi.spyOn(api, 'listDecks').mockResolvedValue([]);
  vi.spyOn(api, 'listStyles').mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('牌库详情浮层', () => {
  it('展示卡牌 ID，并按 ID 保存新名称', async () => {
    const rename = vi.spyOn(api, 'renameCard').mockResolvedValue({
      id: 'deck-wz', title: '王忠嗣',
      cards: [{ ...card, name: '王忠嗣 · 贬任汉阳' }],
    });
    const onCardChange = vi.fn();
    render(createElement(CardViewer, {
      card, deckId: 'deck-wz', onClose: vi.fn(), onCardChange,
    }));

    expect(screen.getByText('卡牌 ID')).toBeTruthy();
    expect(screen.getByText('wang_late')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '编辑名称' }));
    const input = screen.getByLabelText('卡牌名称');
    fireEvent.change(input, { target: { value: '王忠嗣 · 贬任汉阳' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(rename).toHaveBeenCalledWith('deck-wz', 'wang_late', '王忠嗣 · 贬任汉阳'));
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: '王忠嗣 · 贬任汉阳' })).toBeTruthy());
    expect(onCardChange).toHaveBeenCalledWith(expect.objectContaining({
      id: 'wang_late', name: '王忠嗣 · 贬任汉阳',
    }));
  });

  it('空白名称不能提交；取消编辑恢复原名', () => {
    render(createElement(CardViewer, { card, deckId: 'deck-wz', onClose: vi.fn() }));
    fireEvent.click(screen.getByRole('button', { name: '编辑名称' }));
    const input = screen.getByLabelText('卡牌名称');
    fireEvent.change(input, { target: { value: '   ' } });
    expect((screen.getByRole('button', { name: '保存' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: '临时名字' } });
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.getByRole('heading', { level: 3, name: '王忠嗣' })).toBeTruthy();
    expect(screen.queryByLabelText('卡牌名称')).toBeNull();
  });
});
