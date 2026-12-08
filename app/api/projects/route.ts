import { NextResponse } from 'next/server';
import { store } from '../../../lib/store.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(store.listProjects());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.deck || !body?.script) return NextResponse.json({ error: '缺少 deck 或 script' }, { status: 400 });
  return NextResponse.json(store.saveProject(body));
}
