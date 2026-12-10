/**
 * 服务端中文字体加载。
 *
 * 背景：@fontsource 提供的是「按 unicode-range 分片的 woff」，一页有 1000+ 个文件；
 * 而 @napi-rs/canvas 只认 ttf / otf / ttc。这里直接取 `chinese-simplified` 整包分片
 * （每个约 2–3.5MB，覆盖 GB 常用字），做一次最小化的 WOFF→TTF 封装转换后注册。
 *
 * 只依赖 Node 内置 zlib，不需要额外的字体库。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { GlobalFonts } from '@napi-rs/canvas';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NM = path.join(__dirname, '..', 'node_modules');

export const FONT_SERIF = 'Noto Serif SC';
export const FONT_SANS = 'Noto Sans SC';

/** 文字编辑器可选的其余字体：与 src/lib/fonts/catalog.ts 的 id/family/variant 保持一致 */
const EXTRA_FONTS = {
  'zcool-kuaile': { family: 'ZCOOL KuaiLe', variant: 'normal' },
  'ma-shan-zheng': { family: 'Ma Shan Zheng', variant: 'normal' },
  'zcool-qingke-huangyou': { family: 'ZCOOL QingKe HuangYou', variant: 'normal' },
  'zcool-xiaowei': { family: 'ZCOOL XiaoWei', variant: 'normal' },
  'long-cang': { family: 'Long Cang', variant: 'normal' },
  'zhi-mang-xing': { family: 'Zhi Mang Xing', variant: 'normal' },
  'liu-jian-mao-cao': { family: 'Liu Jian Mao Cao', variant: 'normal' },
  'wdxl-lubrifont-sc': { family: 'WDXL Lubrifont SC', variant: 'normal' },
  'baocanmou-huiting': { family: 'BaoCanMou HuiTing', variant: 'normal' },
  'smiley-sans': { family: 'Smiley Sans', variant: 'italic' },
};
const extraFontCache = new Map();

/**
 * 按需注册文字编辑器里选中的字体，返回可写进 ctx.font 的族名。
 * Noto 两款由 registerFonts() 统一注册；其余字体只有 400 字面（Smiley 只有 italic）。
 */
export function registerFontFamily(fontId, weight = 400, variant = 'normal') {
  if (!fontId) return null;
  if (fontId === 'noto-serif-sc' || fontId === 'noto-sans-sc') {
    const families = registerFonts();
    return fontId === 'noto-serif-sc' ? families.serif : families.sans;
  }
  const meta = EXTRA_FONTS[fontId];
  if (!meta) return null;
  const style = meta.variant === 'italic' ? 'italic' : (variant === 'italic' ? 'italic' : 'normal');
  const key = `${fontId}|${style}`;
  if (extraFontCache.has(key)) return extraFontCache.get(key);
  const file = path.join(NM, '@fontsource', fontId, 'files', `${fontId}-chinese-simplified-400-${style}.woff`);
  let family = null;
  if (fs.existsSync(file)) {
    try {
      GlobalFonts.register(woffToTtf(fs.readFileSync(file)), meta.family, { weight: 400 });
      family = meta.family;
    } catch (err) {
      console.warn(`[fonts] 注册失败 ${path.basename(file)}: ${(err && err.message) || err}`);
    }
  }
  extraFontCache.set(key, family);
  return family;
}

/** 把 WOFF 包装成 TTF（只改容器，不改字形数据） */
export function woffToTtf(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0) !== 0x774f4646) throw new Error('not a woff file');
  const numTables = dv.getUint16(12);
  let off = 44;
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const tag = String.fromCharCode(...buf.slice(buf.byteOffset + off, buf.byteOffset + off + 4));
    const offset = dv.getUint32(off + 4);
    const compLen = dv.getUint32(off + 8);
    const origLen = dv.getUint32(off + 12);
    const raw = buf.slice(buf.byteOffset + offset, buf.byteOffset + offset + compLen);
    let data;
    if (compLen < origLen) {
      try {
        data = zlib.inflateSync(raw);
      } catch {
        // WOFF 允许最后一个块不完整，用 SYNC_FLUSH 收尾
        data = zlib.inflateSync(raw, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
      }
    } else {
      data = raw;
    }
    tables.push({ tag, data });
    off += 20;
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const n = tables.length;
  let searchRange = 1;
  let entrySelector = 0;
  while (searchRange * 2 <= n) {
    searchRange *= 2;
    entrySelector++;
  }
  searchRange *= 16;
  const total = 12 + n * 16 + tables.reduce((s, t) => s + ((t.data.length + 3) & ~3), 0);
  const out = Buffer.alloc(total);
  out.writeUInt32BE(0x00010000, 0);
  out.writeUInt16BE(n, 4);
  out.writeUInt16BE(searchRange, 6);
  out.writeUInt16BE(entrySelector, 8);
  out.writeUInt16BE(n * 16 - searchRange, 10);
  let dir = 12;
  let dataOff = 12 + n * 16;
  for (const t of tables) {
    out.write(t.tag, dir, 'latin1');
    out.writeUInt32BE(0, dir + 4); // checkSum 对渲染无影响
    out.writeUInt32BE(dataOff, dir + 8);
    out.writeUInt32BE(t.data.length, dir + 12);
    t.data.copy(out, dataOff);
    dataOff += (t.data.length + 3) & ~3;
    dir += 16;
  }
  return out;
}

const WEIGHTS = ['400', '500', '600', '700'];

let ready = false;
let fontFamilies = null;

/**
 * 注册中文字体，并返回可直接写进 ctx.font 的字体族名。
 * CLI 脚本（分镜图 / 合成帧）必须用返回值，否则中文会全部变成豆腐块。
 */
export function registerFonts() {
  if (fontFamilies) return fontFamilies;
  if (ready) return { serif: FONT_SERIF, sans: FONT_SANS };
  ready = true;
  const result = { serif: 0, sans: 0 };
  const packages = [
    { pkg: '@fontsource/noto-serif-sc', family: FONT_SERIF, key: 'serif' },
    { pkg: '@fontsource/noto-sans-sc', family: FONT_SANS, key: 'sans' },
  ];
  for (const { pkg, family, key } of packages) {
    for (const w of WEIGHTS) {
      const file = path.join(NM, pkg, 'files', `${pkg.split('/')[1]}-chinese-simplified-${w}-normal.woff`);
      if (!fs.existsSync(file)) continue;
      try {
        const ttf = woffToTtf(fs.readFileSync(file));
        GlobalFonts.register(ttf, family, { weight: Number(w) });
        result[key]++;
      } catch (err) {
        console.warn(`[fonts] 注册失败 ${path.basename(file)}: ${(err && err.message) || err}`);
      }
    }
  }
  // 拉丁字符兜底（数字、英文）
  const fallback = path.join(NM, '@fontsource/noto-serif-sc', 'files', 'noto-serif-sc-latin-700-normal.woff');
  if (fs.existsSync(fallback)) {
    try {
      GlobalFonts.register(woffToTtf(fs.readFileSync(fallback)), FONT_SERIF, { weight: 700 });
    } catch { /* 忽略 */ }
  }
  fontFamilies = {
    serif: result.serif > 0 ? FONT_SERIF : 'serif',
    sans: result.sans > 0 ? FONT_SANS : 'sans-serif',
  };
  return fontFamilies;
}
