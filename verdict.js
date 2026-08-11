// verdict.js — 综合判定规则引擎(纯函数)
export function makeVerdict({ c2pa, fields, fingerprints }) {
  const evidence = [];
  if (c2pa && c2pa.present) {
    evidence.push(c2pa.degraded
      ? '发现 C2PA 凭证,但离线验证不可用(网络受限)'
      : `C2PA 凭证:${c2pa.generator || '未知生成器'},签名${c2pa.validated ? '有效' : '无效'}`);
  }
  const dst = fields.find(f => f.key === 'DigitalSourceType');
  if (dst) evidence.push(`DigitalSourceType=${dst.value}`);
  for (const fp of fingerprints) evidence.push(`${fp.vendor}:${fp.note}`);

  if (c2pa && c2pa.present && c2pa.validated) {
    return { level: 'confirmed', title: '确定由 AI 工具生成', summary: `确定由 ${c2pa.generator || '未知生成器'} 生成(C2PA 凭证签名有效)`, evidence };
  }
  if (c2pa && c2pa.present && c2pa.validated === false && !c2pa.degraded) {
    return { level: 'tampered', title: '发现凭证但签名无效', summary: '文件包含 C2PA 凭证,但签名校验未通过——内容可能被篡改,或凭证被移植。', evidence };
  }
  const strong = fingerprints.filter(f => f.strength === 'strong');
  const weak = fingerprints.filter(f => f.strength === 'weak');
  const medium = fingerprints.filter(f => f.strength === 'medium');
  const hasDst = dst && dst.value === 'trainedAlgorithmicMedia';
  if (hasDst || strong.length >= 2 || (strong.length === 1 && weak.length >= 1)) {
    return { level: 'likely', title: '高度疑似 AI 生成', summary: `检测到 ${evidence.length} 项 AI 痕迹,高度疑似 AI 生成`, evidence };
  }
  if (strong.length === 1 || weak.length >= 2 || medium.length >= 1) {
    return { level: 'uncertain', title: '存在 AI 痕迹', summary: '检测到少量 AI 相关痕迹,证据不足以下定论', evidence };
  }
  if (weak.length === 1) {
    return { level: 'uncertain', title: '存在 AI 痕迹', summary: '检测到 1 项弱痕迹,证据不足以下定论', evidence };
  }
  if (c2pa && c2pa.present && c2pa.degraded) {
    return {
      level: 'uncertain', title: '发现 C2PA 凭证,但无法离线验证',
      summary: '发现 C2PA 凭证,但无法离线验证(网络受限),无法确认其真伪',
      evidence,
    };
  }
  return {
    level: 'none', title: '未检测到 AI 痕迹',
    summary: '未检测到 AI 痕迹——注意:不代表不是 AI 生成(水印可被剥离,许多模型不携带凭证)',
    evidence: evidence.length ? evidence : ['未命中任何 C2PA 凭证、元数据指纹或厂商特征'],
  };
}
