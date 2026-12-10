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
