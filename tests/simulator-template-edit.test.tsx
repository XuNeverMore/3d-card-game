// @vitest-environment jsdom
/**
 * 模板本体编辑模式：
 *   · 从 /simulator/template/[id] 打开，state 来自模板详情
 *   · 顶栏显示「保存模板」而非「存为模板」，且不跳转到新存档
 *   · 自动保存 / 手动保存 / 说明保存都走 updateTemplate，绝不写普通存档
 */
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TemplateEditPage from '../app/simulator/template/[id]/page';
import { DEFAULT_SIM_STATE, type SimulatorState } from '../src/simulator/types';

const mocks = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  getSave: vi.fn(),
  writeSave: vi.fn(),
  updateSave: vi.fn(),
  updateTemplate: vi.fn(),
  listSaves: vi.fn(),
  listFolders: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: 'tpl-1' }),
}));
vi.mock('../src/api', () => ({
  api: {
    getSimulatorSave: mocks.getSave,
    saveSimulatorSave: mocks.writeSave,
    updateSimulatorSave: mocks.updateSave,
    updateTemplate: mocks.updateTemplate,
    listSimulatorSaves: mocks.listSaves,
    listSimulatorSaveFolders: mocks.listFolders,
  },
}));
vi.mock('../src/simulator/SimulatorStage', () => ({
  SimulatorStage: ({ state }: { state: SimulatorState }) => (
    <output data-testid="stage">{state.env.terrain}</output>
  ),
}));
vi.mock('../src/cards/stageArt', async importOriginal => ({
  ...await importOriginal<typeof import('../src/cards/stageArt')>(), stageThumb: () => '',
}));

const tplState: SimulatorState = {
  ...DEFAULT_SIM_STATE,
  env: { ...DEFAULT_SIM_STATE.env, terrain: 'city', stageTexture: 'tpl-scene' },
};

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.clearAllMocks();
});

it('以模板本体模式打开：读模板 state、显示保存模板按钮、隐藏存为模板', async () => {
  mocks.getSave.mockResolvedValue({
    id: 'tpl-1', title: '人物介绍母版', description: '原简介', automatic: false,
    state: tplState,
  });
  render(<StrictMode><TemplateEditPage /></StrictMode>);
  expect((await screen.findByTestId('stage')).textContent).toBe('city');
  expect(screen.getByRole('button', { name: /保存模板/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '存为模板' })).toBeNull();
  expect(screen.getByText(/模板本体/)).toBeTruthy();
});

it('手动保存写回模板本体，不新建存档也不跳转', async () => {
  mocks.getSave.mockResolvedValue({ id: 'tpl-1', title: '人物介绍母版', state: tplState });
  mocks.updateTemplate.mockResolvedValue({ id: 'tpl-1', updatedAt: '' });
  render(<TemplateEditPage />);
  await screen.findByTestId('stage');
  fireEvent.click(screen.getByRole('button', { name: /保存模板/ }));
  await waitFor(() => expect(mocks.updateTemplate).toHaveBeenCalledWith('tpl-1', expect.objectContaining({ state: expect.any(Object) })));
  expect(mocks.writeSave).not.toHaveBeenCalled();
  expect(mocks.router.replace).not.toHaveBeenCalled();
  expect(mocks.router.push).not.toHaveBeenCalled();
});

it('编辑触发的自动保存走 updateTemplate，不落普通存档', async () => {
  mocks.getSave.mockResolvedValue({ id: 'tpl-1', title: '母版', state: tplState });
  mocks.updateTemplate.mockResolvedValue({ id: 'tpl-1', updatedAt: '' });
  render(<TemplateEditPage />);
  await screen.findByTestId('stage');
  // 改播放倍速触发一次真实 state 变化；350ms 后自动保存应写回模板
  const speed = screen.getByLabelText(/播放倍速/) as HTMLSelectElement;
  fireEvent.change(speed, { target: { value: '2' } });
  await waitFor(() => expect(mocks.updateTemplate).toHaveBeenCalled(), { timeout: 2000 });
  expect(mocks.writeSave).not.toHaveBeenCalled();
});
