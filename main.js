// main.js — 入口:文件输入 → Worker → 渲染
import { renderReport, renderError } from './report.js';

const drop = document.getElementById('drop');
const input = document.getElementById('file');
const progress = document.getElementById('progress');
const fill = document.getElementById('fill');
const result = document.getElementById('result');

const STEPS = { type: '识别文件类型', c2pa: '验证 C2PA 凭证', metadata: '解析元数据', fingerprint: '扫描指纹', verdict: '综合判定' };
const DRAG_CLASSES = ['border-blue-500', 'bg-blue-50', 'dark:bg-blue-950'];

const worker = new Worker('worker.js', { type: 'module' });
worker.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'progress') {
    progress.classList.remove('hidden');
    progress.querySelector('div').textContent = STEPS[msg.step] || msg.step;
    const keys = Object.keys(STEPS);
    const pct = Math.min(90, keys.indexOf(msg.step) / keys.length * 100);
    fill.style.width = Math.max(5, pct) + '%';
  } else if (msg.type === 'result') {
    progress.classList.add('hidden');
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (msg.result.error === 'unsupported') renderError(result, '不支持的文件类型。支持 JPG / PNG / WebP / MP4 / MP3 / WAV。');
    else renderReport(result, msg.result);
  } else if (msg.type === 'error') {
    progress.classList.add('hidden');
    renderError(result, '检测失败:' + msg.message);
  }
};

function handleFile(file) {
  if (!file) return;
  result.innerHTML = '';
  progress.classList.remove('hidden');
  fill.style.width = '5%';
  file.arrayBuffer().then(buf => worker.postMessage({ buffer: buf }));
}

drop.addEventListener('click', () => input.click());
input.addEventListener('change', () => handleFile(input.files[0]));
['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add(...DRAG_CLASSES); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove(...DRAG_CLASSES); }));
drop.addEventListener('drop', (e) => handleFile(e.dataTransfer.files[0]));
