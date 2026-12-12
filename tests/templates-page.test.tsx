// @vitest-environment jsdom
/**
 * 模板卡片 UI：右上角「更多」弹出 编辑 / 删除；删除二次确认；编辑改名称与简介。
 */
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TemplatesPage } from '../src/ui/TemplatesPage';
import type { TemplateSummary } from '../src/api';

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn() },
  listTemplates: vi.fn(),
  listSaves: vi.fn(),
  updateTemplate: vi.fn(),
  trashTemplate: vi.fn(),
  copyTemplate: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => mocks.router }));
vi.mock('next/link', () => ({ default: ({ children, ...rest }: { children: unknown; [k: string]: unknown }) => createElement('a', rest, children as never) }));
vi.mock('../src/api', () => ({
  api: {
    listTemplates: mocks.listTemplates,
    listSimulatorSaves: mocks.listSaves,
    updateTemplate: mocks.updateTemplate,
    trashTemplate: mocks.trashTemplate,
    copyTemplate: mocks.copyTemplate,
  },
}));

const tpl: TemplateSummary = {
  id: 'tpl-1', title: '母版', updatedAt: '2026-12-12T00:00:00.000Z',
  cardCount: 3, automatic: false, folder: '', kind: 'template', trashed: false,
  sourceTemplateId: '', description: '原简介',
};

beforeEach(() => {
  mocks.listTemplates.mockImplementation((trashed: boolean) => Promise.resolve(trashed ? [] : [tpl]));
  mocks.listSaves.mockResolvedValue([]);
  mocks.updateTemplate.mockResolvedValue({ id: 'tpl-1', title: '新名', description: '新简介' });
  mocks.trashTemplate.mockResolvedValue({ ok: true });
  vi.stubGlobal('confirm', mocks.confirm);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderPage() {
  return render(createElement(TemplatesPage));
}

it('卡片右上角更多图标弹出编辑/删除，删除需二次确认', async () => {
  mocks.confirm.mockReturnValue(false);
  renderPage();
  await waitFor(() => expect(screen.getByText('母版')).toBeTruthy());
  const more = screen.getByLabelText('更多操作：母版');
  fireEvent.click(more);
  expect(screen.getByRole('menuitem', { name: '编辑' })).toBeTruthy();
  const del = screen.getByRole('menuitem', { name: '删除' });
  fireEvent.click(del);
  expect(mocks.confirm).toHaveBeenCalledTimes(1);
  expect(mocks.trashTemplate).not.toHaveBeenCalled(); // 取消确认不删

  fireEvent.click(screen.getByLabelText('更多操作：母版'));
  mocks.confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('menuitem', { name: '删除' }));
  await waitFor(() => expect(mocks.trashTemplate).toHaveBeenCalledWith('tpl-1'));
});

it('编辑弹窗可改名称和简介，保存后调用 updateTemplate', async () => {
  renderPage();
  await waitFor(() => expect(screen.getByText('母版')).toBeTruthy());
  fireEvent.click(screen.getByLabelText('更多操作：母版'));
  fireEvent.click(screen.getByRole('menuitem', { name: '编辑' }));
  expect(screen.getByRole('dialog', { name: '编辑模板' })).toBeTruthy();
  const name = screen.getByPlaceholderText('模板名称') as HTMLInputElement;
  const desc = screen.getByPlaceholderText('这个模板适合做什么？可用于哪些场景？') as HTMLTextAreaElement;
  expect(name.value).toBe('母版');
  expect(desc.value).toBe('原简介');
  fireEvent.change(name, { target: { value: '新名字' } });
  fireEvent.change(desc, { target: { value: '新简介内容' } });
  fireEvent.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(mocks.updateTemplate).toHaveBeenCalledWith('tpl-1', {
    title: '新名字', description: '新简介内容',
  }));
});

it('载入副本按钮旁的编辑图标进入模拟器编辑模板本体', async () => {
  renderPage();
  await waitFor(() => expect(screen.getByText('母版')).toBeTruthy());
  // 点 ✎ 进入模板本体编辑页，而不是打开名称/简介弹窗
  fireEvent.click(screen.getByLabelText('编辑模板内容：母版'));
  expect(mocks.router.push).toHaveBeenCalledWith('/simulator/template/tpl-1');
  expect(screen.queryByRole('dialog', { name: '编辑模板' })).toBeNull();
  // 点编辑图标不应触发复制模板
  expect(mocks.copyTemplate).not.toHaveBeenCalled();
});
