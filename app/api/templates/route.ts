import { NextResponse } from 'next/server';
import { store } from '../../../lib/store.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 列出模板；?trashed=1 列回收站里的（假删除）模板 */
export async function GET(req: Request) {
  const trashed = new URL(req.url).searchParams.get('trashed') === '1';
  return NextResponse.json(store.listSimulatorTemplates(trashed));
}

/**
 * 新建模板：
 *  - 传 state（模拟器 state 对象）→ 直接把这份舞台存成模板；
 *  - 传 fromSaveId（一份普通存档的 id）→ 把那份存档复制成模板，原存档不动。
 * 供模拟器「存为模板」、存档列表「转为模板」以及外部服务调用。
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '请求体无效' }, { status: 400 });
  }
  const title = typeof body.title === 'string' ? body.title.slice(0, 120) : '';
  const description = typeof body.description === 'string' ? body.description.slice(0, 500) : '';
  const folder = typeof body.folder === 'string' ? body.folder.slice(0, 80) : '';

  if (typeof body.fromSaveId === 'string' && body.fromSaveId) {
    const record = store.createSimulatorTemplateFromSave(body.fromSaveId, { title, description, folder });
    if (!record) return NextResponse.json({ error: '源存档不存在' }, { status: 404 });
    return NextResponse.json({ id: record.id, title: record.title, description: record.description, updatedAt: record.updatedAt }, { status: 201 });
  }

  if (!body.state || typeof body.state !== 'object' || !Array.isArray(body.state.cards)) {
    return NextResponse.json({ error: '缺少有效的模拟器 state' }, { status: 400 });
  }
  const record = store.saveSimulatorTemplate({ title: title || '未命名模板', description, folder, state: body.state });
  return NextResponse.json({ id: record.id, title: record.title, description: record.description, updatedAt: record.updatedAt }, { status: 201 });
}
