// report.js — 报告渲染(Tailwind utility 类)
const LEVEL_STYLE = {
  confirmed: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
  likely: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
  uncertain: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
  none: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
  tampered: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
};
const LEVEL_LABEL = { confirmed: '✅ 确定', likely: '🔶 高度疑似', uncertain: '⚠️ 存疑', none: '⚪ 无法判定', tampered: '🚨 凭证异常' };

export function renderReport(container, result) {
  const v = result.verdict;
  container.innerHTML = '';
  const badge = document.createElement('span');
  badge.className = 'badge inline-block rounded-full px-3 py-1 font-semibold text-sm ' + (LEVEL_STYLE[v.level] || LEVEL_STYLE.none);
  badge.textContent = (LEVEL_LABEL[v.level] || v.level) + ' · ' + v.title;
  container.appendChild(badge);
  const summary = document.createElement('p');
  summary.className = 'summary mt-4 mb-6 text-base';
  summary.textContent = v.summary;
  container.appendChild(summary);

  const cards = [
    { title: 'C2PA 凭证', meta: c2paMeta(result.c2pa), lines: c2paLines(result.c2pa) },
    { title: '元数据取证', meta: result.fields.length + ' 个字段', lines: result.fields.map(f => `${f.group}/${f.key} = ${f.value}`) },
    { title: '厂商指纹', meta: result.fingerprints.length + ' 项命中', lines: result.fingerprints.map(f => `[${f.strength}] ${f.vendor}:${f.note}`) },
    { title: '显式标识提示', meta: '', lines: ['请同时留意图片角落/边缘是否有 AI 生成角标(国内平台强制要求显式标识)。'] },
    {
      title: 'SynthID 检测', meta: '', lines: [
        '图像/音频 SynthID 水印无法在本地检测(检测器未公开)。',
        '如怀疑来自 Google 系模型,请通过以下官方渠道验证:',
      ],
      links: [
        { text: 'Google 图片搜索 —— 上传图片后查看"关于此图片"是否标注 AI 生成', href: 'https://images.google.com/' },
        { text: 'Google 官方说明:搜索结果中的 AI 生成内容标注', href: 'https://www.google.com/search/howsearchworks/ai-generated-content/' },
        { text: 'Google DeepMind:SynthID 技术介绍', href: 'https://deepmind.google/technologies/synthid/' },
      ],
    },
  ];

  // 宫格卡片:内容直接展示,无需点击展开
  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 md:grid-cols-2 gap-3 mt-6';
  for (const c of cards) {
    const card = document.createElement('div');
    card.className = 'card bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4';
    const head = document.createElement('div');
    head.className = 'flex items-baseline justify-between gap-2 mb-2';
    const title = document.createElement('h3');
    title.className = 'font-semibold';
    title.textContent = c.title;
    head.appendChild(title);
    if (c.meta) { const m = document.createElement('span'); m.className = 'text-sm text-slate-500 dark:text-slate-400 font-normal'; m.textContent = c.meta; head.appendChild(m); }
    card.appendChild(head);
    const pre = document.createElement('pre');
    pre.className = 'bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-2 text-xs overflow-x-auto whitespace-pre-wrap break-all';
    pre.textContent = c.lines.join('\n') || '(无)';
    card.appendChild(pre);
    if (c.links) {
      const ul = document.createElement('ul');
      ul.className = 'mt-2 space-y-1';
      for (const l of c.links) {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = l.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'text-blue-600 dark:text-blue-400 underline text-xs break-all';
        a.textContent = l.text;
        li.appendChild(a);
        ul.appendChild(li);
      }
      card.appendChild(ul);
    }
    grid.appendChild(card);
  }
  container.appendChild(grid);
}

function c2paMeta(c2pa) {
  if (!c2pa.present) return '未发现';
  if (c2pa.degraded) return '发现凭证,离线验证不可用';
  return c2pa.validated ? `签名有效 · ${c2pa.generator || ''}` : '签名无效';
}
function c2paLines(c2pa) {
  if (!c2pa.present) return ['未在文件中发现 C2PA 凭证(可能已剥离,或未携带)'];
  if (c2pa.degraded) return ['发现 C2PA 凭证,但无法加载验证器(网络受限)。其余检测不受影响。', c2pa.error || ''].filter(Boolean);
  return [c2pa.detail || '', `生成器:${c2pa.generator || '未知'}`, `签名状态:${c2pa.validated ? '有效' : '无效'}`].filter(Boolean);
}

export function renderError(container, message) {
  container.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200 border border-red-300 dark:border-red-800 rounded-xl p-4';
  div.textContent = '❌ ' + message;
  container.appendChild(div);
}
