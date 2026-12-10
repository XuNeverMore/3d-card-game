/**
 * 从图片二进制头部读宽高与格式。不引入 sharp（本项目跳过其原生构建），
 * 只覆盖常见的 PNG / JPEG / GIF / WebP；SVG 因同源注入风险不接受。
 */
export interface ImageInfo {
  width: number
  height: number
  mime: string
  ext: string
}

const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
])

function valid(width: number, height: number, mime: string, ext: string): ImageInfo | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return null
  if (width > 20000 || height > 20000) return null
  return { width, height, mime, ext }
}

function readPng(buf: Buffer): ImageInfo | null {
  if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') return null
  return valid(buf.readUInt32BE(16), buf.readUInt32BE(20), 'image/png', 'png')
}

function readJpeg(buf: Buffer): ImageInfo | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null
  let i = 2
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i += 1
      continue
    }
    while (buf[i] === 0xff) i += 1
    const marker = buf[i]
    i += 1
    // SOI / EOI / 独立标记没有长度字段
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) continue
    if (i + 2 > buf.length) return null
    const segLen = buf.readUInt16BE(i)
    if (segLen < 2 || i + segLen > buf.length) return null
    if (SOF_MARKERS.has(marker) && segLen >= 7) {
      return valid(buf.readUInt16BE(i + 5), buf.readUInt16BE(i + 3), 'image/jpeg', 'jpg')
    }
    i += segLen
  }
  return null
}

function readGif(buf: Buffer): ImageInfo | null {
  if (buf.length < 10) return null
  const sig = buf.toString('ascii', 0, 6)
  if (sig !== 'GIF87a' && sig !== 'GIF89a') return null
  return valid(buf.readUInt16LE(6), buf.readUInt16LE(8), 'image/gif', 'gif')
}

function readWebp(buf: Buffer): ImageInfo | null {
  if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null
  let i = 12
  while (i + 8 <= buf.length) {
    const type = buf.toString('ascii', i, i + 4)
    const size = buf.readUInt32LE(i + 4)
    const data = i + 8
    if (size > buf.length - data) return null
    if (type === 'VP8X') {
      return valid(1 + buf.readUIntLE(data + 4, 3), 1 + buf.readUIntLE(data + 7, 3), 'image/webp', 'webp')
    }
    if (type === 'VP8 ' && size >= 10) {
      if (buf[data + 3] !== 0x9d || buf[data + 4] !== 0x01 || buf[data + 5] !== 0x2a) return null
      return valid(buf.readUInt16LE(data + 6) & 0x3fff, buf.readUInt16LE(data + 8) & 0x3fff, 'image/webp', 'webp')
    }
    if (type === 'VP8L' && size >= 5) {
      const b0 = buf[data + 1]
      const b1 = buf[data + 2]
      const b2 = buf[data + 3]
      const b3 = buf[data + 4]
      const width = 1 + (((b1 & 0x3f) << 8) | b0)
      const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))
      return valid(width, height, 'image/webp', 'webp')
    }
    i = data + size + (size % 2)
  }
  return null
}

export function sniffImage(buf: Buffer): ImageInfo | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return readPng(buf)
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8) return readJpeg(buf)
  if (buf.length >= 6 && buf.toString('ascii', 0, 3) === 'GIF') return readGif(buf)
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF') return readWebp(buf)
  return null
}
