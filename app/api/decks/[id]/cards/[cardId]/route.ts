import { NextResponse } from 'next/server';
import { z } from 'zod';
import { store } from '../../../../../../lib/store.mjs';
import { CardSchema } from '../../../../../../src/core/validate';

/** 按 id 局部更新卡牌：名称、媒体、样式都走这里；名称 trim 后不能为空 */
const CardPatchSchema = CardSchema.pick({ portrait: true, video: true, styleId: true }).partial().extend({
  name: z.string().trim().min(1).max(48).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; cardId: string }> }) {
  const { id, cardId } = await params;
  const parsed = CardPatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: '卡牌字段无效' }, { status: 400 });
  const deck = store.getDeck(id);
  if (!deck?.cards?.some((card: { id: string }) => card.id === cardId)) {
    return NextResponse.json({ error: '卡牌不存在' }, { status: 404 });
  }
  const patch = parsed.data;
  const cards = deck.cards.map((card: { id: string }) => card.id === cardId ? { ...card, ...patch } : card);
  return NextResponse.json(store.saveDeck({ ...deck, cards }));
}
