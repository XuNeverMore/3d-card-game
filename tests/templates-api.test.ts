/** 模板 HTTP 接口的入参校验与路由连通性（用临时 store，绝不碰用户数据） */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = 'http://test.local/api/templates';
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

let tmpFile = '';

interface Routes {
  listTemplates: (req: Request) => Promise<Response>;
  createTemplate: (req: Request) => Promise<Response>;
  getTemplate: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  patchTemplate: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  trashTemplate: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  copyTemplate: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  restoreTemplate: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  purgeTemplate: (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
}

let R: Routes;

beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagecraft-tpl-api-'));
  tmpFile = path.join(dir, 'store.json');
  fs.writeFileSync(tmpFile, JSON.stringify({ simulatorSaves: [], simulatorSaveFolders: [] }));
  process.env.STAGECRAFT_STORE_FILE = tmpFile;
  vi.resetModules();
  const [listMod, copyMod, idMod, restoreMod, purgeMod] = await Promise.all([
    import('../app/api/templates/route'),
    import('../app/api/templates/[id]/copy/route'),
    import('../app/api/templates/[id]/route'),
    import('../app/api/templates/[id]/restore/route'),
    import('../app/api/templates/[id]/purge/route'),
  ]);
  R = {
    listTemplates: listMod.GET, createTemplate: listMod.POST,
    getTemplate: idMod.GET, patchTemplate: idMod.PATCH, trashTemplate: idMod.DELETE,
    copyTemplate: copyMod.POST, restoreTemplate: restoreMod.POST, purgeTemplate: purgeMod.DELETE,
  };
});

afterAll(() => {
  delete process.env.STAGECRAFT_STORE_FILE;
  if (tmpFile) fs.rmSync(path.dirname(tmpFile), { recursive: true, force: true });
});

describe('模板 HTTP 接口', () => {
  it('列表接口与回收站参数可用', async () => {
    const res = await R.listTemplates(new Request(root));
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
    const trashed = await R.listTemplates(new Request(root + '?trashed=1'));
    expect(Array.isArray(await trashed.json())).toBe(true);
  });

  it('新建模板：缺少 state / fromSaveId 时拒绝', async () => {
    const bad = await R.createTemplate(new Request(root, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '空' }),
    }));
    expect(bad.status).toBe(400);
    const missing = await R.createTemplate(new Request(root, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fromSaveId: 'not-exist' }),
    }));
    expect(missing.status).toBe(404);
  });

  it('PATCH 接受 title 与 description，假删除/还原/彻底删除全链路', async () => {
    const created = await R.createTemplate(new Request(root, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '接口测试模板', description: '原简介', state: { cards: [], env: {}, texts: [], effects: [], layers: [] } }),
    }));
    expect(created.status).toBe(201);
    const { id } = await created.json();
    const patched = await R.patchTemplate(new Request(root + '/' + id, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '改名', description: '新简介' }),
    }), ctx(id));
    expect(patched.status).toBe(200);
    const data = await patched.json();
    expect(data.title).toBe('改名');
    expect(data.description).toBe('新简介');
    const detail = await R.getTemplate(new Request(root + '/' + id), ctx(id));
    expect((await detail.json()).description).toBe('新简介');
    expect((await R.trashTemplate(new Request(root + '/' + id, { method: 'DELETE' }), ctx(id))).status).toBe(200);
    expect((await R.restoreTemplate(new Request(root + '/' + id + '/restore', { method: 'POST' }), ctx(id))).status).toBe(200);
    expect((await R.purgeTemplate(new Request(root + '/' + id + '/purge', { method: 'DELETE' }), ctx(id))).status).toBe(200);
    const gone = await R.patchTemplate(new Request(root + '/' + id, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}),
    }), ctx(id));
    expect(gone.status).toBe(404);
  });

  it('详情/复制/回收站接口对不存在的模板返回 404', async () => {
    expect((await R.getTemplate(new Request(root + '/missing'), ctx('missing'))).status).toBe(404);
    expect((await R.copyTemplate(new Request(root + '/missing/copy', { method: 'POST' }), ctx('missing'))).status).toBe(404);
    expect((await R.patchTemplate(new Request(root + '/missing', {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'x' }),
    }), ctx('missing'))).status).toBe(404);
    expect((await R.trashTemplate(new Request(root + '/missing', { method: 'DELETE' }), ctx('missing'))).status).toBe(404);
    expect((await R.restoreTemplate(new Request(root + '/missing/restore', { method: 'POST' }), ctx('missing'))).status).toBe(404);
    const purge = await R.purgeTemplate(new Request(root + '/missing/purge', { method: 'DELETE' }), ctx('missing'));
    expect(purge.status).toBe(200);
    expect((await purge.json()).ok).toBe(false);
  });
});
