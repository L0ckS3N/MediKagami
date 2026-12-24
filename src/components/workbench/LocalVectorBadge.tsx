'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Database, Download, Loader2, Trash2 } from 'lucide-react';
import {
  checkBrowserVectorCached,
  clearBrowserVectorCache,
  getBrowserVectorState,
  preloadBrowserVectorModel,
  subscribeBrowserVectorState,
} from '@/lib/browser/local-vector-rag';
import { cn } from '@/lib/utils';

const SKIP_AUTOWARM_SESSION_KEY = 'medikagami_skip_vec_autowarm';

export function LocalVectorBadge() {
  const vecState = useSyncExternalStore(
    subscribeBrowserVectorState,
    getBrowserVectorState,
    getBrowserVectorState
  );
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let idleId: number | undefined;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    const init = async () => {
      const alreadyCached = await checkBrowserVectorCached();
      if (cancelled) return;

      if (alreadyCached) {
        // 已缓存时直接静默预热进内存，0 额外下载
        void preloadBrowserVectorModel();
        return;
      }

      const skipAuto =
        typeof window !== 'undefined' &&
        window.sessionStorage.getItem(SKIP_AUTOWARM_SESSION_KEY) === '1';
      if (skipAuto) return;

      // 首次访问时在浏览器空闲期拉取并持久化缓存，不阻塞首屏渲染
      const runWarm = () => {
        if (!cancelled) void preloadBrowserVectorModel();
      };
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        idleId = window.requestIdleCallback(runWarm, { timeout: 2500 });
      } else {
        timerId = setTimeout(runWarm, 1200);
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (idleId !== undefined && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      }
      if (timerId !== undefined) {
        clearTimeout(timerId);
      }
    };
  }, []);

  const handleManualLoad = () => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(SKIP_AUTOWARM_SESSION_KEY);
    }
    void preloadBrowserVectorModel();
  };

  const handleClearCache = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(SKIP_AUTOWARM_SESSION_KEY, '1');
    }
    await clearBrowserVectorCache();
  };

  const cacheHint =
    vecState.cacheBackend === 'cache-api+http'
      ? 'Cache API + HTTP 永久强缓存'
      : 'HTTP 磁盘强缓存（当前非 HTTPS 环境）';

  return (
    <div
      className="shrink-0 border-t border-[var(--border-hairline)] bg-alabaster/60 px-3 py-2 flex items-center justify-between gap-2"
      title={`端侧语义向量模型：${vecState.modelId} (q8) · ${cacheHint}${
        vecState.lastQueryMs !== null ? ` · 最近检索编码 ${vecState.lastQueryMs}ms` : ''
      }`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        {vecState.status === 'loading' ? (
          <Loader2
            className="h-3.5 w-3.5 shrink-0 animate-spin text-emeraldLab-700"
            strokeWidth={2}
          />
        ) : (
          <Database
            className={cn(
              'h-3.5 w-3.5 shrink-0',
              vecState.status === 'ready'
                ? 'text-emeraldLab-700'
                : 'text-[var(--ink-secondary)]'
            )}
            strokeWidth={1.85}
          />
        )}

        <div className="min-w-0 leading-tight">
          <p className="text-[11px] font-medium text-[var(--ink-primary)] truncate">
            {vecState.status === 'ready'
              ? vecState.isCached
                ? '端侧向量已缓存'
                : '端侧向量已就绪'
              : vecState.status === 'loading'
              ? `缓存端侧模型 ${vecState.progress}%`
              : vecState.status === 'error' || vecState.status === 'unsupported'
              ? '已降级词法 RAG'
              : '端侧向量待缓存'}
          </p>
          <p className="font-mono text-[10px] tabular-num text-[var(--ink-secondary)] truncate">
            {vecState.status === 'ready'
              ? `${vecState.modelId} · ${
                  vecState.lastQueryMs !== null ? `${vecState.lastQueryMs}ms` : 'q8'
                }`
              : vecState.status === 'loading'
              ? `${vecState.modelId} q8 · 首次约${vecState.approxCacheMb}MB`
              : `${vecState.modelId} q8`}
          </p>
        </div>
      </div>

      {vecState.status === 'ready' ? (
        <button
          type="button"
          onClick={() => void handleClearCache()}
          onBlur={() => setConfirmClear(false)}
          title={confirmClear ? '再次点击确认清除本地模型缓存' : '清除浏览器端模型缓存'}
          aria-label={confirmClear ? '再次点击确认清除本地模型缓存' : '清除浏览器端模型缓存'}
          className={cn(
            'shrink-0 inline-flex items-center gap-1 h-6 px-1.5 rounded-[4px] border text-[10px] font-medium transition-colors duration-150',
            confirmClear
              ? 'border-risk-danger/50 bg-risk-danger/10 text-risk-danger'
              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
          )}
        >
          <Trash2 className="h-3 w-3" strokeWidth={1.8} />
          {confirmClear && <span>确认</span>}
        </button>
      ) : vecState.status !== 'loading' && vecState.status !== 'unsupported' ? (
        <button
          type="button"
          onClick={handleManualLoad}
          title="下载并永久缓存端侧向量模型到浏览器"
          className="shrink-0 inline-flex items-center gap-1 h-6 px-2 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[10px] font-medium text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-colors duration-150"
        >
          <Download className="h-3 w-3" strokeWidth={1.85} />
          <span>缓存</span>
        </button>
      ) : null}
    </div>
  );
}
