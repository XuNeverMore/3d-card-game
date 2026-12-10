import { NextResponse } from 'next/server';
import { store } from '../../../../lib/store.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const save = store.getSimulatorSave(id);
  if (!save) return NextResponse.json({ error: '存档不存在' }, { status: 404 });
  return NextResponse.json(save);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return NextResponse.json({ ok: store.deleteSimulatorSave(id) });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '缺少要修改的字段' }, { status: 400 });
  }
  const patch: { title?: string; description?: string; folder?: string } = {};
  if (typeof body.title === 'string') {
    if (!body.title.trim() || body.title.length > 120) return NextResponse.json({ error: '标题无效' }, { status: 400 });
    patch.title = body.title;
  }
  if (typeof body.description === 'string') {
    if (body.description.length > 2000) return NextResponse.json({ error: '说明过长' }, { status: 400 });
    patch.description = body.description;
  }
  if (typeof body.folder === 'string') {
    if (body.folder.length > 80) return NextResponse.json({ error: '文件夹名称无效' }, { status: 400 });
    patch.folder = body.folder;
  }
  if (!Object.keys(patch).length) return NextResponse.json({ error: '缺少要修改的字段' }, { status: 400 });
  const save = store.updateSimulatorSave(id, patch);
  if (!save) return NextResponse.json({ error: '存档不存在' }, { status: 404 });
  return NextResponse.json({
    id: save.id, title: save.title, description: save.description ?? '',
    folder: save.folder, updatedAt: save.updatedAt,
  });
}
