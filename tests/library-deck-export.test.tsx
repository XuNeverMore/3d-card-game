// @vitest-environment jsdom
/**
 * 牌库页：牌组工具条上的「下载牌组」——卡面由后端渲染打包，前端只把 blob 落地。
 */
import { createElement, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api';
import type { Card } from '../src/core/schema';
import { LibraryPage } from '../src/ui/LibraryPage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) =>
    createElement('a', { href, ...rest }, children),
}));

const cards: Card[] = [
  { id: 'c1', kind: 'person', name: '王忠嗣·盛年', faction: '唐' },
  { id: 'c2', kind: 'person', name: '王忠嗣·少年', faction: '唐' },
];
const deck = { id: 'deck-wz', title: '王忠嗣', cards };

beforeEach(() => {
  vi.spyOn(api, 'listDecks').mockResolvedValue([deck]);
  vi.spyOn(api, 'listProjects').mockResolvedValue([]);
  // downloadBlob 依赖这两个 jsdom 没实现的 API
  vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
  // 下载用 <a download> 触发，jsdom 会报「navigation to another Document」，这里吞掉
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('牌库页 · 下载牌组', () => {
  it('点按钮把整副牌组交给后端打包下载', async () => {
    const zip = new Blob(['zip-bytes'], { type: 'application/zip' });
    const exportDeckZip = vi.spyOn(api, 'exportDeckZip').mockResolvedValue(zip);

    render(createElement(LibraryPage));
    const button = await screen.findByRole('button', { name: '下载牌组' });
    fireEvent.click(button);

    await waitFor(() => expect(exportDeckZip).toHaveBeenCalledWith('deck-wz'));
    // 打包期间按钮进入加载态，完成后恢复
    await waitFor(() => expect(screen.getByRole('button', { name: '下载牌组' })).toBeTruthy());
  });

  it('没有卡牌的牌组禁用下载', async () => {
    vi.spyOn(api, 'listDecks').mockResolvedValue([{ id: 'deck-empty', title: '空牌组', cards: [] }]);
    render(createElement(LibraryPage));
    const button = await screen.findByRole('button', { name: '下载牌组' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
