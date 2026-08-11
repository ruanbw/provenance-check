// tests/assertions.mjs — 共享测试断言(node 与浏览器共用)
// 在 allTests() 内注册测试;每个任务在“// —— 各任务在此追加测试 ——”处插入新测试

// —— 浏览器专属 API 的 node stub(document 不存在时启用,仅够 report.js 测试用)——
if (typeof document === 'undefined') {
  function createEl(tag) {
    return {
      tagName: tag, children: [], className: '', textContent: '', innerHTML: '',
      appendChild(c) { this.children.push(c); return c; },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children) {
            if ((sel.startsWith('.') && c.className.split(' ').includes(sel.slice(1))) || (!sel.startsWith('.') && c.tagName === sel)) out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      },
    };
  }
  globalThis.document = { createElement: createEl };
}

export async function allTests() {
  const results = [];
  const t = (name, fn) => results.push({ name, run: fn });
  const assert = (cond, msg) => { if (!cond) throw new Error(msg || 'assertion failed'); };

  // —— 字节构造 helper ——
  const concatBytes = (...arrays) => { const total = arrays.reduce((s, a) => s + a.length, 0); const out = new Uint8Array(total); let off = 0; for (const a of arrays) { out.set(a, off); off += a.length; } return out.buffer; };
  const strBytes = (s) => new TextEncoder().encode(s);
  const u16be = (n) => new Uint8Array([(n >> 8) & 0xFF, n & 0xFF]);
  const u32be = (n) => new Uint8Array([(n >>> 24) & 0xFF, (n >>> 16) & 0xFF, (n >>> 8) & 0xFF, n & 0xFF]);
  const u32le = (n) => new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF]);
  const bufFromStr = (s) => strBytes(s).buffer;
  // PNG 签名必须用显式字节(TextEncoder 是 UTF-8,会破坏 0x89)
  const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  // 最小 TIFF(little-endian),含 1 个 ASCII 字段;tagHex 形如 '3101'(Software),value 必须 ≤4 字符(内联)
  const minimalTiff = (tagHex, asciiValue) => {
    if (asciiValue.length > 4) throw new Error('minimalTiff 仅支持 ≤4 字符值');
    const tag = parseInt(tagHex.slice(0, 2), 16), tagHi = parseInt(tagHex.slice(2, 4), 16);
    const v = strBytes(asciiValue);
    return new Uint8Array([
      0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, // II*\0, IFD0@8
      0x01, 0x00,                                     // 1 个 entry
      tag, tagHi, 0x02, 0x00,                         // tag, type=ASCII
      asciiValue.length, 0x00, 0x00, 0x00,             // count
      v[0], v[1], v[2] ?? 0, v[3] ?? 0,               // 值内联
      0x00, 0x00, 0x00, 0x00,                          // next IFD
    ]);
  };
  // 构造 JPEG:SOI + [可选 EXIF APP1] + [可选 XMP APP1] + EOI
  const jpegWith = (exifTiff, xmpXml) => {
    const parts = [new Uint8Array([0xFF, 0xD8])];
    if (exifTiff) {
      const data = concatBytes(strBytes('Exif\0\0'), exifTiff);
      parts.push(new Uint8Array([0xFF, 0xE1]), u16be(data.byteLength + 2), new Uint8Array(data));
    }
    if (xmpXml) {
      const data = concatBytes(strBytes('http://ns.adobe.com/xap/1.0/\0'), strBytes(xmpXml));
      parts.push(new Uint8Array([0xFF, 0xE1]), u16be(data.byteLength + 2), new Uint8Array(data));
    }
    parts.push(new Uint8Array([0xFF, 0xD9]));
    return concatBytes(...parts);
  };
  // 构造 PNG(带一个自定义 chunk)
  const pngWithChunk = (chunkType, chunkData) => {
    const ihdr = new Uint8Array(13);
    return concatBytes(
      PNG_SIG, u32be(13), strBytes('IHDR'), ihdr, new Uint8Array(4),
      u32be(chunkData.byteLength), strBytes(chunkType), new Uint8Array(chunkData), new Uint8Array(4),
    );
  };

  // —— 各任务在此追加测试 ——

  const { detectFileType } = await import('../file-type.js');
  t('file-type: 识别 JPEG', () => assert(detectFileType(concatBytes(new Uint8Array([0xFF, 0xD8, 0xFF]), new Uint8Array(3))) === 'jpeg'));
  t('file-type: 识别 PNG', () => assert(detectFileType(PNG_SIG.buffer) === 'png'));
  t('file-type: 识别 WebP', () => assert(detectFileType(bufFromStr('RIFFxxxxWEBP')) === 'webp'));
  t('file-type: 识别 WAV', () => assert(detectFileType(bufFromStr('RIFFxxxxWAVE')) === 'wav'));
  t('file-type: 识别 MP4', () => assert(detectFileType(concatBytes(u32be(24), strBytes('ftyp'))) === 'mp4'));
  t('file-type: 识别 MP3', () => assert(detectFileType(bufFromStr('ID3\x03\x00\x00\x00\x00\x00\x00')) === 'mp3'));
  t('file-type: 未知类型返回 unknown', () => assert(detectFileType(bufFromStr('hello')) === 'unknown'));

  // —— 执行与收集 ——
  const out = [];
  for (const r of results) {
    try { await r.run(); out.push({ name: r.name, pass: true }); }
    catch (e) { out.push({ name: r.name, pass: false, err: e.message }); }
  }
  return out;
}
