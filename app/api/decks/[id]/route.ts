import { NextResponse } from 'next/server';
import { store } from '../../../../lib/store.mjs';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const deck = store.getDeck(id);
  if (!deck) return NextResponse.json({ error: '牌组不存在' }, { status: 404 });
  return NextResponse.json(deck);
}

export async function PUT(req: Request, { params }: Ctx) {
  const { id } = await params;
  const existing = store.getDeck(id);
  if (!existing) return NextResponse.json({ error: '牌组不存在' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  return NextResponse.json(store.saveDeck({ ...existing, ...body, id }));
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  return NextResponse.json({ ok: store.deleteDeck(id) });
}
