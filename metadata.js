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

// 通用 chunk 扫描:PNG 用大端长度(le=false),RIFF/WebP 用小端(le=true)
function findChunk(bytes, chunkType, start, le) {
  let i = start;
  while (i + 8 <= bytes.length) {
    // 兼容两种 chunk 头:PNG 风格 length(4)+type(4);RIFF/WebP 风格 type(4)+size(4)
    const riffStyle = asciiAt(bytes, i, 4) === chunkType;
    const len = riffStyle ? readU32(bytes, i + 4, le) : readU32(bytes, i, le);
    const type = riffStyle ? chunkType : asciiAt(bytes, i + 4, 4);
    if (type === chunkType) return bytes.subarray(i + 8, i + 8 + Math.min(len, bytes.length - i - 8));
    // PNG(le=false):12 字节头(len+type+CRC)、无 padding;RIFF/WebP(le=true):8 字节头+数据+奇偶 padding
    i += le ? 8 + len + (len % 2) : 12 + len;
  }
  return null;
}

function extractPngFields(bytes) {
  const fields = [];
  const exif = findChunk(bytes, 'eXIf', 8, false);
  if (exif) fields.push(...parseExifData(exif));
  let i = 8;
  while (i + 8 <= bytes.length) {
    const len = readU32(bytes, i, false);
    const type = asciiAt(bytes, i + 4, 4);
    if (type === 'iTXt') {
      const data = bytes.subarray(i + 8, i + 8 + len);
      const s = enc.decode(data);
      const keyEnd = s.indexOf('\0');
      if (keyEnd < 0) { i += 12 + len; continue; }
      const compFlag = data[keyEnd + 1];
      const langStart = keyEnd + 3;
      const langEnd = data.indexOf(0, langStart);
      // 容错:数据缺 translated 结束 NUL 时(text 紧随 lang\0 之后),transEnd 回退到 langEnd
      let transEnd = data.indexOf(0, langEnd + 1);
      if (transEnd < 0) transEnd = langEnd;
      if (compFlag === 0 && langEnd > 0 && transEnd > 0 && s.slice(0, keyEnd) === 'XML:com.adobe.xmp') {
        fields.push(...parseXmpXml(enc.decode(data.subarray(transEnd + 1))));
      }
    }
    i += 12 + len;
  }
  return fields;
}

function extractWebpFields(bytes) {
  const fields = [];
  const exif = findChunk(bytes, 'EXIF', 12, true);
  if (exif) {
    // 规范:EXIF chunk 的 payload 以 'EXIF' 4 字节前缀开头,其后才是 TIFF 头
    const tiff = asciiAt(exif, 0, 4) === 'EXIF' ? exif.subarray(4) : exif;
    fields.push(...parseExifData(tiff));
  }
  const xmp = findChunk(bytes, 'XMP ', 12, true);
  if (xmp) fields.push(...parseXmpXml(enc.decode(xmp)));
  return fields;
}

// MP4/WAV:轻量字符串标签提取(完整 box 树超出第一版范围)
const TEXT_LABELS = ['Lavf', 'HandBrake', 'x264', 'libvpx', 'encoder', 'com.apple.quicktime', 'isom', 'mp42'];
function extractTextLabels(bytes, labels) {
  const fields = [];
  const hay = enc.decode(bytes.subarray(0, Math.min(bytes.length, 4 * 1024 * 1024)));
  for (const label of labels) {
    const idx = hay.indexOf(label);
    if (idx >= 0) {
      const start = Math.max(0, idx - 20);
      const raw = hay.slice(start, Math.min(hay.length, idx + label.length + 40)).replace(/[^\x20-\x7E]/g, '·');
      fields.push({ group: 'text', key: 'label', value: `${label}: …${raw}…` });
    }
  }
  return fields;
}

function extractId3Fields(bytes) {
  const fields = [];
  if (asciiAt(bytes, 0, 3) !== 'ID3') return fields;
  let i = 10;
  while (i + 10 <= bytes.length) {
    const id = asciiAt(bytes, i, 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    let size = 0;
    for (let k = 0; k < 4; k++) size = (size << 7) | (bytes[i + 4 + k] & 0x7F);
    const data = bytes.subarray(i + 10, i + 10 + size);
    if (id === 'TXXX') {
      const nul = data.indexOf(0);
      if (nul >= 0) fields.push({ group: 'id3', key: 'TXXX', value: asciiAt(data, nul + 1, data.length - nul - 1) });
    } else if (id.startsWith('T')) {
      fields.push({ group: 'id3', key: id, value: asciiAt(data, 1, data.length - 1) });
    }
    i += 10 + size;
  }
  return fields;
}

export function extractMetadata(buffer, fileType) {
  const bytes = new Uint8Array(buffer);
  if (fileType === 'jpeg') return extractJpegFields(bytes);
  if (fileType === 'png') return extractPngFields(bytes);
  if (fileType === 'webp') return extractWebpFields(bytes);
  if (fileType === 'mp4') return extractTextLabels(bytes, TEXT_LABELS);
  if (fileType === 'mp3') return extractId3Fields(bytes);
  if (fileType === 'wav') return extractTextLabels(bytes, ['Lavf', 'encoder']);
  return [];
}
