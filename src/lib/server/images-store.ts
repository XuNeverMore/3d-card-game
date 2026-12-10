import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { isImageRatio, MAX_IMAGE_BYTES, type ImageRatio } from '@/lib/images/ratios'
import { getConfig } from './config'

export interface ImageRecord {
  id: string
  name: string
  ratio: ImageRatio
  width: number
  height: number
  bytes: number
  mime: string
  ext: string
  createdAt: number
}

interface ImageIndex {
  version: 1
  items: ImageRecord[]
}

export { MAX_IMAGE_BYTES }

const ID_RE = /^img-[a-z0-9]+-[a-f0-9]{6}$/

export function imagesRoot(): string {
  return path.join(getConfig().projectRoot, '.fxlab', 'images')
}

function indexPath(): string {
  return path.join(imagesRoot(), 'index.json')
}

/** id 来自 URL 与索引，必须挡住 `../` 之类的路径穿越 */
export function isSafeImageId(id: string): boolean {
  return ID_RE.test(id)
}

function cleanName(name: string): string {
  const cleaned = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80)
  return cleaned || '未命名图片'
}

function readIndex(): ImageRecord[] {
  const file = indexPath()
  if (!fs.existsSync(file)) return []
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ImageIndex>
    if (!raw || !Array.isArray(raw.items)) return []
    return raw.items.filter((item): item is ImageRecord => {
      return !!item && typeof item === 'object' && typeof item.id === 'string' && isSafeImageId(item.id)
        && typeof item.name === 'string' && isImageRatio(item.ratio)
        && Number.isFinite(item.width) && Number.isFinite(item.height)
        && typeof item.bytes === 'number' && typeof item.mime === 'string' && typeof item.ext === 'string'
    })
  } catch {
    // 索引损坏时当作空库，不让整个页面挂掉
    return []
  }
}

/** 临时文件 + rename，避免写到一半被读到残缺 JSON */
function writeIndex(items: ImageRecord[]): void {
  const root = imagesRoot()
  fs.mkdirSync(root, { recursive: true })
  const tmp = path.join(root, `.index-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`)
  const payload: ImageIndex = { version: 1, items }
  try {
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    fs.renameSync(tmp, indexPath())
  } catch (err) {
    try { fs.unlinkSync(tmp) } catch { /* 忽略清理失败 */ }
    throw err
  }
}

export function listImages(): ImageRecord[] {
  return readIndex().sort((a, b) => b.createdAt - a.createdAt)
}

export function getImage(id: string): ImageRecord | null {
  if (!isSafeImageId(id)) return null
  return readIndex().find((item) => item.id === id) ?? null
}

export function imageFilePath(record: ImageRecord): string {
  if (!isSafeImageId(record.id)) throw new Error('非法图片 id')
  return path.join(imagesRoot(), `${record.id}.${record.ext}`)
}

export interface NewImage {
  name: string
  ratio: ImageRatio
  width: number
  height: number
  bytes: number
  mime: string
  ext: string
  data: Buffer
}

/** 全同步：Node 单线程内读-写索引不会被其他请求插队 */
export function addImage(input: NewImage): ImageRecord {
  const record: ImageRecord = {
    id: `img-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
    name: cleanName(input.name),
    ratio: input.ratio,
    width: input.width,
    height: input.height,
    bytes: input.bytes,
    mime: input.mime,
    ext: input.ext,
    createdAt: Date.now(),
  }
  const root = imagesRoot()
  fs.mkdirSync(root, { recursive: true })
  const file = imageFilePath(record)
  fs.writeFileSync(file, input.data, { flag: 'wx' })
  try {
    writeIndex([record, ...readIndex()])
  } catch (err) {
    try { fs.unlinkSync(file) } catch { /* 忽略清理失败 */ }
    throw err
  }
  return record
}

export function removeImage(id: string): ImageRecord | null {
  if (!isSafeImageId(id)) return null
  const items = readIndex()
  const record = items.find((item) => item.id === id)
  if (!record) return null
  writeIndex(items.filter((item) => item.id !== id))
  try {
    fs.unlinkSync(imageFilePath(record))
  } catch (err) {
    // 索引已删，文件残留不影响使用；记录到控制台便于排查
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('删除图片文件失败', err)
  }
  return record
}
