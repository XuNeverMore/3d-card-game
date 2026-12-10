import { NextResponse } from 'next/server';
import { store } from '../../../lib/store.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json(store.listSimulatorSaves());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.state || typeof body.state !== 'object') {
    return NextResponse.json({ error: '缺少模拟器 state' }, { status: 400 });
  }
  const id = typeof body.id === 'string' && /^[\w-]{1,100}$/.test(body.id)
    ? body.id
    : `sim-${Date.now().toString(36)}`;
  const record = store.saveSimulatorSave({
    id,
    title: typeof body.title === 'string' ? body.title.slice(0, 120) : '舞台模拟器存档',
    automatic: Boolean(body.automatic),
    folder: typeof body.folder === 'string' ? body.folder.slice(0, 80) : undefined,
    description: typeof body.description === 'string' ? body.description.slice(0, 2000) : undefined,
    state: body.state,
  });
  return NextResponse.json({
    id: record.id, title: record.title, description: record.description ?? '', updatedAt: record.updatedAt,
  });
}
