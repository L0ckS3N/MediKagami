import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getHybridRagEngine } from '@/lib/rag-engine';
import {
  LOCAL_VECTOR_BIN_PATH,
  LOCAL_VECTOR_META_PATH,
  LOCAL_VECTOR_MIN_THRESHOLD,
  LOCAL_VECTOR_MODEL_PATH,
} from '@/lib/rag-vector-shared';
import {
  createLocalNodeVectorScorer,
  hasLocalNodeVectorAssets,
  verifyLocalNodeVectorDigest,
} from '@/lib/server/local-node-vector-rag';

const PUBLIC_ROOT = path.resolve(process.cwd(), 'public');

function toDiskPath(publicUrl: string): string {
  return path.join(PUBLIC_ROOT, publicUrl.replace(/^\/+/, ''));
}

describe('服务端本地 Node ONNX 向量推理（bge-small-zh-v1.5 q8）端到端测试', () => {
  it('本地模型权重与预生成向量矩阵就绪，且未携带浏览器端 ORT WASM 运行时', () => {
    expect(hasLocalNodeVectorAssets()).toBe(true);
    expect(
      fs.existsSync(toDiskPath(`${LOCAL_VECTOR_MODEL_PATH}onnx/model_quantized.onnx`))
    ).toBe(true);
    expect(fs.existsSync(toDiskPath(LOCAL_VECTOR_META_PATH))).toBe(true);
    expect(fs.existsSync(toDiskPath(LOCAL_VECTOR_BIN_PATH))).toBe(true);
    expect(fs.existsSync(path.join(PUBLIC_ROOT, 'models', 'ort'))).toBe(false);
  });

  it('预生成向量矩阵与当前 334 条权威知识库指纹一致', () => {
    const rag = getHybridRagEngine();
    expect(verifyLocalNodeVectorDigest(rag.getDocuments())).toBe(true);
  });

  it('真实 Node ONNX 推理召回口语食药冲突并拒引越界噪声查询', async () => {
    const rag = getHybridRagEngine();
    const scorer = createLocalNodeVectorScorer();
    expect(scorer).not.toBeNull();

    // 口语化跨词正样本：与 FDI-001 高度语义相关
    const posRes = await rag.searchHybridAsync('西柚汁能不能和降压药一起吃', {
      topK: 4,
      vectorScorer: scorer,
      vectorSource: 'node-onnx',
      minVectorThreshold: LOCAL_VECTOR_MIN_THRESHOLD,
      candidatePool: 'all',
      timeoutMs: 5000,
    });
    expect(posRes.vectorUsed).toBe(true);
    expect(posRes.vectorSource).toBe('node-onnx');
    expect(posRes.rejectedLowConfidence).toBe(false);
    expect(posRes.hits.some((h) => h.doc.code.includes('FDI-001'))).toBe(true);

    // 越界噪声查询：低于 0.58 阈值必须触发拒引
    const noiseRes = await rag.searchHybridAsync('火星超光速曲率引擎量子材料xyz999', {
      topK: 4,
      vectorScorer: scorer,
      vectorSource: 'node-onnx',
      minVectorThreshold: LOCAL_VECTOR_MIN_THRESHOLD,
      candidatePool: 'all',
      timeoutMs: 5000,
    });
    expect(noiseRes.vectorUsed).toBe(true);
    expect(noiseRes.rejectedLowConfidence).toBe(true);
    expect(noiseRes.hits).toHaveLength(0);
  }, 15000);
});
