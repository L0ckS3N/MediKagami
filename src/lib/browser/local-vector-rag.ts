'use client';

import { resolveStaticAssetCandidates } from '@/lib/media';
import {
  buildVersionedRagAssetUrl,
  extractTopVectorHints,
  LOCAL_VECTOR_BIN_PATH,
  LOCAL_VECTOR_CORPUS_DIGEST,
  LOCAL_VECTOR_MAX_HINTS,
  LOCAL_VECTOR_META_PATH,
  LOCAL_VECTOR_MIN_THRESHOLD,
  LOCAL_VECTOR_MODEL_DTYPE,
  LOCAL_VECTOR_MODEL_ID,
  LOCAL_VECTOR_MODEL_PATH,
  LOCAL_VECTOR_MODEL_POOLING,
  LOCAL_VECTOR_ORT_MJS_PATH,
  LOCAL_VECTOR_ORT_WASM_PATH,
  LOCAL_VECTOR_QUERY_PREFIX,
  LOCAL_VECTOR_TOTAL_CACHE_APPROX_MB,
  scoreQueryAgainstMatrix,
  type ClientVectorHint,
  type RagVectorMatrixMeta,
} from '@/lib/rag-vector-shared';

export type BrowserVectorStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'error'
  | 'unsupported';

export type BrowserVectorCacheBackend = 'cache-api+http' | 'http-only' | 'memory';

export interface BrowserVectorState {
  status: BrowserVectorStatus;
  progress: number; // 0-100
  isCached: boolean;
  cacheBackend: BrowserVectorCacheBackend;
  modelId: string;
  approxCacheMb: number;
  lastQueryMs: number | null;
  errorMessage: string | null;
}

const TRANSFORMERS_CACHE_NAME = 'transformers-cache';
const RAG_MATRIX_CACHE_NAME = 'medikagami-rag-cache-v1';
const MAX_QUERY_EMBEDDING_CACHE = 64;
export const SKIP_VECTOR_AUTOWARM_KEY = 'medikagami_skip_vec_autowarm';
export const DISMISS_VECTOR_PROMPT_KEY = 'medikagami_dismiss_vec_prompt';

interface NetworkInfoLike {
  saveData?: boolean;
  effectiveType?: string;
}

export function safeSessionStorageGet(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSessionStorageSet(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // 严格隐私模式或受限 WebView 禁用 sessionStorage 时静默降级
  }
}

export function safeSessionStorageRemove(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore storage access errors
  }
}

export function canAutoDownloadVectorModel(options?: {
  saveData?: boolean;
  effectiveType?: string;
  skipSessionFlag?: boolean;
  online?: boolean;
}): boolean {
  if (options?.online === false) return false;
  if (options?.skipSessionFlag) return false;
  if (options?.saveData) return false;
  if (options?.effectiveType === 'slow-2g' || options?.effectiveType === '2g') {
    return false;
  }
  return true;
}

function readBrowserAutoDownloadAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  const skipSessionFlag =
    safeSessionStorageGet(SKIP_VECTOR_AUTOWARM_KEY) === '1';
  const nav = navigator as Navigator & { connection?: NetworkInfoLike };
  return canAutoDownloadVectorModel({
    online: nav.onLine,
    saveData: nav.connection?.saveData,
    effectiveType: nav.connection?.effectiveType,
    skipSessionFlag,
  });
}

type FeatureExtractorFn = ((
  input: string,
  options: { pooling: 'cls' | 'mean'; normalize: boolean }
) => Promise<{ data: Float32Array }>) & {
  dispose?: () => Promise<void>;
};

let state: BrowserVectorState = {
  status: 'idle',
  progress: 0,
  isCached: false,
  cacheBackend: 'http-only',
  modelId: LOCAL_VECTOR_MODEL_ID,
  approxCacheMb: LOCAL_VECTOR_TOTAL_CACHE_APPROX_MB,
  lastQueryMs: null,
  errorMessage: null,
};

const listeners = new Set<() => void>();
let runtimeAssetBaseUrl = '';
let sessionEpoch = 0;

/**
 * 接收运行时 ASSET_BASE_URL，使端侧离线向量矩阵与模型权重支持远端 CDN 分流 + 本地自动兜底
 */
export function setBrowserVectorAssetBaseUrl(baseUrl?: string | null): void {
  runtimeAssetBaseUrl = (baseUrl ?? '').trim();
}
let extractorPromise: Promise<FeatureExtractorFn> | null = null;
let loadedExtractor: FeatureExtractorFn | null = null;
let matrixPromise: Promise<{ meta: RagVectorMatrixMeta; matrix: Float32Array }> | null =
  null;
let loadedMatrix: { meta: RagVectorMatrixMeta; matrix: Float32Array } | null = null;
const queryEmbeddingLru = new Map<string, Float32Array>();

class StaleSessionError extends Error {
  constructor() {
    super('Browser vector session invalidated by cache clear');
    this.name = 'StaleSessionError';
  }
}

function emitState(patch: Partial<BrowserVectorState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) {
    listener();
  }
}

export function getBrowserVectorState(): BrowserVectorState {
  return state;
}

export function subscribeBrowserVectorState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function hasCacheApi(): boolean {
  return typeof window !== 'undefined' && typeof window.caches !== 'undefined';
}

export function hasBrowserWasmSupport(): boolean {
  return typeof window !== 'undefined' && typeof WebAssembly !== 'undefined';
}

/**
 * 探测当前浏览器是否已缓存 bge-small-zh-v1.5 (q8) 权重（不触发任何网络下载）
 */
export async function checkBrowserVectorCached(): Promise<boolean> {
  const opEpoch = sessionEpoch;
  const cacheBackend: BrowserVectorCacheBackend = hasCacheApi()
    ? 'cache-api+http'
    : 'http-only';

  if (!hasCacheApi()) {
    if (opEpoch === sessionEpoch) {
      emitState({ cacheBackend });
    }
    return false;
  }

  try {
    const cache = await window.caches.open(TRANSFORMERS_CACHE_NAME);
    const modelUrl = `${LOCAL_VECTOR_MODEL_PATH}onnx/model_quantized.onnx`;
    const match =
      (await cache.match(modelUrl)) ||
      (await cache.match(`${window.location.origin}${modelUrl}`));
    const isCached = Boolean(match);
    if (opEpoch === sessionEpoch) {
      emitState({ isCached, cacheBackend });
    }
    return isCached;
  } catch {
    if (opEpoch === sessionEpoch) {
      emitState({ cacheBackend: 'http-only' });
    }
    return false;
  }
}

async function evictStaleRagMatrixCache(keepUrls: Set<string>): Promise<void> {
  if (!hasCacheApi()) return;
  try {
    const cache = await window.caches.open(RAG_MATRIX_CACHE_NAME);
    const keys = await cache.keys();
    await Promise.all(
      keys
        .filter((req) => {
          const urlPath = new URL(req.url, window.location.origin);
          const relWithSearch = `${urlPath.pathname}${urlPath.search}`;
          return !keepUrls.has(relWithSearch) && !keepUrls.has(req.url);
        })
        .map((req) => cache.delete(req))
    );
  } catch {
    // ignore cache cleanup failures
  }
}

async function fetchWithRagCache(
  url: string,
  options?: { bypassCache?: boolean }
): Promise<Response> {
  const bypassCache = Boolean(options?.bypassCache);
  if (hasCacheApi()) {
    try {
      const cache = await window.caches.open(RAG_MATRIX_CACHE_NAME);
      if (!bypassCache) {
        const cached = await cache.match(url);
        if (cached && cached.ok) {
          return cached;
        }
      } else {
        await cache.delete(url).catch(() => {});
      }
      const fresh = await fetch(url, {
        cache: bypassCache ? 'no-store' : 'force-cache',
      });
      if (fresh.ok) {
        try {
          await cache.put(url, fresh.clone());
        } catch {
          // 配额不足时静默降级为 HTTP 磁盘缓存
        }
      }
      return fresh;
    } catch {
      // Cache API 不可用时走普通 HTTP 缓存
    }
  }
  return fetch(url, { cache: bypassCache ? 'no-store' : 'force-cache' });
}

async function fetchStaticCandidatesWithRagCache(
  relativePath: string,
  digest: string,
  options?: { bypassCache?: boolean }
): Promise<{ response: Response; resolvedUrl: string }> {
  const candidates = resolveStaticAssetCandidates(
    relativePath,
    runtimeAssetBaseUrl || undefined
  ).map((baseUrl) => buildVersionedRagAssetUrl(baseUrl, digest));

  let lastResponse: Response | null = null;
  for (const url of candidates) {
    try {
      const res = await fetchWithRagCache(url, options);
      if (res.ok) {
        return { response: res, resolvedUrl: url };
      }
      lastResponse = res;
    } catch {
      // 远端 CDN 不可达时自动无感回退至本地 /rag 静态副本
    }
  }
  if (lastResponse) {
    return { response: lastResponse, resolvedUrl: candidates[candidates.length - 1] ?? relativePath };
  }
  throw new Error('无法加载离线向量矩阵文件');
}

async function loadRagMatrix(): Promise<{
  meta: RagVectorMatrixMeta;
  matrix: Float32Array;
}> {
  if (loadedMatrix) return loadedMatrix;
  if (matrixPromise) return matrixPromise;

  const opEpoch = sessionEpoch;

  const fetchAndValidate = async (bypassCache: boolean) => {
    const [metaFetch, binFetch] = await Promise.all([
      fetchStaticCandidatesWithRagCache(
        LOCAL_VECTOR_META_PATH,
        LOCAL_VECTOR_CORPUS_DIGEST,
        { bypassCache }
      ),
      fetchStaticCandidatesWithRagCache(
        LOCAL_VECTOR_BIN_PATH,
        LOCAL_VECTOR_CORPUS_DIGEST,
        { bypassCache }
      ),
    ]);
    if (!metaFetch.response.ok || !binFetch.response.ok) {
      throw new Error('无法加载离线向量矩阵文件');
    }
    const meta = (await metaFetch.response.json()) as RagVectorMatrixMeta;
    const buffer = await binFetch.response.arrayBuffer();
    const matrix = new Float32Array(buffer);
    const validShape =
      Array.isArray(meta.docIds) &&
      meta.docIds.length === meta.docCount &&
      matrix.length === meta.docCount * meta.dims;
    const digestMatches = meta.corpusDigest === LOCAL_VECTOR_CORPUS_DIGEST;
    return {
      meta,
      matrix,
      validShape,
      digestMatches,
      resolvedMetaUrl: metaFetch.resolvedUrl,
      resolvedBinUrl: binFetch.resolvedUrl,
    };
  };

  const pending = (async () => {
    let loaded = await fetchAndValidate(false);
    if (opEpoch !== sessionEpoch) throw new StaleSessionError();

    // 若缓存或旧部署返回的向量指纹/维度不匹配当前语料版本，自动淘汰旧缓存并强制刷新一次
    if (!loaded.validShape || !loaded.digestMatches) {
      if (hasCacheApi()) {
        await window.caches.delete(RAG_MATRIX_CACHE_NAME).catch(() => {});
      }
      if (opEpoch !== sessionEpoch) throw new StaleSessionError();
      loaded = await fetchAndValidate(true);
    }
    if (opEpoch !== sessionEpoch) throw new StaleSessionError();

    if (!loaded.validShape) {
      throw new Error('离线向量矩阵维度与元数据不一致');
    }
    if (!loaded.digestMatches) {
      throw new Error(
        `离线向量语料指纹不匹配（期望 ${LOCAL_VECTOR_CORPUS_DIGEST}，实际 ${loaded.meta.corpusDigest}）`
      );
    }
    void evictStaleRagMatrixCache(
      new Set([loaded.resolvedMetaUrl, loaded.resolvedBinUrl])
    );
    loadedMatrix = { meta: loaded.meta, matrix: loaded.matrix };
    return loadedMatrix;
  })();

  matrixPromise = pending;

  try {
    return await pending;
  } catch (err) {
    if (matrixPromise === pending) {
      matrixPromise = null;
    }
    throw err;
  }
}

async function loadExtractor(): Promise<FeatureExtractorFn> {
  if (loadedExtractor) return loadedExtractor;
  if (extractorPromise) return extractorPromise;

  if (!hasBrowserWasmSupport()) {
    emitState({
      status: 'unsupported',
      errorMessage: '当前浏览器不支持 WebAssembly，已自动使用词法检索',
    });
    throw new Error('WebAssembly is not supported');
  }

  const opEpoch = sessionEpoch;
  const useCache = hasCacheApi();
  emitState({
    status: 'loading',
    progress: Math.max(state.progress, 5),
    cacheBackend: useCache ? 'cache-api+http' : 'http-only',
    errorMessage: null,
  });

  const pending = (async () => {
    const { env, pipeline } = await import('@huggingface/transformers');
    if (opEpoch !== sessionEpoch) throw new StaleSessionError();

    // 100% 自托管 + 禁止访问 HuggingFace / jsDelivr 外网 CDN，适配国内校园网与 5G
    env.allowLocalModels = true;
    env.allowRemoteModels = false;
    env.localModelPath = '/models/';
    env.useBrowserCache = useCache;
    env.useWasmCache = useCache;

    const wasmEnv = env.backends?.onnx?.wasm;
    if (wasmEnv) {
      // 单线程 SIMD WASM 无需 COOP/COEP 响应头，不破坏外部 CDN 图片加载，兼容性最优
      wasmEnv.numThreads = 1;
      wasmEnv.wasmPaths = {
        mjs: LOCAL_VECTOR_ORT_MJS_PATH,
        wasm: LOCAL_VECTOR_ORT_WASM_PATH,
      };
    }

    const fileProgress = new Map<string, number>();

    const pipe = await pipeline('feature-extraction', LOCAL_VECTOR_MODEL_ID, {
      device: 'wasm',
      dtype: LOCAL_VECTOR_MODEL_DTYPE,
      progress_callback: (info: {
        status?: string;
        file?: string;
        progress?: number;
      }) => {
        if (opEpoch !== sessionEpoch) return;
        if (typeof info.progress === 'number' && info.file) {
          fileProgress.set(info.file, Math.min(100, Math.max(0, info.progress)));
          const values = Array.from(fileProgress.values());
          const avg =
            values.reduce((acc, v) => acc + v, 0) / Math.max(values.length, 1);
          emitState({ progress: Math.max(10, Math.min(95, Math.round(avg))) });
        } else if (info.status === 'done') {
          emitState({ progress: Math.max(state.progress, 92) });
        }
      },
    });

    const fn = pipe as unknown as FeatureExtractorFn;
    if (opEpoch !== sessionEpoch) {
      await fn.dispose?.().catch(() => {});
      throw new StaleSessionError();
    }

    loadedExtractor = fn;
    return fn;
  })();

  extractorPromise = pending;

  try {
    return await pending;
  } catch (err) {
    if (extractorPromise === pending) {
      extractorPromise = null;
    }
    if (opEpoch === sessionEpoch && !(err instanceof StaleSessionError)) {
      emitState({
        status: 'error',
        errorMessage:
          err instanceof Error ? err.message : '端侧向量模型加载失败，已自动降级词法检索',
      });
    }
    throw err;
  }
}

/**
 * 预加载端侧向量模型与离线文档向量矩阵（幂等，已缓存时零网络下载直接就绪）
 */
export async function preloadBrowserVectorModel(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (state.status === 'ready' && loadedExtractor && loadedMatrix) {
    return true;
  }
  if (!hasBrowserWasmSupport()) {
    emitState({
      status: 'unsupported',
      errorMessage: '当前浏览器不支持 WebAssembly，已自动使用词法检索',
    });
    return false;
  }

  const opEpoch = sessionEpoch;
  try {
    await Promise.all([loadRagMatrix(), loadExtractor()]);
    if (opEpoch !== sessionEpoch) return false;
    emitState({
      status: 'ready',
      progress: 100,
      isCached: hasCacheApi() ? true : state.isCached,
      errorMessage: null,
    });
    return true;
  } catch (err) {
    // 防止 loadExtractor() 成功而 loadRagMatrix() 失败时状态永久死锁在 'loading'
    if (
      opEpoch === sessionEpoch &&
      !(err instanceof StaleSessionError) &&
      state.status !== 'unsupported'
    ) {
      emitState({
        status: 'error',
        errorMessage:
          err instanceof Error
            ? err.message
            : '端侧向量模型或离线矩阵加载失败，已自动降级词法检索',
      });
    }
    return false;
  }
}

/**
 * 清理浏览器本地缓存的模型权重与离线向量矩阵（含释放 ONNX 会话与作废在途加载）
 */
export async function clearBrowserVectorCache(): Promise<void> {
  sessionEpoch += 1;

  const prevExtractor = loadedExtractor;
  loadedExtractor = null;
  extractorPromise = null;
  loadedMatrix = null;
  matrixPromise = null;
  queryEmbeddingLru.clear();

  // 清除缓存后同步标记本次会话不自动重下也不再立刻重弹催下载卡片
  safeSessionStorageSet(SKIP_VECTOR_AUTOWARM_KEY, '1');
  safeSessionStorageSet(DISMISS_VECTOR_PROMPT_KEY, '1');

  if (prevExtractor?.dispose) {
    try {
      await prevExtractor.dispose();
    } catch {
      // ignore dispose errors
    }
  }

  if (hasCacheApi()) {
    try {
      await Promise.all([
        window.caches.delete(TRANSFORMERS_CACHE_NAME),
        window.caches.delete(RAG_MATRIX_CACHE_NAME),
      ]);
    } catch {
      // ignore delete errors
    }
  }

  emitState({
    status: 'idle',
    progress: 0,
    isCached: false,
    lastQueryMs: null,
    errorMessage: null,
  });
}

/**
 * 按需后台预热（非阻塞）：
 * - mode = 'if-cached'：仅在浏览器已缓存权重时静默载入内存（0 网络下载）
 * - mode = 'download'：未缓存且在线、非省流/2G/手动禁用时，在后台首次下载并持久化缓存
 */
export function triggerBrowserVectorWarmup(mode: 'download' | 'if-cached'): void {
  if (typeof window === 'undefined' || !hasBrowserWasmSupport()) return;
  if (state.status === 'ready' || state.status === 'loading') return;

  const opEpoch = sessionEpoch;
  void (async () => {
    const cached = state.isCached || (await checkBrowserVectorCached());
    if (opEpoch !== sessionEpoch) return;
    if (cached) {
      void preloadBrowserVectorModel();
      return;
    }
    if (mode !== 'download') return;
    if (!readBrowserAutoDownloadAllowed()) return;
    void preloadBrowserVectorModel();
  })();
}

function getCachedQueryEmbedding(key: string): Float32Array | undefined {
  const vec = queryEmbeddingLru.get(key);
  if (!vec) return undefined;
  queryEmbeddingLru.delete(key);
  queryEmbeddingLru.set(key, vec);
  return vec;
}

function setCachedQueryEmbedding(key: string, vec: Float32Array): void {
  if (queryEmbeddingLru.has(key)) {
    queryEmbeddingLru.delete(key);
  }
  queryEmbeddingLru.set(key, vec);
  while (queryEmbeddingLru.size > MAX_QUERY_EMBEDDING_CACHE) {
    const oldest = queryEmbeddingLru.keys().next().value;
    if (oldest === undefined) break;
    queryEmbeddingLru.delete(oldest);
  }
}

/**
 * 在浏览器端对单条 query 编码并与预生成离线向量全量匹配，返回 Top-K 高置信 hints。
 * 设计为非阻塞：若模型未就绪或超出 timeoutMs，立刻返回 null，不拖慢服务端词法/MCP 主链路。
 */
export async function scoreQueryWithBrowserVector(
  query: string,
  options?: {
    timeoutMs?: number;
    minThreshold?: number;
    topK?: number;
    onlyIfReady?: boolean;
    autoTriggerLoad?: 'download' | 'if-cached';
  }
): Promise<{ hints: ClientVectorHint[]; elapsedMs: number } | null> {
  const cleaned = query.trim().slice(0, 256);
  if (!cleaned || typeof window === 'undefined') return null;

  if (options?.onlyIfReady && (state.status !== 'ready' || !loadedExtractor || !loadedMatrix)) {
    if (options.autoTriggerLoad) {
      triggerBrowserVectorWarmup(options.autoTriggerLoad);
    }
    return null;
  }

  const opEpoch = sessionEpoch;
  const timeoutMs = options?.timeoutMs ?? 900;
  const minThreshold = options?.minThreshold ?? LOCAL_VECTOR_MIN_THRESHOLD;
  const topK = options?.topK ?? LOCAL_VECTOR_MAX_HINTS;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const t0 = performance.now();

  try {
    const work = (async () => {
      const [matrixBundle, extractor] = await Promise.all([
        loadRagMatrix(),
        loadExtractor(),
      ]);
      if (opEpoch !== sessionEpoch) return null;

      if (state.status !== 'ready') {
        emitState({
          status: 'ready',
          progress: 100,
          isCached: hasCacheApi() ? true : state.isCached,
          errorMessage: null,
        });
      }

      let qVec = getCachedQueryEmbedding(cleaned);
      if (!qVec) {
        const out = await extractor(`${LOCAL_VECTOR_QUERY_PREFIX}${cleaned}`, {
          pooling: LOCAL_VECTOR_MODEL_POOLING,
          normalize: true,
        });
        if (opEpoch !== sessionEpoch) return null;
        qVec = new Float32Array(out.data);
        setCachedQueryEmbedding(cleaned, qVec);
      }

      const scores = scoreQueryAgainstMatrix(qVec, matrixBundle.matrix, matrixBundle.meta);
      const hints = extractTopVectorHints(scores, { topK, minThreshold });
      const elapsedMs = Number((performance.now() - t0).toFixed(1));
      if (opEpoch === sessionEpoch) {
        emitState({ lastQueryMs: elapsedMs });
      }
      return { hints, elapsedMs };
    })();

    // 挂载 .catch() 彻底防止 timeout 先行返回后 work 延迟 reject 触发 UnhandledRejection
    const safeWork = work.catch((err) => {
      if (
        opEpoch === sessionEpoch &&
        !(err instanceof StaleSessionError) &&
        state.status === 'loading'
      ) {
        emitState({
          status: 'error',
          errorMessage:
            err instanceof Error
              ? err.message
              : '端侧向量检索失败，已自动降级词法检索',
        });
      }
      return null;
    });

    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });

    return await Promise.race([safeWork, timeout]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * 仅用于单元测试重置模块状态
 */
export function resetBrowserVectorStateForTests(): void {
  sessionEpoch += 1;
  loadedExtractor = null;
  extractorPromise = null;
  loadedMatrix = null;
  matrixPromise = null;
  queryEmbeddingLru.clear();
  state = {
    status: 'idle',
    progress: 0,
    isCached: false,
    cacheBackend: 'http-only',
    modelId: LOCAL_VECTOR_MODEL_ID,
    approxCacheMb: LOCAL_VECTOR_TOTAL_CACHE_APPROX_MB,
    lastQueryMs: null,
    errorMessage: null,
  };
}
