import { NextResponse } from 'next/server';
import { store } from '../../../../lib/store.mjs';
import {
  DEFAULT_NAME_SEAL_INSET, MAX_NAME_SEAL_INSET,
  DEFAULT_NAME_SEAL_PAD_X, DEFAULT_NAME_SEAL_PAD_Y, MIN_NAME_SEAL_PAD, MAX_NAME_SEAL_PAD,
  normalizeNameSealText,
  isBackPresetId,
  isHexColor,
} from '../../../../src/core/schema';

/** 盘色覆盖表：键限制为短势力名，值必须是 #rgb / #rrggbb；整张表最多 40 项 */
function cleanDiskColors(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k !== 'string' || !k.trim() || k.length > 8) continue;
    if (!isHexColor(v)) continue;
    out[k.trim()] = v;
    if (Object.keys(out).length >= 40) break;
  }
  return Object.keys(out).length ? out : undefined;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const style = store.getStyle((await params).id);
  return style ? NextResponse.json(style) : NextResponse.json({ error: '样式不存在' }, { status: 404 });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const current = store.getStyle(id);
  if (!current) return NextResponse.json({ error: '样式不存在' }, { status: 404 });
  const patch = await req.json().catch(() => null);
  if (!patch || typeof patch !== 'object') return NextResponse.json({ error: '请求无效' }, { status: 400 });

  const next = { ...current };
  if (typeof patch.name === 'string' && patch.name.trim()) next.name = patch.name.trim().slice(0, 40);
  if (typeof patch.description === 'string') next.description = patch.description.slice(0, 200);
  if ('frontFrame' in patch) next.frontFrame = patch.frontFrame || undefined;
  if ('back' in patch) next.back = patch.back || undefined;
  // 卡背预设与来源：null / 非法值都视为清空
  if ('backPreset' in patch) next.backPreset = isBackPresetId(patch.backPreset) ? patch.backPreset : undefined;
  if ('backMode' in patch) next.backMode = patch.backMode === 'image' || patch.backMode === 'preset' ? patch.backMode : undefined;
  // 只有 true / false 是有效值；传 null 或其它视为恢复默认（开）
  if ('backFaction' in patch) next.backFaction = patch.backFaction === false ? false : undefined;
  // 盘色覆盖表：整表替换；传 null / 空表视为全部恢复默认
  if ('factionDisk' in patch) next.factionDisk = cleanDiskColors(patch.factionDisk);
  if (patch.decoration && typeof patch.decoration === 'object') {
    const dec = patch.decoration;
    next.decoration = {
      asset: typeof dec.asset === 'string' ? dec.asset : current.decoration?.asset ?? '',
      scale: Number.isFinite(dec.scale) ? Math.min(0.8, Math.max(0.15, dec.scale)) : current.decoration?.scale ?? 0.42,
      visible: typeof dec.visible === 'boolean' ? dec.visible : current.decoration?.visible ?? true,
      offsetX: Number.isFinite(dec.offsetX) ? Math.min(1, Math.max(0, dec.offsetX))
        : current.decoration?.offsetX ?? 0,
      offsetY: Number.isFinite(dec.offsetY) ? Math.min(1, Math.max(0, dec.offsetY))
        : current.decoration?.offsetY ?? 0,
    };
  } else if ('decoration' in patch && patch.decoration === null) {
    next.decoration = undefined;
  }
  const clampInset = (v: unknown, fallback: number) =>
    Number.isFinite(v) ? Math.min(MAX_NAME_SEAL_INSET, Math.max(0, Number(v))) : fallback;
  const clampPad = (v: unknown, fallback: number) =>
    Number.isFinite(v) ? Math.min(MAX_NAME_SEAL_PAD, Math.max(MIN_NAME_SEAL_PAD, Number(v))) : fallback;
  if (patch.nameSeal && typeof patch.nameSeal === 'object') {
    next.nameSeal = {
      insetX: clampInset(patch.nameSeal.insetX, current.nameSeal?.insetX ?? DEFAULT_NAME_SEAL_INSET),
      insetY: clampInset(patch.nameSeal.insetY, current.nameSeal?.insetY ?? DEFAULT_NAME_SEAL_INSET),
      padX: clampPad(patch.nameSeal.padX, current.nameSeal?.padX ?? DEFAULT_NAME_SEAL_PAD_X),
      padY: clampPad(patch.nameSeal.padY, current.nameSeal?.padY ?? DEFAULT_NAME_SEAL_PAD_Y),
      text: normalizeNameSealText(patch.nameSeal.text ?? current.nameSeal?.text),
    };
  } else if ('nameSeal' in patch && patch.nameSeal === null) {
    next.nameSeal = undefined;
  }
  return NextResponse.json(store.saveStyle(next));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ok = store.deleteStyle((await params).id);
  return NextResponse.json({ ok });
}
