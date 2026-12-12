import { store } from '../../../../../lib/store.mjs';
import { renderCardPng, renderBackPng } from '../../../../../lib/card-render.mjs';
import { createZip, safeFileName } from '../../../../../lib/zip.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** 导出宽度的合法区间：512 够看，2048 与单卡预览的上限对齐 */
const WIDTH_MIN = 512;
const WIDTH_MAX = 2048;
/** 渲染是 CPU 密集的 canvas 绘制，一次跑满所有卡既慢又吃内存，限个并发 */
const CONCURRENCY = 3;

/** 限并发 map：保持结果顺序，避免一次开十几个 canvas */
async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>) {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * 下载整副牌组：把每张卡的正面 + 去重后的卡背渲染成 PNG，后端打成一个 zip 返回。
 *
 * · 卡背按「势力」渲染，同势力的卡共用一张，zip 里只出现一次；无势力卡落通用卡背。
 * · 渲染复用 lib/card-render.mjs，与单卡导出 / 服务端出图完全同源（含样式、装饰、印章）。
 * · 页面直接把这个响应当附件下载，前端不做任何拼装。
 */
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const deck = store.getDeck(id);
  if (!deck) return Response.json({ error: '牌组不存在' }, { status: 404 });

  const cards: Array<{ id: string; name?: string; faction?: string }> = deck.cards ?? [];
  if (!cards.length) return Response.json({ error: '该牌组还没有卡牌' }, { status: 400 });

  const requested = Number(new URL(req.url).searchParams.get('width'));
  const width = Number.isFinite(requested) && requested > 0
    ? Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Math.round(requested)))
    : 1024;

  try {
    const backStyles = store.listBackStyles();
    const pad = Math.max(2, String(cards.length).length);

    // 正面：按牌组里的顺序编号，重名卡也不会互相覆盖
    const fronts = await mapLimit(cards, CONCURRENCY, (card, index) => renderCardPng(card, { width }).then((png) => ({
      name: `正面/${String(index + 1).padStart(pad, '0')}-${safeFileName(card.name || card.id, card.id || 'card')}.png`,
      data: png as Buffer,
    })));

    // 背面：按势力去重。刻的势力字跟着 card.faction 走，所以「魏」和「曹魏」算两张不同的卡背
    const factions = [...new Set(cards.map((card) => (card.faction ?? '').trim()))];
    const backs = await mapLimit(factions, 2, async (faction) => ({
      name: `背面/${faction ? safeFileName(faction, '势力卡背') : '通用卡背'}.png`,
      data: await renderBackPng({ width, backStyles, faction: faction || null }) as Buffer,
    }));

    const zip = createZip([...fronts, ...backs]);
    const fileName = `${safeFileName(deck.title || id, 'deck')}-卡牌.zip`;
    return new Response(new Uint8Array(zip), {
      headers: {
        'Content-Type': 'application/zip',
        // 中文文件名走 RFC 5987；ASCII 的 filename 只是老浏览器的兜底
        'Content-Disposition': `attachment; filename="deck-cards.zip"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        'Content-Length': String(zip.length),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('[deck export] failed', error);
    return Response.json({ error: `打包失败：${(error as Error).message}` }, { status: 500 });
  }
}
