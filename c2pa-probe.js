// c2pa-probe.js — 轻量探测 C2PA/JUMBF 痕迹(允许误报,避免漏报)
const MARKERS = ['jumb', 'c2pa', 'JUMBF', 'c2pa_manifest', 'ContentCredentials'];

export function hasC2pa(buffer) {
  const total = buffer.byteLength;
  const chunkSize = 1024 * 1024; // 1MB 分块转 latin1 做 indexOf
  const enc = new TextDecoder('latin1');
  const bytes = new Uint8Array(buffer);
  let overlap = '';
  for (let off = 0; off < total; off += chunkSize) {
    const end = Math.min(total, off + chunkSize);
    const chunk = overlap + enc.decode(bytes.subarray(off, end));
    for (const m of MARKERS) if (chunk.indexOf(m) >= 0) return true;
    overlap = chunk.slice(-24); // 保留尾部避免跨块漏检(须 > 最长 marker 18 字符)
  }
  return false;
}
