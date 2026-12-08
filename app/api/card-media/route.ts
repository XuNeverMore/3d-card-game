import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { NextResponse } from 'next/server';
import { maxMediaBytes, mediaDirectory, mediaTypes, resolveCardMedia } from '../../../lib/card-media.mjs';

export async function POST(req: Request) {
  const type = req.headers.get('content-type');
  const extension = Object.entries(mediaTypes).find(([, mime]) => mime === type)?.[0];
  if (!extension || !req.body) {
    return NextResponse.json({ error: '仅支持 PNG、JPEG、WebP、GIF、MP4、WebM' }, { status: 415 });
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxMediaBytes) {
      await reader.cancel();
      return NextResponse.json({ error: '文件大小不能超过 50 MB' }, { status: 413 });
    }
    chunks.push(value);
  }
  if (!size) return NextResponse.json({ error: '文件为空' }, { status: 400 });

  const buffer = Buffer.concat(chunks, size);
  const name = `${createHash('sha256').update(buffer).digest('hex')}.${extension}`;
  const target = resolveCardMedia(name)!;
  const temporary = `${target.path}.${randomUUID()}.tmp`;
  await mkdir(mediaDirectory, { recursive: true });
  try {
    await writeFile(temporary, buffer);
    await rename(temporary, target.path);
  } finally {
    await rm(temporary, { force: true });
  }
  return NextResponse.json({ url: `/api/card-media/${name}` });
}
