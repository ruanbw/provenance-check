// worker.js — 检测管线调度(module Worker;runPipeline 导出供测试)
import { detectFileType } from './file-type.js';
import { extractMetadata } from './metadata.js';
import { scanFingerprints } from './fingerprints.js';
import { hasC2pa } from './c2pa-probe.js';
import { readC2pa } from './c2pa-wasm.js';
import { makeVerdict } from './verdict.js';

function textSample(buffer) {
  const bytes = new Uint8Array(buffer);
  const limit = Math.min(bytes.length, 512 * 1024);
  return new TextDecoder('latin1').decode(bytes.subarray(0, limit));
}

export async function runPipeline(buffer, progress = () => {}) {
  progress('type');
  const type = detectFileType(buffer);
  if (type === 'unknown') return { error: 'unsupported' };

  progress('c2pa');
  let c2pa = { present: false };
  if (hasC2pa(buffer)) {
    c2pa = await readC2pa(buffer);
  }

  progress('metadata');
  const fields = extractMetadata(buffer, type);

  progress('fingerprint');
  const fingerprints = scanFingerprints(fields, textSample(buffer));

  progress('verdict');
  const verdict = makeVerdict({ c2pa, fields, fingerprints });
  return { type, c2pa, fields, fingerprints, verdict };
}

// Worker 消息入口(仅在 Worker 上下文执行;node/主线程 import 时跳过)
if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof document === 'undefined') {
  self.onmessage = async (e) => {
    try {
      const result = await runPipeline(e.data.buffer, (step) => self.postMessage({ type: 'progress', step }));
      self.postMessage({ type: 'result', result });
    } catch (err) {
      self.postMessage({ type: 'error', message: String((err && err.message) || err) });
    }
  };
}
