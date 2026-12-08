import { NextResponse } from 'next/server';
import { store } from '../../../lib/store.mjs';
import {
  DEFAULT_NAME_SEAL_INSET, MAX_NAME_SEAL_INSET,
  DEFAULT_NAME_SEAL_PAD_X, DEFAULT_NAME_SEAL_PAD_Y, MIN_NAME_SEAL_PAD, MAX_NAME_SEAL_PAD,
} from '../../../src/core/schema';

export const dynamic = 'force-dynamic';

const MEDIA_URL = /^\/api\/card-media\/[a-f0-9]{64}\.(png|jpg|webp|gif)$/;

export async function GET() {
  return NextResponse.json(store.listStyles());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.name || typeof body.name !== 'string' || body.name.length > 40) {
    return NextResponse.json({ error: '样式名称无效' }, { status: 400 });
  }
  for (const key of ['frontFrame', 'back'] as const) {
    const url = body[key];
    if (url !== undefined && url !== null && url !== '' && !MEDIA_URL.test(url)) {
      return NextResponse.json({ error: `${key} 图片地址无效` }, { status: 400 });
    }
  }
  const dec = body.decoration;
  if (dec !== undefined && dec !== null) {
    if (!MEDIA_URL.test(dec.asset ?? '')) {
      return NextResponse.json({ error: '装饰物图片地址无效' }, { status: 400 });
    }
  }
  const seal = body.nameSeal;
  const clampInset = (v: unknown, fallback: number) =>
    Number.isFinite(v) ? Math.min(MAX_NAME_SEAL_INSET, Math.max(0, Number(v))) : fallback;
  const clampPad = (v: unknown, fallback: number) =>
    Number.isFinite(v) ? Math.min(MAX_NAME_SEAL_PAD, Math.max(MIN_NAME_SEAL_PAD, Number(v))) : fallback;
  const nameSeal = seal !== undefined && seal !== null ? {
    insetX: clampInset(seal.insetX, DEFAULT_NAME_SEAL_INSET),
    insetY: clampInset(seal.insetY, DEFAULT_NAME_SEAL_INSET),
    padX: clampPad(seal.padX, DEFAULT_NAME_SEAL_PAD_X),
    padY: clampPad(seal.padY, DEFAULT_NAME_SEAL_PAD_Y),
  } : undefined;
  const record = store.saveStyle({
    id: body.id,
    name: body.name.trim(),
    description: typeof body.description === 'string' ? body.description.slice(0, 200) : undefined,
    frontFrame: body.frontFrame || undefined,
    back: body.back || undefined,
    decoration: dec ? {
      asset: dec.asset,
      scale: Number.isFinite(dec.scale) ? Math.min(0.8, Math.max(0.15, dec.scale)) : 0.42,
      visible: dec.visible !== false,
      offsetX: Number.isFinite(dec.offsetX) ? Math.min(1, Math.max(0, dec.offsetX)) : 0,
      offsetY: Number.isFinite(dec.offsetY) ? Math.min(1, Math.max(0, dec.offsetY)) : 0,
    } : undefined,
    nameSeal,
  });
  return NextResponse.json(record);
}
