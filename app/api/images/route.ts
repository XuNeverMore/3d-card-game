import { matchRatio, ratioHint, type ImageRatio } from '@/lib/images/ratios'
import { sniffImage } from '@/lib/server/image-meta'
import { addImage, listImages, MAX_IMAGE_BYTES, type ImageRecord } from '@/lib/server/images-store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'cache-control': 'no-store' } as const

type ImageDto = ImageRecord & { url: string }

function withUrl(item: ImageRecord): ImageDto {
  return { ...item, url: `/api/images/${item.id}` }
}

export async function GET() {
  return Response.json(
    { ok: true, images: listImages().map(withUrl), maxBytes: MAX_IMAGE_BYTES },
    { headers: NO_STORE },
  )
}

/** POST multipart/form-data：file 必填，name 可选 */
export async function POST(req: Request) {
  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return Response.json({ ok: false, error: '上传内容不是合法的 multipart/form-data' }, { status: 400, headers: NO_STORE })
  }

  const file = form.get('file')
  if (!file || typeof file === 'string') {
    return Response.json({ ok: false, error: '请选择图片文件（字段名 file）' }, { status: 400, headers: NO_STORE })
  }
  if (file.size === 0) {
    return Response.json({ ok: false, error: '图片文件为空' }, { status: 400, headers: NO_STORE })
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return Response.json({ ok: false, error: `图片超过 ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)}MB 上限` }, { status: 413, headers: NO_STORE })
  }

  const nameInput = form.get('name')
  const name = (typeof nameInput === 'string' && nameInput.trim() ? nameInput : file.name || '').trim()
  const buf = Buffer.from(await file.arrayBuffer())
  const info = sniffImage(buf)
  if (!info) {
    return Response.json(
      { ok: false, error: '只支持 PNG / JPEG / WebP / GIF 图片（按文件头识别，不看扩展名）' },
      { status: 415, headers: NO_STORE },
    )
  }

  const ratio: ImageRatio | null = matchRatio(info.width, info.height)
  if (!ratio) {
    return Response.json(
      { ok: false, error: `图片为 ${info.width}×${info.height}，不属于支持的画幅。请提供 ${ratioHint()} 的图片` },
      { status: 400, headers: NO_STORE },
    )
  }

  try {
    const record = addImage({
      name,
      ratio,
      width: info.width,
      height: info.height,
      bytes: buf.length,
      mime: info.mime,
      ext: info.ext,
      data: buf,
    })
    return Response.json({ ok: true, image: withUrl(record) }, { headers: NO_STORE })
  } catch (err) {
    return Response.json(
      { ok: false, error: `保存失败：${err instanceof Error ? err.message : String(err)}` },
      { status: 500, headers: NO_STORE },
    )
  }
}
