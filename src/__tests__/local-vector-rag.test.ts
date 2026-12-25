import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canAutoDownloadVectorModel,
  clearBrowserVectorCache,
  DISMISS_VECTOR_PROMPT_KEY,
  getBrowserVectorState,
  preloadBrowserVectorModel,
  resetBrowserVectorStateForTests,
  safeSessionStorageGet,
  safeSessionStorageRemove,
  safeSessionStorageSet,
  SKIP_VECTOR_AUTOWARM_KEY,
} from '@/lib/browser/local-vector-rag';
import { getHybridRagEngine } from '@/lib/rag-engine';
import {
  buildVersionedRagAssetUrl,
  computeRagCorpusDigest,
  createVectorScorerFromHints,
  extractTopVectorHints,
  LOCAL_VECTOR_BIN_PATH,
  LOCAL_VECTOR_CORPUS_DIGEST,
  LOCAL_VECTOR_META_PATH,
  LOCAL_VECTOR_MIN_THRESHOLD,
  LOCAL_VECTOR_MODEL_DIMS,
  LOCAL_VECTOR_MODEL_PATH,
  LOCAL_VECTOR_ORT_MJS_PATH,
  LOCAL_VECTOR_ORT_WASM_PATH,
  scoreQueryAgainstMatrix,
  type RagVectorMatrixMeta,
} from '@/lib/rag-vector-shared';
import nextConfig from '../../next.config';

const PUBLIC_ROOT = path.resolve(process.cwd(), 'public');

function toDiskPath(publicUrl: string): string {
  return path.join(PUBLIC_ROOT, publicUrl.replace(/^\/+/, ''));
}

describe('端侧小向量模型（bge-small-zh-v1.5 q8）离线资产与融合校验', () => {
  it('自托管模型权重、ORT WASM 运行时与预生成向量矩阵均就绪', () => {
    const modelFile = toDiskPath(`${LOCAL_VECTOR_MODEL_PATH}onnx/model_quantized.onnx`);
    const ortMjs = toDiskPath(LOCAL_VECTOR_ORT_MJS_PATH);
    const ortWasm = toDiskPath(LOCAL_VECTOR_ORT_WASM_PATH);
    const metaFile = toDiskPath(LOCAL_VECTOR_META_PATH);
    const binFile = toDiskPath(LOCAL_VECTOR_BIN_PATH);

    expect(fs.existsSync(modelFile)).toBe(true);
    expect(fs.statSync(modelFile).size).toBeGreaterThan(20 * 1024 * 1024);
    expect(fs.existsSync(ortMjs)).toBe(true);
    expect(fs.existsSync(ortWasm)).toBe(true);
    expect(fs.statSync(ortWasm).size).toBeGreaterThan(10 * 1024 * 1024);
    expect(fs.existsSync(metaFile)).toBe(true);
    expect(fs.existsSync(binFile)).toBe(true);
  });

  it('预生成向量矩阵与当前 395 条权威知识库指纹完全一致', () => {
    const rag = getHybridRagEngine();
    const docs = rag.getDocuments();
    const meta = JSON.parse(
      fs.readFileSync(toDiskPath(LOCAL_VECTOR_META_PATH), 'utf8')
    ) as RagVectorMatrixMeta;
    const raw = fs.readFileSync(toDiskPath(LOCAL_VECTOR_BIN_PATH));
    const matrix = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);

    expect(meta.docCount).toBe(docs.length);
    expect(meta.dims).toBe(LOCAL_VECTOR_MODEL_DIMS);
    expect(meta.docIds).toHaveLength(docs.length);
    expect(matrix.length).toBe(docs.length * LOCAL_VECTOR_MODEL_DIMS);
    expect(meta.corpusDigest).toBe(computeRagCorpusDigest(docs));
  });

  it('scoreQueryAgainstMatrix + extractTopVectorHints + createVectorScorerFromHints 完整闭环且拦截伪造 ID', async () => {
    const rag = getHybridRagEngine();
    const docs = rag.getDocuments();
    const meta = JSON.parse(
      fs.readFileSync(toDiskPath(LOCAL_VECTOR_META_PATH), 'utf8')
    ) as RagVectorMatrixMeta;
    const raw = fs.readFileSync(toDiskPath(LOCAL_VECTOR_BIN_PATH));
    const matrix = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);

    // 取某条文档自身向量作查询，应以接近 1.0 的余弦相似度命中自身
    const targetIdx = docs.findIndex((d) => d.code.includes('FDI-001'));
    expect(targetIdx).toBeGreaterThanOrEqual(0);
    const targetDoc = docs[targetIdx];
    const selfVec = matrix.slice(
      targetIdx * meta.dims,
      (targetIdx + 1) * meta.dims
    );

    const scores = scoreQueryAgainstMatrix(selfVec, matrix, meta);
    expect(scores.get(targetDoc.id)).toBeGreaterThan(0.99);

    const hints = extractTopVectorHints(scores, {
      topK: 5,
      minThreshold: LOCAL_VECTOR_MIN_THRESHOLD,
    });
    expect(hints[0]?.id).toBe(targetDoc.id);

    // 注入伪造 ID 与异常分值，服务端必须忽略伪造 ID 仅对真实语料打分
    const scorer = createVectorScorerFromHints([
      ...hints,
      { id: 'fake-injected-doc', score: 0.9999 },
      { id: targetDoc.id, score: 5.0 },
    ]);
    expect(scorer).not.toBeNull();

    const hybridRes = await rag.searchHybridAsync('水果饮品与降压药', {
      topK: 3,
      vectorScorer: scorer,
      vectorSource: 'browser-onnx',
      minVectorThreshold: LOCAL_VECTOR_MIN_THRESHOLD,
      candidatePool: 'all',
      timeoutMs: 200,
    });

    expect(hybridRes.vectorUsed).toBe(true);
    expect(hybridRes.vectorSource).toBe('browser-onnx');
    expect(hybridRes.hits.some((h) => h.doc.id === targetDoc.id)).toBe(true);
    expect(hybridRes.hits.some((h) => h.doc.id === 'fake-injected-doc')).toBe(false);
    expect(hybridRes.hits.find((h) => h.doc.id === targetDoc.id)?.vectorScore).toBe(1);
  });

  it('next.config.ts 为 /models 和 /rag 配置 1 年 immutable 强缓存响应头', async () => {
    const headers = await nextConfig.headers?.();
    expect(headers).toBeDefined();
    const modelsRule = headers?.find((h) => h.source === '/models/:path*');
    const ragRule = headers?.find((h) => h.source === '/rag/:path*');

    expect(modelsRule?.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('immutable'))).toBe(true);
    expect(ragRule?.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('immutable'))).toBe(true);
  });

  it('按需懒加载守卫：省流模式、2G 网络或手动清除缓存后跳过自动下载', () => {
    expect(canAutoDownloadVectorModel({})).toBe(true);
    expect(canAutoDownloadVectorModel({ effectiveType: '4g', saveData: false })).toBe(true);
    expect(canAutoDownloadVectorModel({ saveData: true })).toBe(false);
    expect(canAutoDownloadVectorModel({ effectiveType: '2g' })).toBe(false);
    expect(canAutoDownloadVectorModel({ effectiveType: 'slow-2g' })).toBe(false);
    expect(canAutoDownloadVectorModel({ skipSessionFlag: true })).toBe(false);
  });

  it('P1-3: createVectorScorerFromHints 过滤不存在 ID 与低阈值分数，过滤为空返回 null 不阻断回退', () => {
    const rag = getHybridRagEngine();
    const validIds = rag.getDocumentIdSet();

    expect(
      createVectorScorerFromHints(
        [
          { id: 'non-existent-doc-id', score: 1.0 },
          { id: 'add-白砂糖', score: LOCAL_VECTOR_MIN_THRESHOLD - 0.05 },
        ],
        { validDocIds: validIds, minThreshold: LOCAL_VECTOR_MIN_THRESHOLD }
      )
    ).toBeNull();
  });

  it('P1-3: 伪造 clientVectorHints (add-三聚氰胺, score=1.0) 无法污染纯噪声或无关查询结果', async () => {
    const rag = getHybridRagEngine();
    const forgedScorer = createVectorScorerFromHints(
      [{ id: 'add-三聚氰胺', score: 1.0 }],
      { validDocIds: rag.getDocumentIdSet(), minThreshold: LOCAL_VECTOR_MIN_THRESHOLD }
    );
    expect(forgedScorer).not.toBeNull();

    const noiseRes = await rag.searchHybridAsync('火星超光速曲率引擎量子材料xyz999', {
      topK: 4,
      vectorScorer: forgedScorer,
      vectorSource: 'browser-onnx',
      minVectorThreshold: LOCAL_VECTOR_MIN_THRESHOLD,
      candidatePool: 'all',
      timeoutMs: 200,
    });
    expect(noiseRes.rejectedLowConfidence).toBe(true);
    expect(noiseRes.hits).toHaveLength(0);
    expect(noiseRes.vectorUsed).toBe(false);

    const oatRes = await rag.searchHybridAsync('纯燕麦奶', {
      topK: 4,
      vectorScorer: forgedScorer,
      vectorSource: 'browser-onnx',
      minVectorThreshold: LOCAL_VECTOR_MIN_THRESHOLD,
      candidatePool: 'all',
      timeoutMs: 200,
    });
    expect(oatRes.hits.some((h) => h.doc.id === 'add-三聚氰胺')).toBe(false);
    expect(oatRes.vectorUsed).toBe(false);
  });

  it('P1-3: 离线向量清单指纹与当前语料完全一致，URL 带 ?v= 版本参数且 next.config.ts 区分版本化与无版本缓存头', async () => {
    const rag = getHybridRagEngine();
    const expectedDigest = computeRagCorpusDigest(rag.getDocuments());
    const meta = JSON.parse(
      fs.readFileSync(toDiskPath(LOCAL_VECTOR_META_PATH), 'utf8')
    ) as RagVectorMatrixMeta;

    expect(LOCAL_VECTOR_CORPUS_DIGEST).toBe(expectedDigest);
    expect(meta.corpusDigest).toBe(LOCAL_VECTOR_CORPUS_DIGEST);
    expect(buildVersionedRagAssetUrl(LOCAL_VECTOR_META_PATH)).toBe(
      `${LOCAL_VECTOR_META_PATH}?v=${LOCAL_VECTOR_CORPUS_DIGEST}`
    );

    const headers = await nextConfig.headers?.();
    const ragRules = (headers ?? []).filter((h) => h.source === '/rag/:path*');
    const versionedRule = ragRules.find((r) =>
      r.has?.some((cond) => cond.type === 'query' && cond.key === 'v')
    );
    const unversionedRule = ragRules.find((r) =>
      r.missing?.some((cond) => cond.type === 'query' && cond.key === 'v')
    );
    expect(
      versionedRule?.headers.some(
        (h) => h.key === 'Cache-Control' && h.value.includes('immutable')
      )
    ).toBe(true);
    expect(
      unversionedRule?.headers.some(
        (h) =>
          h.key === 'Cache-Control' &&
          !h.value.includes('immutable') &&
          h.value.includes('must-revalidate')
      )
    ).toBe(true);
  });
});

describe('P2-1: 端侧 WASM 向量 RAG 健壮性（防 loading 死锁、离线拦截、清缓存防重弹、安全存储）', () => {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    resetBrowserVectorStateForTests();
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      // @ts-expect-error restore undefined window in Node test env
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
    vi.restoreAllMocks();
  });

  it('canAutoDownloadVectorModel 在离线 (online: false) 时禁止自动下载', () => {
    expect(canAutoDownloadVectorModel({ online: false })).toBe(false);
    expect(canAutoDownloadVectorModel({ online: true, saveData: false })).toBe(true);
  });

  it('sessionStorage 抛出 SecurityError 时安全读写封装绝不崩溃页面', () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    // @ts-expect-error minimal mock window for node vitest environment
    globalThis.window = { sessionStorage: throwingStorage };

    expect(() => safeSessionStorageGet('k')).not.toThrow();
    expect(safeSessionStorageGet('k')).toBeNull();
    expect(() => safeSessionStorageSet('k', '1')).not.toThrow();
    expect(() => safeSessionStorageRemove('k')).not.toThrow();
  });

  it('矩阵加载失败时 preloadBrowserVectorModel 转入 error 而非死锁 loading，clearBrowserVectorCache 同步写 DISMISS 键', async () => {
    const backing = new Map<string, string>();
    globalThis.window = {
      location: { origin: 'http://localhost:3000' },
      sessionStorage: {
        getItem: (k: string) => backing.get(k) ?? null,
        setItem: (k: string, v: string) => {
          backing.set(k, v);
        },
        removeItem: (k: string) => {
          backing.delete(k);
        },
      },
    } as unknown as Window & typeof globalThis;

    globalThis.fetch = vi.fn(() =>
      Promise.resolve(new Response('Not Found', { status: 500 }))
    ) as typeof fetch;

    const ok = await preloadBrowserVectorModel();
    expect(ok).toBe(false);
    expect(getBrowserVectorState().status).toBe('error');

    await clearBrowserVectorCache();
    expect(getBrowserVectorState().status).toBe('idle');
    expect(getBrowserVectorState().isCached).toBe(false);
    expect(backing.get(SKIP_VECTOR_AUTOWARM_KEY)).toBe('1');
    expect(backing.get(DISMISS_VECTOR_PROMPT_KEY)).toBe('1');
  });
});
