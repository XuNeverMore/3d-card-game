import { NextResponse } from 'next/server';
import { store } from '../../../lib/store.mjs';
import { isBackPresetId, isHexColor, type BackStyle } from '../../../src/core/schema';

export const dynamic = 'force-dynamic';

const MEDIA_URL = /^\/api\/card-media\/[a-f0-9]{64}\.(png|jpg|webp|gif)$/;

/** 把请求体收敛成一份合法的卡背记录（非法字段一律按「未设置」处理） */
function normalize(body: any, base?: BackStyle | null): BackStyle {
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 16) : (base?.name ?? '');
  const faction = typeof body.faction === 'string' ? body.faction.trim().slice(0, 16) : '';
  const mode = body.mode === 'image' || body.mode === 'preset' ? body.mode : (base?.mode ?? 'preset');
  const preset = isBackPresetId(body.preset) ? body.preset : undefined;
  const image = typeof body.image === 'string' && MEDIA_URL.test(body.image) ? body.image : undefined;
  const disk = isHexColor(body.disk) ? body.disk : undefined;
  const showFaction = body.showFaction === false ? false : true;
  return {
    id: base?.id ?? body.id,
    name,
    faction: faction || undefined,
    mode,
    preset,
    image,
    disk,
    showFaction,
    createdAt: base?.createdAt,
  };
}

export async function GET() {
  return NextResponse.json(store.listBackStyles());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 16) {
    return NextResponse.json({ error: '卡背名称无效' }, { status: 400 });
  }
  const faction = typeof body?.faction === 'string' ? body.faction.trim().slice(0, 16) : '';
  // 一个势力只留一份卡背：同名/同势力已存在时直接更新它，避免出现两份「魏」互相抢匹配
  const exist = store.listBackStyles().find((b: BackStyle) =>
    faction ? b.faction === faction : (!b.faction && b.name === name));
  const record = store.saveBackStyle(normalize(body, (exist ?? null) as BackStyle | null));
  return NextResponse.json(record);
}
