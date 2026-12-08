import { NextResponse } from 'next/server';
import { store } from '../../../../../lib/store.mjs';

/** 把某套样式同步到牌库的每一张卡（卡片只保存 styleId 引用） */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const result = store.applyStyleToAll((await params).id);
  if (result.error) return NextResponse.json(result, { status: 404 });
  return NextResponse.json(result);
}
