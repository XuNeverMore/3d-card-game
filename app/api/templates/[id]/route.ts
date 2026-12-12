import { NextResponse } from 'next/server';
import { store } from '../../../../lib/store.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

/** 读取模板详情（含完整 state），外部服务可用它获取模板原始数据 */
export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const tpl = store.getSimulatorSave(id);
  if (!tpl || tpl.kind !== 'template') return NextResponse.json({ error: '模板不存在' }, { status: 404 });
  return NextResponse.json(tpl);
}

/** 修改模板的名称 / 简介 / 文件夹 / state（显式编辑模板本体，仅模板接口可写） */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const tpl = store.getSimulatorSave(id);
  if (!tpl || tpl.kind !== 'template') return NextResponse.json({ error: '模板不存在' }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: '请求体无效' }, { status: 400 });
  const patch: { title?: string; description?: string; folder?: string; state?: unknown } = {};
  if (typeof body.title === 'string') patch.title = body.title.slice(0, 120);
  if (typeof body.description === 'string') patch.description = body.description.slice(0, 500);
  if (typeof body.folder === 'string') patch.folder = body.folder.slice(0, 80);
  if (body.state && typeof body.state === 'object') patch.state = body.state;
  if (!Object.keys(patch).length) return NextResponse.json({ error: '没有可更新字段' }, { status: 400 });
  const record = store.saveSimulatorTemplate({ id, ...patch });
  return NextResponse.json({ id: record.id, title: record.title, description: record.description, folder: record.folder, updatedAt: record.updatedAt });
}

/** 假删除：标记 trashed 移入回收站，原始数据保留，可从回收站还原 */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const record = store.trashSimulatorTemplate(id);
  if (!record) return NextResponse.json({ error: '模板不存在' }, { status: 404 });
  return NextResponse.json({ ok: true, trashed: true });
}
