/**
 * 牌库卡牌改名：详情浮层按卡牌 ID 保存，同名卡（不同时期）互不影响。
 * 接口测试走临时 store，不碰用户 data/store.json。
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let tmpDir = '';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let store: any;
let patchCard: typeof import('../app/api/decks/[id]/cards/[cardId]/route').PATCH;

const req = (body: unknown, deckId = 'deck-wz', cardId = 'wang_late') =>
  new Request(`http://test.local/api/decks/${deckId}/cards/${cardId}`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
const ctx = (id: string, cardId: string) => ({ params: Promise.resolve({ id, cardId }) });

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stagecraft-card-rename-'));
  process.env.STAGECRAFT_STORE_FILE = path.join(tmpDir, 'store.json');
  vi.resetModules();
  store = (await import('../lib/store.mjs')).store;
  patchCard = (await import('../app/api/decks/[id]/cards/[cardId]/route')).PATCH;
  store.saveDeck({
    id: 'deck-wz', title: '王忠嗣', cards: [
      { id: 'wang_young', kind: 'person', name: '王忠嗣', subtitle: '宫中成长' },
      { id: 'wang_late', kind: 'person', name: '王忠嗣', subtitle: '贬任汉阳' },
    ],
  });
});

afterAll(() => {
  delete process.env.STAGECRAFT_STORE_FILE;
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('牌库卡牌按 ID 改名', () => {
  it('按 ID 改一张同名卡，另一张保持原样', async () => {
    const res = await patchCard(req({ name: '王忠嗣 · 贬任汉阳' }), ctx('deck-wz', 'wang_late'));
    expect(res.status).toBe(200);
    const cards = (await res.json()).cards as { id: string; name: string }[];
    expect(cards.find((c) => c.id === 'wang_late')?.name).toBe('王忠嗣 · 贬任汉阳');
    expect(cards.find((c) => c.id === 'wang_young')?.name).toBe('王忠嗣');
  });

  it('名称 trim，空白名与超长名拒绝', async () => {
    const ok = await patchCard(req({ name: '  王忠嗣 · 边将  ' }), ctx('deck-wz', 'wang_young'));
    expect(ok.status).toBe(200);
    const cards = (await ok.json()).cards as { id: string; name: string }[];
    expect(cards.find((c) => c.id === 'wang_young')?.name).toBe('王忠嗣 · 边将');
    expect((await patchCard(req({ name: '   ' }), ctx('deck-wz', 'wang_young'))).status).toBe(400);
    expect((await patchCard(req({ name: 'x'.repeat(49) }), ctx('deck-wz', 'wang_young'))).status).toBe(400);
  });

  it('原有媒体补丁仍可用；未知卡牌返回 404', async () => {
    const res = await patchCard(req({ portrait: '/api/card-media/abc.png' }), ctx('deck-wz', 'wang_young'));
    expect(res.status).toBe(200);
    const cards = (await res.json()).cards as { id: string; name: string; portrait?: string }[];
    const card = cards.find((c) => c.id === 'wang_young');
    expect(card?.portrait).toBe('/api/card-media/abc.png');
    expect(card?.name).toBe('王忠嗣 · 边将');
    expect((await patchCard(req({ name: 'x' }), ctx('deck-wz', 'missing'))).status).toBe(404);
  });
});
