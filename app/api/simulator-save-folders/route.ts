import { NextResponse } from 'next/server';
import { store } from '../../../lib/store.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json(store.listSimulatorSaveFolders());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
  if (!name) return NextResponse.json({ error: '文件夹名称不能为空' }, { status: 400 });
  return NextResponse.json(store.createSimulatorSaveFolder(name));
}
