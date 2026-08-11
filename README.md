# provenance-check

纯浏览器 AI 内容水印 / 凭证检测工具。上传图片、视频或音频,检测文件是否携带 C2PA 凭证、元数据指纹与厂商残留痕迹,输出四级综合判定。

## 使用

```bash
cd provenance-check
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000
```

直接双击 `index.html` 也可运行(部分浏览器对 ES Module Worker 有限制,推荐 http 方式)。

## 检测能力

- C2PA 凭证:轻量探测 + 官方 wasm 深度解析(验签、生成器、编辑链),凭证缺失时不加载 wasm
- 元数据取证:EXIF / XMP / MP4 标签 / ID3
- 厂商指纹:Midjourney、OpenAI、Stable Diffusion、Google、国产厂商特征库
- 综合判定:确定 / 高度疑似 / 存疑 / 无法判定(含凭证异常特殊态)
- 样式:Tailwind CSS(Play CDN 运行时编译,零构建)

## 隐私

所有检测在浏览器本地完成,文件不上传。

## 局限

- SynthID 图像/音频水印无法本地检测(检测器未公开),提供 Google 官方验证引导
- 未检测到痕迹不代表内容不是 AI 生成
- 检测需联网的场景:页面样式来自 Tailwind Play CDN(加载失败时页面无样式但功能可用);仅当文件含 C2PA 凭证时,从 CDN 加载官方验证器(失败自动降级)

## 开发与测试

零构建:原生 ES Modules,无依赖。测试:开发机运行 `node tests/run.mjs`;浏览器打开 `tests.html` 查看同一份断言。
