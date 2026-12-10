import fs from 'node:fs'

import { getImage, imageFilePath, isSafeImageId, removeImage } from '@/lib/server/images-store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'cache-control': 'no-store' } as const

interface Ctx {
  params: Promise<{ id: string }>
}

/** 图片本体：id 稳定，浏览器与剪辑工具可长期缓存 */
export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params
  const record = isSafeImageId(id) ? getImage(id) : null
  if (!record) return new Response('图片不存在', { status: 404, headers: NO_STORE })

  let buf: Buffer
  try {
    buf = fs.readFileSync(imageFilePath(record))
  } catch {
    return new Response('图片文件缺失', { status: 404, headers: NO_STORE })
  }

  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      'content-type': record.mime,
      'content-length': String(buf.length),
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  })
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params
  const removed = isSafeImageId(id) ? removeImage(id) : null
  if (!removed) return Response.json({ ok: false, error: '图片不存在' }, { status: 404, headers: NO_STORE })
  return Response.json({ ok: true, removed: removed.id }, { headers: NO_STORE })
}
