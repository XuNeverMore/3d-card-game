import { NextResponse } from 'next/server';
import { trash } from '../../../../lib/trash.mjs';

/**
 * 特效的软删除（假删）：记录写进 data/trash/effects.json。
 * GET    列出已删除的特效
 * POST   删除一个（body: { id, label, group }）
 * DELETE ?id=xxx 从回收站取回
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ items: trash.listEffects() });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.id !== 'string' || !body.id.trim()) {
    return NextResponse.json({ error: '缺少特效 ID' }, { status: 400 });
  }
  try {
    return NextResponse.json({ items: trash.trashEffect(body) });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: '缺少特效 ID' }, { status: 400 });
  return NextResponse.json(trash.restoreEffect(id));
}
