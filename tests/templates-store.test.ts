/**
 * 模板（存档的一种）数据层契约：
 *   · 模板与普通存档共用 simulatorSaves 集合，用 kind:'template' 区分
 *   · 复制模板 = 深克隆 state 生成新存档，模板本体绝不改写
 *   · 模拟器自动保存不能覆盖模板
 *   · 假删除进回收站、可还原、彻底删除不影响已复制出的存档
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_SIM_STATE } from '../src/simulator/types';

let tmpFile = '';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let store: any;

const stateOf = (marker: string) => ({
  ...JSON.parse(JSON.stringify(DEFAULT_SIM_STATE)),
  // 放一个自定义字段区分副本与母本
  _marker: marker,
});

beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagecraft-tpl-'));
  tmpFile = path.join(dir, 'store.json');
  fs.writeFileSync(tmpFile, JSON.stringify({ simulatorSaves: [], simulatorSaveFolders: [] }));
  process.env.STAGECRAFT_STORE_FILE = tmpFile;
  // 清掉 vitest 可能已缓存的 store 模块，重新按临时路径加载
  vi.resetModules();
  store = (await import('../lib/store.mjs')).store;
});

afterAll(() => {
  delete process.env.STAGECRAFT_STORE_FILE;
  if (tmpFile) fs.rmSync(path.dirname(tmpFile), { recursive: true, force: true });
});

describe('模板数据存储层', () => {
  it('列表按 kind 分流：普通存档列表不含模板，模板列表只含模板', () => {
    store.saveSimulatorSave({ id: 'sim-a', title: '普通存档', state: stateOf('save') });
    const tpl = store.saveSimulatorTemplate({ id: 'tpl-1', title: '母版', state: stateOf('origin') });
    expect(tpl.kind).toBe('template');
    expect(store.listSimulatorSaves().map((s: { id: string }) => s.id)).toEqual(['sim-a']);
    const templates = store.listSimulatorTemplates(false);
    expect(templates.map((t: { id: string }) => t.id)).toEqual(['tpl-1']);
    expect(templates[0].cardCount).toBe(0);
  });

  it('复制模板生成全新 id 的普通存档，state 深克隆且不回写模板', () => {
    const before = store.getSimulatorSave('tpl-1');
    const copy = store.copySimulatorTemplate('tpl-1', { title: '我的副本' });
    expect(copy.id).not.toBe('tpl-1');
    expect(copy.kind).toBe('save');
    expect(copy.sourceTemplateId).toBe('tpl-1');
    expect(copy.title).toBe('我的副本');
    expect(copy.state._marker).toBe('origin');

    // 改副本的 state，模板本体必须原样
    copy.state._marker = 'edited';
    const after = store.getSimulatorSave('tpl-1');
    expect((after.state as { _marker: string })._marker).toBe('origin');
    expect(after.state).toEqual(before.state);
  });

  it('模拟器的 saveSimulatorSave 遇到模板 id 时不能覆盖模板', () => {
    const before = JSON.parse(JSON.stringify(store.getSimulatorSave('tpl-1')));
    const result = store.saveSimulatorSave({ id: 'tpl-1', title: '被覆盖', state: stateOf('hacked') });
    expect(result.title).toBe('母版');
    expect(store.getSimulatorSave('tpl-1')).toEqual(before);
  });

  it('普通存档可升级为模板，原存档保留', () => {
    const tpl = store.createSimulatorTemplateFromSave('sim-a', { title: '存档转的模板' });
    expect(tpl.kind).toBe('template');
    expect(tpl.title).toBe('存档转的模板');
    expect(store.getSimulatorSave('sim-a')).toBeTruthy();
    expect(store.getSimulatorSave('sim-a').kind).toBe('save');
  });

  it('名称和简介可编辑并出现在列表摘要里，副本继承简介', () => {
    store.saveSimulatorTemplate({
      id: 'tpl-desc', title: '初始名', description: '初始简介', state: stateOf('desc'),
    });
    expect(store.listSimulatorTemplates(false).find((t: { id: string }) => t.id === 'tpl-desc').description).toBe('初始简介');

    store.saveSimulatorTemplate({ id: 'tpl-desc', title: '新名字', description: '改过的简介' });
    const edited = store.getSimulatorSave('tpl-desc');
    expect(edited.title).toBe('新名字');
    expect(edited.description).toBe('改过的简介');
    expect((edited.state as { _marker: string })._marker).toBe('desc'); // 编辑元数据不动 state

    const copy = store.copySimulatorTemplate('tpl-desc');
    expect(store.getSimulatorSave(copy.id).description).toBe('改过的简介');
    store.purgeSimulatorTemplate('tpl-desc');
  });

  it('假删除进回收站、可还原；彻底删除不影响派生存档', () => {
    const copy = store.copySimulatorTemplate('tpl-1', { title: '副本甲' });
    expect(store.listSimulatorTemplates(false).some((t: { id: string }) => t.id === 'tpl-1')).toBe(true);
    store.trashSimulatorTemplate('tpl-1');
    expect(store.listSimulatorTemplates(false).some((t: { id: string }) => t.id === 'tpl-1')).toBe(false);
    expect(store.listSimulatorTemplates(true).some((t: { id: string }) => t.id === 'tpl-1')).toBe(true);
    // 回收站里的模板不能再复制
    expect(store.copySimulatorTemplate('tpl-1')).toBeNull();

    store.restoreSimulatorTemplate('tpl-1');
    expect(store.listSimulatorTemplates(false).some((t: { id: string }) => t.id === 'tpl-1')).toBe(true);
    store.purgeSimulatorTemplate('tpl-1');
    expect(store.getSimulatorSave('tpl-1')).toBeNull();
    // 派生存档仍然在
    expect(store.getSimulatorSave(copy.id).sourceTemplateId).toBe('tpl-1');
  });

  it('不存在的模板操作返回 null / false', () => {
    expect(store.copySimulatorTemplate('tpl-missing')).toBeNull();
    expect(store.trashSimulatorTemplate('tpl-missing')).toBeNull();
    expect(store.restoreSimulatorTemplate('tpl-missing')).toBeNull();
    expect(store.purgeSimulatorTemplate('tpl-missing')).toBe(false);
  });
});
