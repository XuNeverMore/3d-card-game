// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { StylesPage } from '../src/ui/StylesPage';

const STYLE = {
  id: 's1', name: '玄黑漆',
  decoration: { asset: '', scale: 0.42, visible: true, offsetX: 0, offsetY: 0 },
  nameSeal: { insetX: 0.009, insetY: 0.009, padX: 0.014, padY: 0.016 },
};

afterEach(cleanup);

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [STYLE] })));
});

describe('卡面样式页（只做正面）', () => {
  it('只有正面，卡背已经不在这里', async () => {
    render(createElement(StylesPage));
    await waitFor(() => expect(screen.getAllByText('玄黑漆').length).toBeGreaterThan(0));
    // 正面的编辑能力还在
    expect(screen.getByText('姓名印章')).toBeTruthy();
    // 正反 Tab 与「应用到牌库全部卡片」都随卡背拆分一起下线
    expect(screen.queryByText('背面')).toBeNull();
    expect(screen.queryByText('应用到牌库全部卡片')).toBeNull();
    // 卡背改到独立页面，这里只留一个入口
    expect(screen.getByText('去编辑卡背')).toBeTruthy();
  });

  it('新建样式进入编辑态并出现保存', async () => {
    render(createElement(StylesPage));
    await waitFor(() => expect(screen.getAllByText('玄黑漆').length).toBeGreaterThan(0));
    fireEvent.click(screen.getByText('+ 新建样式'));
    await waitFor(() => expect(screen.getByText('保存')).toBeTruthy());
  });

  it('编辑态：卡面预览独立成块，保存/取消常驻底部操作栏', async () => {
    render(createElement(StylesPage));
    await waitFor(() => expect(screen.getAllByText('玄黑漆').length).toBeGreaterThan(0));
    // 未编辑时没有底部操作栏
    expect(document.querySelector('.styles-footer')).toBeNull();
    fireEvent.click(screen.getByText('+ 新建样式'));
    await waitFor(() => expect(screen.getByText('保存')).toBeTruthy());
    const footer = document.querySelector('.styles-footer');
    expect(footer).toBeTruthy();
    expect(footer?.querySelector('button.primary')?.textContent).toContain('保存');
    expect([...footer!.querySelectorAll('button')].some((b) => b.textContent === '取消')).toBe(true);
    // 卡面预览单独成块，供 CSS 固定；操作栏不在可滚动内容里
    expect(document.querySelector('.styles-preview')).toBeTruthy();
    expect(document.querySelector('.styles-body .styles-footer')).toBeNull();
    expect(document.querySelector('.styles-body')?.classList.contains('editing')).toBe(true);
  });

  it('印文复用文字编辑器的文本属性，但没有动画', async () => {
    render(createElement(StylesPage));
    await waitFor(() => expect(screen.getAllByText('玄黑漆').length).toBeGreaterThan(0));
    fireEvent.click(screen.getByText('+ 新建样式'));
    await waitFor(() => expect(screen.getByText('印文样式（复用文字编辑器 · 无动画）')).toBeTruthy());
    expect(screen.getByLabelText('字号')).toBeTruthy();
    expect(screen.getByLabelText('字间距')).toBeTruthy();
    expect(screen.getByLabelText('字重')).toBeTruthy();
    expect(screen.queryByText('动画')).toBeNull();
    expect(screen.getByText(/内边距只改印章留白/)).toBeTruthy();
  });
});
