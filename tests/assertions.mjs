// tests/assertions.mjs — 共享测试断言(node 与浏览器共用)
// 在 allTests() 内注册测试;每个任务在“// —— 各任务在此追加测试 ——”处插入新测试

// —— 浏览器专属 API 的 node stub(document 不存在时启用,仅够 report.js 测试用)——
if (typeof document === 'undefined') {
  function createEl(tag) {
    const el = {
      tagName: tag, children: [], className: '', _text: '', innerHTML: '',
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
    // textContent 按 DOM 语义聚合自身与后代文本(getter),赋值走 setter
    Object.defineProperty(el, 'textContent', {
      get() { return this._text + this.children.map(c => c.textContent || '').join(''); },
      set(v) { this._text = v; },
    });
    return el;
  }
  globalThis.document = { createElement: createEl };
}

export async function allTests() {
  const results = [];
  const t = (name, fn) => results.push({ name, run: fn });
  const assert = (cond, msg) => { if (!cond) throw new Error(msg || 'assertion failed'); };

  // —— 字节构造 helper ——
  const concatBytes = (...arrays) => { const total = arrays.reduce((s, a) => s + (a.byteLength ?? a.length), 0); const out = new Uint8Array(total); let off = 0; for (const a of arrays) { out.set(a instanceof ArrayBuffer ? new Uint8Array(a) : a, off); off += a.byteLength ?? a.length; } return out.buffer; };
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
  const { renderReport, renderError } = await import('../report.js').catch(() => ({}));
  t('report: 渲染判定徽章与卡片', () => {
    const el = document.createElement('div');
    renderReport(el, {
      type: 'jpeg',
      c2pa: { present: true, validated: true, generator: 'Adobe Firefly' },
      fields: [{ group: 'exif', key: 'Software', value: 'Adobe Firefly' }],
      fingerprints: [],
      verdict: { level: 'confirmed', title: '确定由 AI 工具生成', summary: '确定由 Adobe Firefly 生成', evidence: ['x'] },
    });
    assert(el.querySelector('.badge') && el.querySelectorAll('.card').length === 5, '应有徽章与 5 张卡片');
    assert(el.querySelector('details') === null, '不应使用折叠手风琴(details)');
    for (const card of el.querySelectorAll('.card')) {
      assert(card.querySelector('pre') !== null, '卡片内容应直接可见(无需点击)');
    }
    const fpCard = el.querySelectorAll('.card')[2];
    assert(fpCard.textContent.includes('厂商指纹'), '卡片标题直接可见');
    const synthCard = el.querySelectorAll('.card')[4];
    const synthLink = synthCard.querySelector('a');
    assert(synthLink !== null && synthLink.href === 'https://images.google.com/', 'SynthID 卡片应给出 Google 官方验证地址');
  });
  t('report: 渲染错误', () => {
    const el = document.createElement('div');
    renderError(el, '不支持的文件类型');
    assert(el.textContent.includes('不支持的文件类型'));
  });

  const { runPipeline } = await import('../worker.js').catch(() => ({}));
  t('pipeline: 不支持类型返回 error', async () => {
    const r = await runPipeline(bufFromStr('some plain text file'));
    assert(r.error === 'unsupported', JSON.stringify(r));
  });
  t('pipeline: 无凭证 JPEG 完整走通(含 EXIF)', async () => {
    const jpeg = jpegWith(minimalTiff('3101', 'AI'), null); // Software=AI → 1 个 weak 指纹
    const r = await runPipeline(jpeg);
    assert(r.type === 'jpeg' && r.c2pa.present === false && r.verdict.level === 'uncertain', JSON.stringify(r));
  });
  t('pipeline: 带 c2pa 标记文件 → wasm 降级路径', async () => {
    setC2paModuleUrl('https://cdn.jsdelivr.net/npm/this-package-does-not-exist-12345/+esm'); // 确保降级
    const jpeg = jpegWith(null, 'xmp content with c2pa marker inside');
    const r = await runPipeline(jpeg);
    assert(r.c2pa.present === true && r.c2pa.degraded === true, JSON.stringify(r.c2pa));
  });

  const { readC2pa, setC2paModuleUrl, interpret } = await import('../c2pa-wasm.js').catch(() => ({}));
  t('c2pa-wasm: CDN 不可达时优雅降级', async () => {
    setC2paModuleUrl('https://cdn.jsdelivr.net/npm/this-package-does-not-exist-12345/+esm');
    const r = await readC2pa(bufFromStr('whatever'));
    assert(r.present === true && r.degraded === true && r.error, JSON.stringify(r));
  });
  t('c2pa-wasm: 无 manifestStore 视为无凭证', () => {
    assert(interpret({}).present === false, JSON.stringify(interpret({})));
    assert(interpret({ manifestStore: null }).present === false, JSON.stringify(interpret({ manifestStore: null })));
  });

  const { hasC2pa } = await import('../c2pa-probe.js').catch(() => ({}));
  t('c2pa-probe: 检测到 jumb box', () => {
    assert(hasC2pa(bufFromStr('....jumb....c2pa....')) === true);
  });
  t('c2pa-probe: 检测到 c2pa 字符串', () => {
    assert(hasC2pa(bufFromStr('normal bytes then c2pa manifest here')) === true);
  });
  t('c2pa-probe: 跨块边界检测(>1MB 文件)', () => {
    const big = new Uint8Array(1024 * 1024 + 100);
    big.set(strBytes('c2pa'), 1024 * 1024 - 10); // 跨 1MB 分块边界
    assert(hasC2pa(big.buffer) === true);
  });
  t('c2pa-probe: 普通文件返回 false', () => {
    assert(hasC2pa(bufFromStr('just a normal file without any markers')) === false);
  });

  t('c2pa-probe: 跨块边界检测最长 marker(ContentCredentials,18 字符)', () => {
    const big = new Uint8Array(1024 * 1024 + 100);
    big.set(strBytes('ContentCredentials'), 1024 * 1024 - 17); // 前 17 字符跨块尾
    assert(hasC2pa(big.buffer) === true);
  });

  const { scanFingerprints } = await import('../fingerprints.js').catch(() => ({}));
  t('fingerprints: Midjourney job 标识(强)', () => {
    const hits = scanFingerprints([{ group: 'exif', key: 'Software', value: 'mj_abc123' }], '');
    assert(hits.some(h => h.vendor === 'Midjourney' && h.strength === 'strong'), JSON.stringify(hits));
  });
  t('fingerprints: 原始字节命中 DALL-E(强)', () => {
    const hits = scanFingerprints([], 'some bytes mentioning dall-e tool here');
    assert(hits.some(h => h.vendor === 'OpenAI'), JSON.stringify(hits));
  });
  t('fingerprints: 弱关键词单独命中为 weak', () => {
    const hits = scanFingerprints([{ group: 'exif', key: 'Software', value: 'AI' }], '');
    assert(hits.some(h => h.strength === 'weak'), JSON.stringify(hits));
  });
  t('fingerprints: 普通相机图无命中', () => {
    const hits = scanFingerprints([{ group: 'exif', key: 'Software', value: 'Canon EOS 5D' }], '');
    assert(hits.length === 0, JSON.stringify(hits));
  });

  const { extractMetadata } = await import('../metadata.js').catch(() => ({}));
  t('metadata: JPEG EXIF 提取 Software', () => {
    const fields = extractMetadata(jpegWith(minimalTiff('3101', 'Test'), null), 'jpeg');
    const sw = fields.find(f => f.key === 'Software');
    assert(sw && sw.value === 'Test', 'Software 应为 Test,实际 ' + JSON.stringify(fields));
  });
  t('metadata: XMP 提取 DigitalSourceType', () => {
    const xmp = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description ' +
      'xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"><photoshop:DocumentAncestors>' +
      '<rdf:Bag><rdf:li>trainedAlgorithmicMedia</rdf:li></rdf:Bag></photoshop:DocumentAncestors>' +
      '</rdf:Description></rdf:RDF></x:xmpmeta>';
    const fields = extractMetadata(jpegWith(null, xmp), 'jpeg');
    assert(fields.some(f => f.key === 'DigitalSourceType' && f.value === 'trainedAlgorithmicMedia'), JSON.stringify(fields));
  });
  t('metadata: 无元数据 JPEG 返回空数组', () => {
    const fields = extractMetadata(jpegWith(null, null), 'jpeg');
    assert(Array.isArray(fields) && fields.length === 0);
  });
  t('metadata: mp4 提取字符串标签', () => {
    const fields = extractMetadata(bufFromStr('ftypisom'), 'mp4');
    assert(fields.some(f => f.key === 'label' && f.value.includes('isom')), JSON.stringify(fields));
  });

  t('metadata: PNG eXIf 提取 Software', () => {
    const fields = extractMetadata(pngWithChunk('eXIf', minimalTiff('3101', 'Test')), 'png');
    assert(fields.some(f => f.key === 'Software' && f.value === 'Test'), JSON.stringify(fields));
  });
  t('metadata: PNG iTXt 提取 XMP', () => {
    const xml = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description ' +
      'xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"><photoshop:DocumentAncestors>' +
      '<rdf:Bag><rdf:li>trainedAlgorithmicMedia</rdf:li></rdf:Bag></photoshop:DocumentAncestors>' +
      '</rdf:Description></rdf:RDF></x:xmpmeta>';
    // iTXt 数据:keyword\0 compFlag(0) compMethod(0) lang\0 translated\0 text
    const itxt = concatBytes(strBytes('XML:com.adobe.xmp'), new Uint8Array([0, 0, 0]), strBytes('\0'), strBytes(xml));
    const fields = extractMetadata(pngWithChunk('iTXt', new Uint8Array(itxt)), 'png');
    assert(fields.some(f => f.key === 'DigitalSourceType' && f.value === 'trainedAlgorithmicMedia'), JSON.stringify(fields));
  });
  t('metadata: WebP EXIF chunk 提取', () => {
    const tiff = minimalTiff('3101', 'Test');
    const payload = concatBytes(strBytes('EXIF'), tiff); // 规范:payload = 'EXIF' 前缀 + TIFF
    const chunk = concatBytes(strBytes('EXIF'), u32le(payload.byteLength), payload);
    const webp = concatBytes(strBytes('RIFF'), u32le(chunk.byteLength + 4), strBytes('WEBP'), chunk);
    const fields = extractMetadata(webp, 'webp');
    assert(fields.some(f => f.key === 'Software' && f.value === 'Test'), JSON.stringify(fields));
  });
  t('metadata: MP4 提取编码器文本', () => {
    const mp4 = concatBytes(u32be(16), strBytes('ftypisom'), strBytes('Lavf58.30.1'));
    const fields = extractMetadata(mp4, 'mp4');
    assert(fields.some(f => f.value.includes('Lavf')), JSON.stringify(fields));
  });
  t('metadata: MP3 ID3 TXXX 提取', () => {
    // ID3v2.3 头 + TXXX 帧:ID + syncsafe 大小 + flags + 数据("HINT\0DALL-E\0")
    const data = concatBytes(strBytes('HINT\0DALL-E\0'));
    const frame = concatBytes(strBytes('TXXX'), new Uint8Array([0, 0, 0, data.byteLength]), new Uint8Array([0, 0]), data);
    const id3 = concatBytes(strBytes('ID3'), new Uint8Array([3, 0, 0, 0, 0, 0, 0]), frame);
    const fields = extractMetadata(id3, 'mp3');
    assert(fields.some(f => f.key === 'TXXX' && f.value.includes('DALL-E')), JSON.stringify(fields));
  });

  const { detectFileType } = await import('../file-type.js');
  t('file-type: 识别 JPEG', () => assert(detectFileType(concatBytes(new Uint8Array([0xFF, 0xD8, 0xFF]), new Uint8Array(3))) === 'jpeg'));
  t('file-type: 识别 PNG', () => assert(detectFileType(PNG_SIG.buffer) === 'png'));
  t('file-type: 识别 WebP', () => assert(detectFileType(bufFromStr('RIFFxxxxWEBP')) === 'webp'));
  t('file-type: 识别 WAV', () => assert(detectFileType(bufFromStr('RIFFxxxxWAVE')) === 'wav'));
  t('file-type: 识别 MP4', () => assert(detectFileType(concatBytes(u32be(24), strBytes('ftyp'))) === 'mp4'));
  t('file-type: 识别 MP3', () => assert(detectFileType(bufFromStr('ID3\x03\x00\x00\x00\x00\x00\x00')) === 'mp3'));
  t('file-type: 未知类型返回 unknown', () => assert(detectFileType(bufFromStr('hello')) === 'unknown'));


  const { makeVerdict } = await import('../verdict.js').catch(() => ({}));
  t('verdict: C2PA 验签通过 → confirmed', () => {
    const v = makeVerdict({ c2pa: { present: true, validated: true, generator: 'Adobe Firefly' }, fields: [], fingerprints: [] });
    assert(v.level === 'confirmed' && v.summary.includes('Adobe Firefly'), JSON.stringify(v));
  });
  t('verdict: C2PA 验签失败 → tampered', () => {
    const v = makeVerdict({ c2pa: { present: true, validated: false }, fields: [], fingerprints: [] });
    assert(v.level === 'tampered', JSON.stringify(v));
  });
  t('verdict: DigitalSourceType=trainedAlgorithmicMedia → likely', () => {
    const v = makeVerdict({ c2pa: { present: false }, fields: [{ group: 'xmp', key: 'DigitalSourceType', value: 'trainedAlgorithmicMedia' }], fingerprints: [] });
    assert(v.level === 'likely', JSON.stringify(v));
  });
  t('verdict: 两个强指纹 → likely', () => {
    const fp = [
      { vendor: 'Midjourney', strength: 'strong', note: 'a' },
      { vendor: 'OpenAI', strength: 'strong', note: 'b' },
    ];
    const v = makeVerdict({ c2pa: { present: false }, fields: [], fingerprints: fp });
    assert(v.level === 'likely' && v.evidence.length === 2, JSON.stringify(v));
  });
  t('verdict: 1 强 1 弱 → likely', () => {
    const fp = [
      { vendor: 'Midjourney', strength: 'strong', note: 'a' },
      { vendor: '通用AI痕迹', strength: 'weak', note: 'x' },
    ];
    const v = makeVerdict({ c2pa: { present: false }, fields: [], fingerprints: fp });
    assert(v.level === 'likely', JSON.stringify(v));
  });
  t('verdict: 单弱指纹 → uncertain', () => {
    const v = makeVerdict({ c2pa: { present: false }, fields: [], fingerprints: [{ vendor: '通用AI痕迹', strength: 'weak', note: 'x' }] });
    assert(v.level === 'uncertain', JSON.stringify(v));
  });
  t('verdict: 单个 medium 指纹 → uncertain', () => {
    const v = makeVerdict({ c2pa: { present: false }, fields: [], fingerprints: [{ vendor: '国产厂商', strength: 'medium', note: '国内厂商标识' }] });
    assert(v.level === 'uncertain', JSON.stringify(v));
  });
  t('verdict: 无命中 → none(含免责文案)', () => {
    const v = makeVerdict({ c2pa: { present: false }, fields: [], fingerprints: [] });
    assert(v.level === 'none' && v.summary.includes('不代表'), JSON.stringify(v));
  });
  t('verdict: degraded 凭证不算 tampered', () => {
    const v = makeVerdict({ c2pa: { present: true, degraded: true }, fields: [], fingerprints: [] });
    assert(v.level === 'uncertain', JSON.stringify(v));
    assert(!v.summary.includes('未检测到'), JSON.stringify(v));
    assert(v.summary.includes('无法离线验证'), JSON.stringify(v));
  });

  // —— 执行与收集 ——
  const out = [];
  for (const r of results) {
    try { await r.run(); out.push({ name: r.name, pass: true }); }
    catch (e) { out.push({ name: r.name, pass: false, err: e.message }); }
  }
  return out;
}
