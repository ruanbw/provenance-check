// fingerprints.js — 厂商指纹规则库
export const RULES = [
  { vendor: 'Midjourney', pattern: /mj_[A-Za-z0-9]{6,}/, strength: 'strong', note: 'Midjourney job 标识(mj_ 前缀)' },
  { vendor: 'Midjourney', pattern: /Midjourney/i, strength: 'strong', note: 'Midjourney 元数据字段' },
  { vendor: 'OpenAI', pattern: /dall-?e|openai|chatgpt|gpt-image/i, strength: 'strong', note: 'OpenAI 系模型标识' },
  { vendor: 'Stable Diffusion', pattern: /stable diffusion|automatic1111|a1111|sd-?xl|sdxl/i, strength: 'strong', note: 'Stable Diffusion 系标识' },
  { vendor: 'Stable Diffusion', pattern: /("prompt"\s*:)|(^|\W)parameters(\W|$)/i, strength: 'strong', note: 'SD prompt 参数块' },
  { vendor: 'Google', pattern: /synthid|gemini|imagen/i, strength: 'strong', note: 'Google 系标识' },
  { vendor: '国产厂商', pattern: /doubao|豆包|tongyi|通义|qwen|ernie|文心|jimeng|即梦/i, strength: 'medium', note: '国内厂商标识' },
  { vendor: '通用AI痕迹', pattern: /\b(a\.?i\.?|artificial intelligence|generated|generator)\b/i, strength: 'weak', note: '通用 AI 关键词' },
];

export function scanFingerprints(fields, sample) {
  const hits = [];
  const seen = new Set();
  const match = (vendor, pattern, strength, note, source) => {
    if (pattern.test(source)) {
      const id = vendor + '|' + pattern.source;
      if (!seen.has(id)) { seen.add(id); hits.push({ vendor, strength, note }); }
      pattern.lastIndex = 0;
    }
  };
  for (const r of RULES) {
    for (const f of fields) match(r.vendor, r.pattern, r.strength, r.note, f.key + ' ' + f.value);
    match(r.vendor, r.pattern, r.strength, r.note, sample);
  }
  return hits;
}
