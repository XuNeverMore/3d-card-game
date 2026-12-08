import { NextResponse } from 'next/server';
import { store } from '../../../lib/store.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(store.listDecks());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.title) return NextResponse.json({ error: '缺少 title' }, { status: 400 });
  return NextResponse.json(store.saveDeck(body));
}
