import { NextResponse } from 'next/server';
import { store } from '../../../../lib/store.mjs';
import { PALETTES, type InkArtConfig } from '../../../../src/core/schema';
import { INK_SERIES } from '../../../../src/cards/inkArt';

export const dynamic = 'force-dynamic';

const HEX = /^#[0-9a-fA-F]{6}$/;

/** 校验水墨配置，非法直接拒绝，避免把坏数据写进牌库 */
function parseConfig(raw: unknown): InkArtConfig | null {
  if (raw === null) return null; // 清除
  if (!raw || typeof raw !== 'object') throw new Error('配置无效');
  const c = raw as Record<string, unknown>;
  const series = INK_SERIES.find((s) => s.id === c.series) ?? INK_SERIES[0];
  if (!PALETTES.includes(c.palette as never)) throw new Error('配色无效');
  const variant = series.variants.some((v) => v.id === c.variant) ? String(c.variant) : series.variants[0].id;
  const config: InkArtConfig = {
    series: series.id,
    variant,
    palette: c.palette as InkArtConfig['palette'],
    animated: c.animated === true,
  };
  if (typeof c.customColor === 'string' && HEX.test(c.customColor)) config.customColor = c.customColor;
  return config;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || !['front', 'back', 'backdrop'].includes(body.target)) {
    return NextResponse.json({ error: '目标无效' }, { status: 400 });
  }
  try {
    const config = parseConfig(body.config);
    const result = store.applyInk(body.target, config);
    if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
