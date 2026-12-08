import { NextResponse } from 'next/server';
import { store } from '../../../../../../lib/store.mjs';
import { CardSchema } from '../../../../../../src/core/validate';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; cardId: string }> }) {
  const { id, cardId } = await params;
  const parsed = CardSchema.pick({ portrait: true, video: true, styleId: true }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '卡牌媒体无效' }, { status: 400 });
  const deck = store.getDeck(id);
  if (!deck?.cards?.some((card: { id: string }) => card.id === cardId)) {
    return NextResponse.json({ error: '卡牌不存在' }, { status: 404 });
  }
  const patch = parsed.data;
  const cards = deck.cards.map((card: { id: string }) => card.id === cardId ? { ...card, ...patch } : card);
  return NextResponse.json(store.saveDeck({ ...deck, cards }));
}
