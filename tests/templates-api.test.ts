/** 模板 HTTP 接口的入参校验与路由连通性 */
import { describe, expect, it } from 'vitest';
import { GET as listTemplates, POST as createTemplate } from '../app/api/templates/route';
import { GET as getTemplate, PATCH as patchTemplate, DELETE as trashTemplate } from '../app/api/templates/[id]/route';
import { POST as copyTemplate } from '../app/api/templates/[id]/copy/route';
import { POST as restoreTemplate } from '../app/api/templates/[id]/restore/route';
import { DELETE as purgeTemplate } from '../app/api/templates/[id]/purge/route';

const root = 'http://test.local/api/templates';
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe('模板 HTTP 接口', () => {
  it('列表接口与回收站参数可用', async () => {
    const res = await listTemplates(new Request(root));
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
    const trashed = await listTemplates(new Request(root + '?trashed=1'));
    expect(Array.isArray(await trashed.json())).toBe(true);
  });

  it('新建模板：缺少 state / fromSaveId 时拒绝', async () => {
    const bad = await createTemplate(new Request(root, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '空' }),
    }));
    expect(bad.status).toBe(400);
    const missing = await createTemplate(new Request(root, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fromSaveId: 'not-exist' }),
    }));
    expect(missing.status).toBe(404);
  });

  it('详情/复制/回收站接口对不存在的模板返回 404', async () => {
    expect((await getTemplate(new Request(root + '/missing'), ctx('missing'))).status).toBe(404);
    expect((await copyTemplate(new Request(root + '/missing/copy', { method: 'POST' }), ctx('missing'))).status).toBe(404);
    expect((await patchTemplate(new Request(root + '/missing', {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'x' }),
    }), ctx('missing'))).status).toBe(404);
    expect((await trashTemplate(new Request(root + '/missing', { method: 'DELETE' }), ctx('missing'))).status).toBe(404);
    expect((await restoreTemplate(new Request(root + '/missing/restore', { method: 'POST' }), ctx('missing'))).status).toBe(404);
    const purge = await purgeTemplate(new Request(root + '/missing/purge', { method: 'DELETE' }), ctx('missing'));
    expect(purge.status).toBe(200);
    expect((await purge.json()).ok).toBe(false);
  });
});
