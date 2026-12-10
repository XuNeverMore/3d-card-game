import { NextResponse } from 'next/server';
import { store } from '../../../../../lib/store.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

/** 彻底删除模板（不可恢复）；不影响由它复制出的存档 */
export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return NextResponse.json({ ok: store.purgeSimulatorTemplate(id) });
}
