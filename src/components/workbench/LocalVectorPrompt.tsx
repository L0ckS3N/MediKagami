'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  Loader2,
  X,
} from 'lucide-react';
import {
  checkBrowserVectorCached,
  DISMISS_VECTOR_PROMPT_KEY,
  getBrowserVectorState,
  hasBrowserWasmSupport,
  preloadBrowserVectorModel,
  safeSessionStorageGet,
  safeSessionStorageRemove,
  safeSessionStorageSet,
  SKIP_VECTOR_AUTOWARM_KEY,
  subscribeBrowserVectorState,
} from '@/lib/browser/local-vector-rag';

interface NetworkInfoLike {
  saveData?: boolean;
  effectiveType?: string;
}

export function LocalVectorPrompt() {
  const vecState = useSyncExternalStore(
    subscribeBrowserVectorState,
    getBrowserVectorState,
    getBrowserVectorState
  );
  const [checked, setChecked] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [startedFromPrompt, setStartedFromPrompt] = useState(false);
  const [slowNetworkHint, setSlowNetworkHint] = useState(false);
  const [wasmSupported, setWasmSupported] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const alreadyDismissed =
      safeSessionStorageGet(DISMISS_VECTOR_PROMPT_KEY) === '1';
    setWasmSupported(hasBrowserWasmSupport());

    if (typeof navigator !== 'undefined') {
      const nav = navigator as Navigator & { connection?: NetworkInfoLike };
      const isSlow =
        Boolean(nav.connection?.saveData) ||
        nav.connection?.effectiveType === 'slow-2g' ||
        nav.connection?.effectiveType === '2g';
      setSlowNetworkHint(isSlow);
    }

    if (alreadyDismissed) {
      setDismissed(true);
    }

    void checkBrowserVectorCached().then(() => {
      if (!cancelled) {
        setChecked(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // 若用户在提示框内触发下载并完成，展示 2.2s 成功反馈后自动收起
  useEffect(() => {
    if (!startedFromPrompt || vecState.status !== 'ready') return;
    const timer = setTimeout(() => {
      setDismissed(true);
    }, 2200);
    return () => clearTimeout(timer);
  }, [startedFromPrompt, vecState.status]);

  const handleDismiss = (respectNoAutoDownload: boolean) => {
    safeSessionStorageSet(DISMISS_VECTOR_PROMPT_KEY, '1');
    if (respectNoAutoDownload) {
      safeSessionStorageSet(SKIP_VECTOR_AUTOWARM_KEY, '1');
    }
    setDismissed(true);
  };

  const handleDownloadNow = () => {
    safeSessionStorageRemove(SKIP_VECTOR_AUTOWARM_KEY);
    safeSessionStorageRemove(DISMISS_VECTOR_PROMPT_KEY);
    setDismissed(false);
    setStartedFromPrompt(true);
    void preloadBrowserVectorModel();
  };

  const sessionDismissed =
    checked && safeSessionStorageGet(DISMISS_VECTOR_PROMPT_KEY) === '1';

  const shouldShowReminder =
    checked &&
    wasmSupported &&
    !dismissed &&
    !sessionDismissed &&
    !vecState.isCached &&
    vecState.status === 'idle';

  const shouldShowProgressFlow =
    checked &&
    !dismissed &&
    startedFromPrompt &&
    (vecState.status === 'loading' ||
      vecState.status === 'ready' ||
      vecState.status === 'error' ||
      vecState.status === 'unsupported');

  const visible = shouldShowReminder || shouldShowProgressFlow;

  const cacheStrategyLabel =
    vecState.cacheBackend === 'cache-api+http'
      ? 'Cache API + HTTP 永久强缓存'
      : 'HTTP 磁盘强缓存（当前非 HTTPS 环境）';

  return (
    <AnimatePresence>
      {visible && (
        <motion.aside
          role="region"
          aria-label="端侧向量模型缓存提醒"
          aria-live="polite"
          initial={{ opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="fixed bottom-[96px] left-3 right-3 sm:bottom-auto sm:top-[68px] sm:left-auto sm:right-5 sm:w-[360px] z-40 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[0_14px_36px_-12px_rgba(11,18,16,0.22)] overflow-hidden"
        >
          <div aria-hidden="true" className="h-[2px] w-full bg-prism-bar-dark" />

          <div className="p-3.5">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] bg-[#0B1210] text-[#FBBF24]">
                  {vecState.status === 'loading' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emeraldLab-500" />
                  ) : vecState.status === 'ready' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emeraldLab-500" />
                  ) : vecState.status === 'error' ||
                    vecState.status === 'unsupported' ? (
                    <AlertCircle className="h-3.5 w-3.5 text-[#FDA29B]" />
                  ) : (
                    <Database className="h-3.5 w-3.5" strokeWidth={1.85} />
                  )}
                </span>

                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--ink-primary)] leading-snug">
                    {vecState.status === 'loading'
                      ? '正在下载并缓存端侧向量模型'
                      : vecState.status === 'ready'
                      ? '端侧向量模型已缓存完成'
                      : vecState.status === 'unsupported'
                      ? '当前浏览器不支持端侧 WASM 向量'
                      : vecState.status === 'error'
                      ? '端侧向量模型下载失败'
                      : '未检测到端侧向量模型缓存'}
                  </p>
                  <p className="mt-1 text-[12px] leading-[1.55] text-[var(--ink-secondary)]">
                    {vecState.status === 'loading'
                      ? `正在缓存 ${vecState.modelId} (q8) 与离线知识库向量，完成后后续访问无需重新下载。`
                      : vecState.status === 'ready'
                      ? '已写入本地缓存，后续检测与口语追问将自动启用语义向量融合。'
                      : vecState.status === 'unsupported'
                      ? vecState.errorMessage || '当前环境不支持 WebAssembly，系统已自动使用词法与国标规则核验。'
                      : vecState.status === 'error'
                      ? vecState.errorMessage || '网络异常，当前仍可正常使用词法与规则核验。'
                      : `首次下载 ${vecState.modelId} (q8) 约 ${vecState.approxCacheMb} MB 并写入本地（${cacheStrategyLabel}），可增强口语提问与跨词检索；不下载也可正常核验。`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDismiss(vecState.status !== 'loading')}
                aria-label="关闭向量模型缓存提醒"
                className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-[4px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {shouldShowReminder && slowNetworkHint && (
              <p className="mt-2.5 rounded-[4px] border border-[#D97706]/30 bg-[#FEF3C7]/60 px-2.5 py-1.5 text-[11px] font-medium text-[#92400E]">
                检测到省流模式或弱网环境，建议连接 Wi-Fi 后再下载。
              </p>
            )}

            {vecState.status === 'loading' && (
              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-num text-[var(--ink-secondary)]">
                  <span>{vecState.modelId} q8</span>
                  <span className="text-emeraldLab-700 font-semibold">
                    {vecState.progress}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                  <div
                    className="h-full bg-emeraldLab-600 transition-[width] duration-200"
                    style={{ width: `${Math.max(4, vecState.progress)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="mt-3 flex items-center justify-end gap-2">
              {shouldShowReminder && (
                <>
                  <button
                    type="button"
                    onClick={() => handleDismiss(true)}
                    className="inline-flex h-8 items-center justify-center rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[12px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors duration-150"
                  >
                    暂不下载
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadNow}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[5px] bg-[#0B1210] px-3.5 text-[12px] font-semibold text-[#F6F5F0] hover:bg-[#101C18] transition-colors duration-150 enabled:active:scale-[0.98]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#FBBF24]" strokeWidth={2} />
                    <span>立即下载并缓存</span>
                  </button>
                </>
              )}

              {shouldShowProgressFlow && vecState.status === 'loading' && (
                <button
                  type="button"
                  onClick={() => handleDismiss(false)}
                  className="inline-flex h-7 items-center justify-center rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-colors duration-150"
                >
                  后台继续
                </button>
              )}

              {shouldShowProgressFlow && vecState.status === 'unsupported' && (
                <button
                  type="button"
                  onClick={() => handleDismiss(true)}
                  className="inline-flex h-7 items-center justify-center rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                >
                  知道了
                </button>
              )}

              {shouldShowProgressFlow && vecState.status === 'error' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleDismiss(true)}
                    className="inline-flex h-7 items-center justify-center rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    关闭
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadNow}
                    className="inline-flex h-7 items-center justify-center gap-1 rounded-[5px] bg-[#0B1210] px-3 text-[11px] font-semibold text-[#F6F5F0] hover:bg-[#101C18]"
                  >
                    <Download className="h-3 w-3 text-[#FBBF24]" />
                    <span>重试</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
