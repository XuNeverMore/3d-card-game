import fs from 'node:fs';
import path from 'node:path';

import { FONT_CATALOG, resolveFontWeight } from '@/lib/fonts/catalog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 按需提供文字模板所需字体（woff2 简中子集）。
 * 渲染器在浏览器端用 FontFace API 加载此 URL，避免把 12 款字体打进每个页面首屏。
 * 字体文件来自本地 @fontsource 依赖，不额外复制资源。
 */
export async function GET(req: Request, ctx: { params: Promise<{ fontId: string }> }) {
  const { fontId } = await ctx.params;
  const font = FONT_CATALOG.find((f) => f.id === fontId);
  if (!font) return new Response('unknown font', { status: 404 });

  const url = new URL(req.url);
  const weightRaw = Number(url.searchParams.get('weight') ?? '400');
  const requested = Number.isFinite(weightRaw) ? Math.max(100, Math.min(900, Math.round(weightRaw / 100) * 100)) : 400;
  const weight = resolveFontWeight(font.id, requested);
  const style = url.searchParams.get('style') === 'italic' ? 'italic' : 'normal';

  // 文件名规律：{id}-chinese-simplified-{weight}-{style}.woff2
  // 首选解析后的真字重；找不到字面时回退 400，兼容个别包缺字重的情况
  const names = [`${font.id}-chinese-simplified-${weight}-${style}.woff2`];
  if (weight !== 400) names.push(`${font.id}-chinese-simplified-400-${style}.woff2`);
  const candidates: string[] = [];
  // 分段拼接，避免 Turbopack 把动态路径展开成上万条文件模式
  const modulesDir = ['node', 'modules'].join('');
  const fontsourceDir = ['@font', 'source'].join('');
  for (const name of names) {
    candidates.push(path.join(process.cwd(), modulesDir, fontsourceDir, font.id, 'files', name));
  }
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const buf = fs.readFileSync(file);
    return new Response(new Uint8Array(buf), {
      headers: {
        'content-type': 'font/woff2',
        // 字体文件不可变，长缓存；fontId + weight + style 已进 URL
        'cache-control': 'public, max-age=31536000, immutable',
        'access-control-allow-origin': '*',
      },
    });
  }
  return new Response(`font file not found: ${names[0]}`, { status: 404 });
}
