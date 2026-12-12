/**
 * 极简 ZIP 打包（不引第三方依赖）。
 *
 * 只覆盖项目自己的用法：单卷、无加密、无 zip64，条目全是内存里的 Buffer。
 * 文件名按 UTF-8 写入并置通用标志位 bit 11，中文卡名解压后才不会变乱码。
 *
 * PNG / JPG 这类本身已压缩的数据默认「存储」不 deflate，省 CPU 也不会变小。
 */
import zlib from 'node:zlib';

/* --------------------------------- CRC32 --------------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

/** Node 20.15+ 自带 zlib.crc32，没有就退回查表实现 */
export function crc32(buffer) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buffer) >>> 0;
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* -------------------------------- 时间字段 -------------------------------- */

/** ZIP 用的是 DOS 时间（秒只留 5 位，2 秒精度），1980 年以前的日期会被夹到 1980-01-01 */
function dosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

/* --------------------------------- 打包 --------------------------------- */

const ALREADY_COMPRESSED = /\.(png|jpe?g|webp|gif|mp4|webm|zip|mp3)$/i;

/**
 * @param {Array<{ name: string, data: Buffer | Uint8Array | string, store?: boolean }>} entries
 * @param {{ date?: Date }} [options]
 * @returns {Buffer} 完整 zip 文件内容
 */
export function createZip(entries, options = {}) {
  const { time, day } = dosDateTime(options.date ?? new Date());
  const parts = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(String(entry.name).replace(/\\/g, '/'), 'utf8');
    const raw = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data instanceof Uint8Array ? entry.data : String(entry.data), 'utf8');
    const store = entry.store ?? ALREADY_COMPRESSED.test(entry.name);
    const body = store ? raw : zlib.deflateRawSync(raw, { level: 6 });
    const method = store ? 0 : 8;
    const sum = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // 解压所需版本
    local.writeUInt16LE(0x0800, 6); // bit 11：文件名为 UTF-8
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28); // extra field 长度
    parts.push(local, name, body);

    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(20, 4); // 打包程序版本
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(0x0800, 8);
    head.writeUInt16LE(method, 10);
    head.writeUInt16LE(time, 12);
    head.writeUInt16LE(day, 14);
    head.writeUInt32LE(sum, 16);
    head.writeUInt32LE(body.length, 20);
    head.writeUInt32LE(raw.length, 24);
    head.writeUInt16LE(name.length, 28);
    // 30 extra / 32 comment / 34 分卷号 / 36 内部属性 / 38 外部属性 全部留 0
    head.writeUInt32LE(offset, 42);
    central.push(head, name);

    offset += local.length + name.length + body.length;
  }

  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  // 20: 注释长度 0
  return Buffer.concat([...parts, directory, end]);
}

/** 文件名里不能出现的字符（Windows 比 POSIX 更严，按 Windows 洗） */
export function safeFileName(name, fallback = 'card') {
  const cleaned = String(name ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}
