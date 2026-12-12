import { describe, expect, it } from 'vitest';
import zlib from 'node:zlib';
import { createZip, crc32, safeFileName } from '../lib/zip.mjs';

/** 把 zip 拆回条目：只认本项目写出的单卷、无加密格式 */
function readZip(buffer: Buffer) {
  const entries: Array<{ name: string; method: number; flags: number; data: Buffer }> = [];
  let offset = 0;
  while (offset < buffer.length - 4 && buffer.readUInt32LE(offset) === 0x04034b50) {
    const flags = buffer.readUInt16LE(offset + 6);
    const method = buffer.readUInt16LE(offset + 8);
    const sum = buffer.readUInt32LE(offset + 14);
    const compressed = buffer.readUInt32LE(offset + 18);
    const rawSize = buffer.readUInt32LE(offset + 22);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const start = offset + 30 + nameLen + extraLen;
    const body = buffer.subarray(start, start + compressed);
    const data = method === 0 ? body : zlib.inflateRawSync(body);
    expect(data.length).toBe(rawSize);
    expect(crc32(data)).toBe(sum);
    entries.push({ name, flags, method, data });
    offset = start + compressed;
  }
  return entries;
}

describe('zip 打包', () => {
  it('round-trip：中文文件名按 UTF-8 写入，PNG 存储、文本 deflate', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const text = Buffer.from('{"deck":"王忠嗣"}'.repeat(20), 'utf8');
    const zip = createZip([
      { name: '正面/01-王忠嗣·盛年.png', data: png },
      { name: '背面/唐.png', data: png },
      { name: '牌组.json', data: text },
    ]);

    // 结尾必须是 EOCD，且记录条目数
    const eocd = zip.length - 22;
    expect(zip.readUInt32LE(eocd)).toBe(0x06054b50);
    expect(zip.readUInt16LE(eocd + 10)).toBe(3);

    const entries = readZip(zip);
    expect(entries.map((e) => e.name)).toEqual(['正面/01-王忠嗣·盛年.png', '背面/唐.png', '牌组.json']);
    // bit 11：UTF-8 文件名，否则中文卡名在解压端会变乱码
    expect(entries.every((e) => (e.flags & 0x0800) !== 0)).toBe(true);
    // 已压缩的图片直接存储，省 CPU 也不会变大
    expect(entries[0].method).toBe(0);
    expect(entries[2].method).toBe(8);
    expect(entries[0].data.equals(png)).toBe(true);
    expect(entries[2].data.equals(text)).toBe(true);
  });

  it('允许显式覆盖存储策略', () => {
    const [entry] = readZip(createZip([{ name: 'a.json', data: '{}', store: true }]));
    expect(entry.method).toBe(0);
  });

  it('safeFileName 洗掉各平台的非法字符', () => {
    expect(safeFileName('王忠嗣·盛年')).toBe('王忠嗣·盛年');
    expect(safeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe('a_b_c_d_e_f_g_h_i_j');
    expect(safeFileName('   多个   空格  ')).toBe('多个 空格');
    expect(safeFileName('   ')).toBe('card');
    expect(safeFileName('__x__')).toBe('x');
  });
});
