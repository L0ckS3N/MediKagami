#!/usr/bin/env node
/**
 * 下载 Xenova/bge-small-zh-v1.5 (q8 ONNX) 模型权重到 public/models/bge-small-zh-v1.5/
 * 供浏览器端 WASM 与 Node 本地推理共用（自托管，免国内访问 HuggingFace 阻塞）。
 *
 * 用法：
 *   node scripts/download-vector-model.mjs
 *   HF_ENDPOINT=https://hf-mirror.com node scripts/download-vector-model.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const HF_REPO = 'Xenova/bge-small-zh-v1.5';
const TARGET_DIR = path.join(PROJECT_ROOT, 'public', 'models', 'bge-small-zh-v1.5');

const REQUIRED_FILES = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/model_quantized.onnx',
];

const OPTIONAL_FILES = [
  'special_tokens_map.json',
  'vocab.txt',
];

function getEndpoints() {
  const custom = (process.env.HF_ENDPOINT || '').trim().replace(/\/+$/, '');
  const list = [];
  if (custom) list.push(custom);
  list.push('https://hf-mirror.com');
  list.push('https://huggingface.co');
  return Array.from(new Set(list));
}

async function fetchWithFallback(relPath, endpoints) {
  let lastError;
  for (const base of endpoints) {
    const url = `${base}/${HF_REPO}/resolve/main/${relPath}`;
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(120000),
      });
      if (res.status === 404) {
        return { notFound: true, url };
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) {
        throw new Error('下载内容为空');
      }
      return { buf, url };
    } catch (err) {
      lastError = err;
      console.warn(`  ⚠️ 从 ${base} 拉取 ${relPath} 失败：${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw lastError || new Error(`无法下载 ${relPath}`);
}

async function main() {
  const endpoints = getEndpoints();
  console.log(`\n开始准备端侧向量模型：${HF_REPO} (q8)`);
  console.log(`目标目录：${TARGET_DIR}`);
  console.log(`镜像源顺序：${endpoints.join(' -> ')}\n`);

  fs.mkdirSync(path.join(TARGET_DIR, 'onnx'), { recursive: true });

  const allFiles = [
    ...REQUIRED_FILES.map((file) => ({ file, required: true })),
    ...OPTIONAL_FILES.map((file) => ({ file, required: false })),
  ];

  let totalBytes = 0;

  for (const { file, required } of allFiles) {
    const outPath = path.join(TARGET_DIR, file);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
      const size = fs.statSync(outPath).size;
      totalBytes += size;
      console.log(`  ✓ 已存在 ${file} (${(size / 1024 / 1024).toFixed(2)} MB)`);
      continue;
    }

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const result = await fetchWithFallback(file, endpoints);
    if (result.notFound) {
      if (required) {
        throw new Error(`必需文件不存在：${file}`);
      }
      console.log(`  - 跳过可选文件 ${file} (404)`);
      continue;
    }

    const tmpPath = `${outPath}.tmp`;
    fs.writeFileSync(tmpPath, result.buf);
    fs.renameSync(tmpPath, outPath);
    totalBytes += result.buf.length;
    console.log(
      `  ✓ 下载完成 ${file} (${(result.buf.length / 1024 / 1024).toFixed(2)} MB) <- ${result.url}`
    );
  }

  console.log(
    `\n✅ 模型权重就绪，总大小：${(totalBytes / 1024 / 1024).toFixed(2)} MB\n`
  );
}

main().catch((err) => {
  console.error('\n❌ 下载向量模型失败：', err);
  process.exit(1);
});
