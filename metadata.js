// metadata.js — 元数据字段提取(纯 JS,无依赖)
const enc = new TextDecoder('latin1');

function readU16(bytes, off, le) { return le ? bytes[off] | (bytes[off + 1] << 8) : (bytes[off] << 8) | bytes[off + 1]; }
function readU32(bytes, off, le) { return le ? (bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0 : ((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]) >>> 0; }

const EXIF_TAGS = { 0x010F: 'Make', 0x0110: 'Model', 0x0131: 'Software', 0x9003: 'DateTimeOriginal' };

function asciiAt(bytes, off, len) {
  if (off < 0 || off + len > bytes.length) return '';
  return enc.decode(bytes.subarray(off, off + len));
}

// 解析 TIFF 结构(入口:TIFF 头起始 offset),返回字段
function parseTiff(bytes, base) {
  const fields = [];
  const le = asciiAt(bytes, base, 2) === 'II';
  const ifd0 = readU32(bytes, base + 4, le);
  let off = base + ifd0;
  const count = readU16(bytes, off, le); off += 2;
  for (let i = 0; i < count; i++) {
    const tag = readU16(bytes, off, le); const type = readU16(bytes, off + 2, le);
    const n = readU32(bytes, off + 4, le); const valueOff = off + 8; off += 12;
    const name = EXIF_TAGS[tag];
    if (!name || type !== 2) continue; // 本版只取 ASCII 字符串 tag
    let str;
    if (n <= 4) str = asciiAt(bytes, valueOff, n);
    else str = asciiAt(bytes, base + readU32(bytes, valueOff, le), Math.min(n, 256));
    if (str) fields.push({ group: 'exif', key: name, value: str });
  }
  return fields;
}

// 在 JPEG 段序列中找 APP1 段,段数据以 prefix 开头;返回段数据区
function findApp1(bytes, prefix) {
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] === 0xFF && bytes[i + 1] === 0xE1) {
      const len = readU16(bytes, i + 2, false);
      const data = bytes.subarray(i + 4, i + 2 + len);
      if (asciiAt(data, 0, prefix.length) === prefix) return data;
      i += 2 + len;
    } else if (bytes[i] === 0xFF) { i += 2; } else { i++; }
  }
  return null;
}

function parseExifData(bytes) {
  // bytes 从 TIFF 头开始
  if (asciiAt(bytes, 0, 2) !== 'II' && asciiAt(bytes, 0, 2) !== 'MM') return [];
  return parseTiff(bytes, 0);
}

function parseXmpXml(xml) {
  const fields = [];
  if (/trainedAlgorithmicMedia/.test(xml)) fields.push({ group: 'xmp', key: 'DigitalSourceType', value: 'trainedAlgorithmicMedia' });
  const creator = xml.match(/dc:creator="([^"]*)"/) || xml.match(/<dc:creator>([^<]*)<\/dc:creator>/);
  if (creator) fields.push({ group: 'xmp', key: 'creator', value: creator[1] });
  const desc = xml.match(/<dc:description>\s*<rdf:Alt>\s*<rdf:li[^>]*>([^<]*)<\/rdf:li>/);
  if (desc) fields.push({ group: 'xmp', key: 'description', value: desc[1] });
  return fields;
}

function extractJpegFields(bytes) {
  const fields = [];
  const exifSeg = findApp1(bytes, 'Exif');
  if (exifSeg) fields.push(...parseExifData(exifSeg.subarray(6))); // 跳过 'Exif\0\0'
  const xmpSeg = findApp1(bytes, 'http://ns.adobe.com/xap/1.0/');
  if (xmpSeg) fields.push(...parseXmpXml(enc.decode(xmpSeg)));
  return fields;
}

export function extractMetadata(buffer, fileType) {
  const bytes = new Uint8Array(buffer);
  if (fileType === 'jpeg') return extractJpegFields(bytes);
  return []; // 其余类型在 Task 3 实现
}
