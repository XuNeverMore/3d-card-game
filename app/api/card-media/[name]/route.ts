import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { resolveCardMedia } from '../../../../lib/card-media.mjs';

export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const file = resolveCardMedia((await params).name);
  if (!file) return new Response(null, { status: 404 });
  const info = await stat(file.path).catch(() => null);
  if (!info?.isFile()) return new Response(null, { status: 404 });

  const headers = new Headers({
    'Content-Type': file.type,
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  const range = req.headers.get('range');
  let start = 0;
  let end = info.size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match?.[2]) {
      start = Math.max(0, info.size - Number(match[2]));
    } else {
      start = info.size;
    }
    if (start > end) {
      headers.set('Content-Range', `bytes */${info.size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', `bytes ${start}-${end}/${info.size}`);
  }
  headers.set('Content-Length', String(end - start + 1));
  const stream = Readable.toWeb(createReadStream(file.path, { start, end }));
  return new Response(stream as ReadableStream<Uint8Array>, { status: range ? 206 : 200, headers });
}
