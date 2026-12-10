import { NextResponse } from 'next/server';
import { store } from '../../../../../lib/store.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

/** 从回收站还原模板 */
export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const record = store.restoreSimulatorTemplate(id);
  if (!record) return NextResponse.json({ error: '模板不存在' }, { status: 404 });
  return NextResponse.json({ ok: true, trashed: false });
}
