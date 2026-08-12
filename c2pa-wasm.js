// c2pa-wasm.js — CDN 懒加载官方 c2pa 包并解析 manifest
// 注意:createC2pa 的 wasmSrc/workerSrc 为必填,且 wasm 与 worker 必须同版本配套,故固定版本号
const C2PA_VERSION = '0.30.17';
const CDN_BASE = `https://cdn.jsdelivr.net/npm/c2pa@${C2PA_VERSION}`;
let moduleUrl = `${CDN_BASE}/+esm`;
export function setC2paModuleUrl(url) { moduleUrl = url; } // 测试注入用

export function interpret(result) {
  const ms = result?.manifestStore;
  if (!ms) return { present: false };
  const active = ms.active_manifest || Object.values(ms.manifests || {})[0] || null;
  const statuses = ms.validation_status || [];
  const bad = statuses.filter(s => s.ok === false);
  const generator = active?.claim_generator || active?.claim_generator_info?.[0]?.name || '';
  const validated = bad.length === 0;
  return {
    present: true,
    validated,
    generator: generator || '未知生成器',
    detail: validated
      ? `凭证有效,共 ${Object.keys(ms.manifests || {}).length} 个 manifest`
      : `签名校验异常:${bad.map(s => s.code || 'unknown').join(', ')}`,
  };
}

export async function readC2pa(buffer) {
  try {
    const mod = await import(/* webpackIgnore: true */ moduleUrl);
    const { createC2pa } = mod;
    // wasmSrc/workerSrc 必填;workerpool 会按 workerSrc 创建 Worker,wasm 由 worker 加载
    const c2pa = await createC2pa({
      wasmSrc: `${CDN_BASE}/dist/assets/wasm/toolkit_bg.wasm`,
      workerSrc: `${CDN_BASE}/dist/c2pa.worker.min.js`,
      fetchRemoteManifests: false, // 凭证主体在本地,不拉远程 manifest(离线友好、隐私友好)
    });
    // read 只接受 Blob/File/URL,不接受 ArrayBuffer
    const result = await c2pa.read(new Blob([buffer]));
    return interpret(result);
  } catch (err) {
    return { present: true, degraded: true, error: String((err && err.message) || err) };
  }
}
