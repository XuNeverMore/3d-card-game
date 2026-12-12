/**
 * 阶段 3 对外接口（docs/卡牌排列布局设计与接口方案.md §8）。
 *
 * 验收口径：目录与 capabilities 同源；resolve 只读且与内核一致；内置不可覆盖/删除；
 * apply 按 allKeys 写入并可落库；错误码 400/404/409/422/423/429。
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_SIM_STATE } from '../src/simulator/types';
import { resolveLayout, REF_FRAME } from '../src/core/cardLayouts';

const root = 'http://test.local/api/simulator/layouts';
const post = (url: string, body: unknown) => new Request(url, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

let tmpFile = '';
/* eslint-disable @typescript-eslint/no-explicit-any */
let routes: any;
let store: any;

beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagecraft-layouts-'));
  tmpFile = path.join(dir, 'store.json');
  fs.writeFileSync(tmpFile, JSON.stringify({ simulatorSaves: [], layouts: [] }));
  process.env.STAGECRAFT_STORE_FILE = tmpFile;
  vi.resetModules();
  routes = {
    list: (await import('../app/api/simulator/layouts/route')),
    byId: (await import('../app/api/simulator/layouts/[id]/route')),
    resolve: (await import('../app/api/simulator/layouts/resolve/route')),
    apply: (await import('../app/api/simulator/layouts/apply/route')),
    capabilities: (await import('../app/api/simulator/capabilities/route')),
  };
  store = (await import('../lib/store.mjs')).store;
});

afterAll(() => {
  delete process.env.STAGECRAFT_STORE_FILE;
  if (tmpFile) fs.rmSync(path.dirname(tmpFile), { recursive: true, force: true });
});

describe('GET /layouts 与 capabilities', () => {
  it('目录含 16 种内置布局（P0 8 + P1 8），参数表与默认值齐全', async () => {
    const res = await routes.list.GET();
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(doc.count).toBe(16);
    expect(doc.builtinCount).toBe(16);
    expect(doc.customCount).toBe(0);
    expect(doc.quota).toBe(100);
    expect(doc.families.array).toBe('规整阵列');
    const fan = doc.layouts.find((l: any) => l.id === 'fan');
    expect(fan).toMatchObject({ name: '扇形', family: 'arc', builder: 'fan', builtin: true, priority: 'P0' });
    expect(fan.params.find((p: any) => p.name === 'spanX')).toMatchObject({ kind: 'number', default: 2.55, unit: 'worldUnits' });
    expect(fan.defaults.spacing).toBe(1);
    expect(doc.layouts.filter((l: any) => l.priority === 'P1')).toHaveLength(8);
  });

  it('capabilities.layouts 与目录同源，含 resolve/apply 地址', async () => {
    const doc = await (await routes.capabilities.GET(new Request('http://test.local/api/simulator/capabilities'))).json();
    expect(doc.layouts.path).toBe('/api/simulator/layouts');
    expect(doc.layouts.resolve.path).toBe('/api/simulator/layouts/resolve');
    expect(doc.layouts.catalog.map((e: any) => e.id)).toEqual(
      (await (await routes.list.GET()).json()).layouts.map((e: any) => e.id));
    expect(doc.stateFields.layout).toBeTruthy();
  });

  it('GET /layouts/{id}：内置可读，未知 404', async () => {
    const ok = await routes.byId.GET(new Request(root + '/fan'), ctx('fan'));
    expect(ok.status).toBe(200);
    expect((await ok.json()).name).toBe('扇形');
    expect((await routes.byId.GET(new Request(root + '/nope'), ctx('nope'))).status).toBe(404);
  });
});

describe('POST /layouts 与 DELETE /layouts/{id}', () => {
  it('非法定义返回 422 且 issues 定位到字段', async () => {
    const bad = await routes.list.POST(post(root, { id: 'Bad_ID', name: '', family: 'array', builder: 'grid' }));
    expect(bad.status).toBe(422);
    const doc = await bad.json();
    expect(doc.valid).toBe(false);
    expect(doc.issues.map((i: any) => i.path.join('.'))).toEqual(expect.arrayContaining(['id', 'name']));
  });

  it('参数越界 / 未知参数返回 422 并定位到 params 字段', async () => {
    const over = await routes.list.POST(post(root, {
      id: 'bad-range', name: '越界', family: 'array', builder: 'grid', params: { cols: 99, gapX: 1.2 },
    }));
    expect(over.status).toBe(422);
    expect((await over.json()).issues.map((i: any) => i.path.join('.'))).toContain('params.cols');
    const unknown = await routes.list.POST(post(root, {
      id: 'bad-key', name: '未知参数', family: 'array', builder: 'grid', params: { nope: 1 },
    }));
    expect((await unknown.json()).issues.map((i: any) => i.path.join('.'))).toContain('params.nope');
  });

  it('内置 id 返回 409，同 id 自定义可覆盖', async () => {
    expect((await routes.list.POST(post(root, { id: 'grid', name: '覆盖', family: 'array', builder: 'grid' }))).status).toBe(409);
    const body = { id: 'wall-6col', name: '六列信息墙', family: 'array', builder: 'grid', params: { cols: 6, gapX: 1.15 } };
    const created = await routes.list.POST(post(root, body));
    expect(created.status).toBe(201);
    const createdDoc = await created.json();
    expect(createdDoc.layout).toMatchObject({ id: 'wall-6col', builder: 'grid', builtin: false });
    expect(createdDoc.layout.defaults.cols).toBe(6);
    const updated = await routes.list.POST(post(root, { ...body, name: '改名' }));
    expect(updated.status).toBe(200);
    expect((await updated.json()).created).toBe(false);
    expect((await (await routes.list.GET()).json()).customCount).toBe(1);
  });

  it('explicit 布局需要 slots；内置不可删，自定义可删', async () => {
    const noSlots = await routes.list.POST(post(root, { id: 'diag', name: '斜列', family: 'array', builder: 'explicit' }));
    expect(noSlots.status).toBe(422);
    expect((await noSlots.json()).issues.map((i: any) => i.path.join('.'))).toContain('slots');
    expect((await routes.byId.DELETE(new Request(root + '/fan', { method: 'DELETE' }), ctx('fan'))).status).toBe(409);
    expect((await routes.byId.DELETE(new Request(root + '/missing', { method: 'DELETE' }), ctx('missing'))).status).toBe(404);
    expect((await routes.byId.DELETE(new Request(root + '/wall-6col', { method: 'DELETE' }), ctx('wall-6col'))).status).toBe(200);
    expect((await (await routes.list.GET()).json()).customCount).toBe(0);
  });
});

describe('POST /layouts/resolve', () => {
  it('与内核同一套参数算出的位姿逐位相等', async () => {
    const res = await routes.resolve.POST(post(root + '/resolve', {
      layout: { id: 'grid', params: { cols: 4, gapX: 1.2 } }, count: 9,
      cards: ['a','b','c','d','e','f','g','h','i'], fit: 'contain',
    }));
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(doc.ok).toBe(true);
    expect(doc.placements).toHaveLength(9);
    expect(doc.placements[0].id).toBe('a');
    expect(doc.layout.builder).toBe('grid');
    expect(doc.layout.params.cols).toBe(4);
    expect(doc.fit.fits).toBe(true);
    const kernel = resolveLayout('grid', { frame: REF_FRAME, count: 9, center: [0, 1.68], params: { cols: 4, gapX: 1.2 } });
    expect(doc.placements[0].x).toBeCloseTo(kernel.placements[0].x, 6);
    expect(doc.fit.scale).toBeCloseTo(kernel.s, 6);
  });

  it('省略 cards/frame 用 slot-N，frame 默认值等于 REF_FRAME', async () => {
    const doc = await (await routes.resolve.POST(post(root + '/resolve', { layout: { id: 'fan' }, count: 3 }))).json();
    expect(doc.placements.map((p: any) => p.id)).toEqual(['slot-0','slot-1','slot-2']);
    expect(doc.layout.params.spanX).toBe(2.55);
  });

  it('自定义布局按 builder + 已保存参数复现，explicit 循环复用槽位', async () => {
    await routes.list.POST(post(root, {
      id: 'tight-grid', name: '紧凑网格', family: 'array', builder: 'grid', params: { cols: 2, gapX: 1.1 },
    }));
    const fromCustom = await (await routes.resolve.POST(post(root + '/resolve', {
      layout: { id: 'tight-grid' }, count: 4,
    }))).json();
    const fromKernel = await (await routes.resolve.POST(post(root + '/resolve', {
      layout: { id: 'grid', params: { cols: 2, gapX: 1.1 } }, count: 4,
    }))).json();
    expect(fromCustom.placements.map((p: any) => p.x)).toEqual(fromKernel.placements.map((p: any) => p.x));
    expect(fromCustom.layout.params.cols).toBe(2);

    await routes.list.POST(post(root, {
      id: 'opening-diagonal', name: '片头斜列', family: 'array', builder: 'explicit', space: 'normalized',
      slots: [{ u: -0.8, v: 0.5, rz: 0.12 }, { u: 0, v: 0 }, { u: 0.8, v: -0.5, rz: -0.12 }],
    }));
    const diag = await (await routes.resolve.POST(post(root + '/resolve', {
      layout: { id: 'opening-diagonal' }, count: 5,
    }))).json();
    expect(diag.placements).toHaveLength(5);
    expect(diag.placements[0].x).toBeCloseTo(diag.placements[3].x, 6); // 槽位循环
    expect(diag.placements[0].rz).toBeCloseTo(0.12, 6);
  });

  it('缺 layout / 卡数越界 / 未知布局 / 非有限数值各自返回对应错误码', async () => {
    expect((await routes.resolve.POST(post(root + '/resolve', { count: 3 }))).status).toBe(400);
    const bad = await routes.resolve.POST(post(root + '/resolve', { layout: { id: 'grid' }, count: 0 }));
    expect(bad.status).toBe(422);
    expect((await bad.json()).issues.map((i: any) => i.path.join('.'))).toContain('count');
    expect((await routes.resolve.POST(post(root + '/resolve', { layout: { id: 'nope' }, count: 3 }))).status).toBe(404);
    const nan = await routes.resolve.POST(post(root + '/resolve', {
      layout: { id: 'grid', params: { cols: null } }, count: 3,
    }));
    expect(nan.status).toBe(422);
    expect((await nan.json()).issues.map((i: any) => i.path.join('.'))).toContain('layout.params.cols');
  });
});

describe('硬限制（§8.4）', () => {
  it('请求体超过 256 KB 返回 400', async () => {
    const huge = 'x'.repeat(300 * 1024);
    const res = await routes.list.POST(post(root, { id: 'huge', name: huge, family: 'array', builder: 'grid' }));
    expect(res.status).toBe(400);
  });

  it('自定义布局达到配额后返回 429', async () => {
    const existing = store.listLayouts().length;
    for (let i = existing; i < 100; i++) {
      const r = store.saveLayout({ id: 'quota-' + i, name: '配额', family: 'array', builder: 'grid' });
      expect(r.ok).toBe(true);
    }
    expect(store.listLayouts()).toHaveLength(100);
    const res = await routes.list.POST(post(root, {
      id: 'over-quota', name: '超额', family: 'array', builder: 'grid',
    }));
    expect(res.status).toBe(429);
  });
});

describe('POST /layouts/apply', () => {
  const saveCards = () => ['a','b','c'].map((id, i) => ({
    id, card: { id: 'k-' + id, name: id, kind: 'person' },
    x: i - 1, y: 1.68, z: 0, rx: 0, ry: 0, rz: 0, s: 0.5, o: 1, selected: false,
  }));

  it('按 allKeys 写入卡牌基础值与轨道全部关键帧，并记下 state.layout', async () => {
    store.saveSimulatorSave({ id: 'sim-apply', title: '应用测试', state: {
      ...JSON.parse(JSON.stringify(DEFAULT_SIM_STATE)),
      cards: saveCards(),
      animation: { version: 1, duration: 90, aspect: '16:9', excluded: [], tracks: [
        { target: 'card:a', property: 'x', keys: [{ frame: 0, value: -1, curve: 'linear' }, { frame: 90, value: 1, curve: 'hold' }] },
      ] },
    } });
    const res = await routes.apply.POST(post(root + '/apply', {
      saveId: 'sim-apply', layout: { id: 'fan' }, target: 'all', mode: 'allKeys',
    }));
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(doc.ok).toBe(true);
    expect(doc.cards).toHaveLength(3);
    expect(doc.layout).toMatchObject({ id: 'fan', builder: 'fan', order: 'x' });
    expect(doc.save.updatedAt).toBeTruthy();
    const saved = store.getSimulatorSave('sim-apply');
    const a = saved.state.cards.find((c: any) => c.id === 'a');
    const keys = saved.state.animation.tracks[0].keys;
    expect(keys.every((k: any) => k.value === a.x)).toBe(true);
    expect(saved.state.layout.builder).toBe('fan');
  });

  it('mode=base 保留已有轨道；模板 423、存档不存在 404', async () => {
    const before = store.getSimulatorSave('sim-apply').state.animation.tracks[0].keys.map((k: any) => k.value);
    const res = await routes.apply.POST(post(root + '/apply', {
      saveId: 'sim-apply', layout: { id: 'grid' }, mode: 'base',
    }));
    expect(res.status).toBe(200);
    expect(store.getSimulatorSave('sim-apply').state.animation.tracks[0].keys.map((k: any) => k.value)).toEqual(before);
    expect(store.getSimulatorSave('sim-apply').state.layout.id).toBe('grid');

    store.saveSimulatorTemplate({ id: 'tpl-layout', title: '母版', state: { ...DEFAULT_SIM_STATE, cards: saveCards() } });
    expect((await routes.apply.POST(post(root + '/apply', {
      saveId: 'tpl-layout', layout: { id: 'grid' },
    }))).status).toBe(423);
    expect((await routes.apply.POST(post(root + '/apply', {
      saveId: 'sim-missing', layout: { id: 'grid' },
    }))).status).toBe(404);
    expect((await routes.apply.POST(post(root + '/apply', { layout: { id: 'grid' } }))).status).toBe(400);
  });

  it('target 指定部分卡：其余卡位姿不动', async () => {
    const before = store.getSimulatorSave('sim-apply').state.cards.find((c: any) => c.id === 'c');
    const res = await routes.apply.POST(post(root + '/apply', {
      saveId: 'sim-apply', layout: { id: 'list', params: { direction: 'horizontal' } }, target: ['a','b'],
    }));
    expect(res.status).toBe(200);
    expect((await res.json()).layout.ids).toEqual(['a','b']);
    const after = store.getSimulatorSave('sim-apply').state.cards.find((c: any) => c.id === 'c');
    expect(after.x).toBe(before.x);
  });
});
