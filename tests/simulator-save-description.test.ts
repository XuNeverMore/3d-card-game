/**
 * 存档「说明」字段契约：
 *   · 新建存档时带上说明，列表摘要与详情都能读到
 *   · 后续自动保存不再传说明时，原有说明不能被冲掉
 *   · updateSimulatorSave 只改元信息（标题 / 说明 / 文件夹），不动舞台 state
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_SIM_STATE } from '../src/simulator/types';

let tmpFile = '';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let store: any;

beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagecraft-desc-'));
  tmpFile = path.join(dir, 'store.json');
  fs.writeFileSync(tmpFile, JSON.stringify({ simulatorSaves: [], simulatorSaveFolders: [] }));
  process.env.STAGECRAFT_STORE_FILE = tmpFile;
  vi.resetModules();
  store = (await import('../lib/store.mjs')).store;
});

afterAll(() => {
  delete process.env.STAGECRAFT_STORE_FILE;
  if (tmpFile) fs.rmSync(path.dirname(tmpFile), { recursive: true, force: true });
});

describe('存档说明', () => {
  it('新建存档带上说明，列表与详情都能读到', () => {
    store.saveSimulatorSave({
      id: 'with-desc', title: '朝堂镜头', description: '第一稿：只走中轴推进', state: DEFAULT_SIM_STATE,
    });
    const summary = store.listSimulatorSaves().find((item: { id: string }) => item.id === 'with-desc');
    expect(summary.description).toBe('第一稿：只走中轴推进');
    expect(store.getSimulatorSave('with-desc').description).toBe('第一稿：只走中轴推进');
  });

  it('自动保存没有再传说明时保留原说明', () => {
    store.saveSimulatorSave({ id: 'with-desc', title: '朝堂镜头', state: DEFAULT_SIM_STATE });
    expect(store.getSimulatorSave('with-desc').description).toBe('第一稿：只走中轴推进');
  });

  it('改说明只动元信息，舞台 state 与创建时间不变', () => {
    const before = store.getSimulatorSave('with-desc');
    const updated = store.updateSimulatorSave('with-desc', { title: '朝堂镜头 · 定稿', description: '改成横移' });
    expect(updated.description).toBe('改成横移');
    expect(updated.title).toBe('朝堂镜头 · 定稿');
    expect(updated.state).toEqual(before.state);
    expect(updated.createdAt).toBe(before.createdAt);
  });

  it('空标题不会覆盖已有标题，找不到存档时返回 null', () => {
    const updated = store.updateSimulatorSave('with-desc', { title: '   ' });
    expect(updated.title).toBe('朝堂镜头 · 定稿');
    expect(store.updateSimulatorSave('missing', { description: 'x' })).toBeNull();
  });
});
