// c2pa-wasm.js — CDN 懒加载官方 c2pa 包并解析 manifest
let moduleUrl = 'https://cdn.jsdelivr.net/npm/c2pa/+esm';
export function setC2paModuleUrl(url) { moduleUrl = url; } // 测试注入用

function interpret(result) {
  const ms = result?.manifestStore;
  if (!ms) return { present: true, validated: false, detail: '凭证结构不完整' };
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
    const c2pa = await createC2pa();
    const result = await c2pa.read({ buffer });
    return interpret(result);
  } catch (err) {
    return { present: true, degraded: true, error: String((err && err.message) || err) };
  }
}
