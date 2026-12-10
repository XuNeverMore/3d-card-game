import { NextResponse } from 'next/server';
import { store } from '../../../../../lib/store.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

/**
 * 复制模板为一份新的普通存档：源模板原始数据永不改动。
 * 模拟器顶部「载入模板」与外部服务二次创作都走这个接口。
 */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const title = typeof body?.title === 'string' ? body.title.slice(0, 120) : '';
  const record = store.copySimulatorTemplate(id, { title });
  if (!record) return NextResponse.json({ error: '模板不存在或已在回收站' }, { status: 404 });
  return NextResponse.json({ id: record.id, title: record.title, updatedAt: record.updatedAt }, { status: 201 });
}
