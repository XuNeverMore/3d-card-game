import { NextResponse } from 'next/server';
import { store } from '../../../../lib/store.mjs';
import { isBackPresetId, isHexColor, type BackStyle } from '../../../../src/core/schema';

const MEDIA_URL = /^\/api\/card-media\/[a-f0-9]{64}\.(png|jpg|webp|gif)$/;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const back = store.getBackStyle((await params).id);
  return back ? NextResponse.json(back) : NextResponse.json({ error: '卡背不存在' }, { status: 404 });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const current = store.getBackStyle(id) as BackStyle | null;
  if (!current) return NextResponse.json({ error: '卡背不存在' }, { status: 404 });
  const patch = await req.json().catch(() => null);
  if (!patch || typeof patch !== 'object') return NextResponse.json({ error: '请求无效' }, { status: 400 });

  const next = { ...current };
  if (typeof patch.name === 'string' && patch.name.trim()) next.name = patch.name.trim().slice(0, 16);
  if ('faction' in patch) {
    next.faction = typeof patch.faction === 'string' ? patch.faction.trim().slice(0, 16) || undefined : undefined;
  }
  if ('mode' in patch) {
    next.mode = patch.mode === 'image' || patch.mode === 'preset' ? patch.mode : 'preset';
  }
  if ('preset' in patch) next.preset = isBackPresetId(patch.preset) ? patch.preset : undefined;
  if ('image' in patch) {
    next.image = typeof patch.image === 'string' && MEDIA_URL.test(patch.image) ? patch.image : undefined;
  }
  if ('disk' in patch) next.disk = isHexColor(patch.disk) ? patch.disk : undefined;
  if ('showFaction' in patch) next.showFaction = patch.showFaction === false ? false : true;

  return NextResponse.json(store.saveBackStyle(next));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ok = store.deleteBackStyle((await params).id);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: '卡背不存在' }, { status: 404 });
}
