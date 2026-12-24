'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Database, Download, Loader2, Play, Trash2 } from 'lucide-react';
import {
  checkBrowserVectorCached,
  clearBrowserVectorCache,
  getBrowserVectorState,
  preloadBrowserVectorModel,
  SKIP_VECTOR_AUTOWARM_KEY,
  subscribeBrowserVectorState,
} from '@/lib/browser/local-vector-rag';
import { cn } from '@/lib/utils';

export function LocalVectorBadge() {
  const vecState = useSyncExternalStore(
    subscribeBrowserVectorState,
    getBrowserVectorState,
    getBrowserVectorState
  );
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    // 真正按需懒加载：进入工作台仅探测本地 Cache API 是否已缓存（0 网络下载、0 WASM 内存占用）
    void checkBrowserVectorCached();
  }, []);

  const handleManualLoad = () => {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(SKIP_VECTOR_AUTOWARM_KEY);
    }
    void preloadBrowserVectorModel();
  };

  const handleClearCache = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    await clearBrowserVectorCache();
  };

  const cacheHint =
    vecState.cacheBackend === 'cache-api+http'
      ? 'Cache API + HTTP 永久强缓存'
      : 'HTTP 磁盘强缓存（当前非 HTTPS 环境）';

  const statusText =
    vecState.status === 'ready'
      ? vecState.isCached
        ? '端侧向量已缓存'
        : '端侧向量已就绪'
      : vecState.status === 'loading'
      ? vecState.isCached
        ? '正在从缓存预热…'
        : `缓存端侧模型 ${vecState.progress}%`
      : vecState.status === 'error' || vecState.status === 'unsupported'
      ? '已降级词法 RAG'
      : vecState.isCached
      ? '端侧向量已缓存'
      : '端侧向量待按需缓存';

  const subText =
    vecState.status === 'ready'
      ? `${vecState.modelId} · ${
          vecState.lastQueryMs !== null ? `${vecState.lastQueryMs}ms` : 'q8'
        }`
      : vecState.status === 'loading'
      ? vecState.isCached
        ? `${vecState.modelId} q8 · 0 流量`
        : `${vecState.modelId} q8 · 首次约${vecState.approxCacheMb}MB`
      : vecState.isCached
      ? `${vecState.modelId} q8 · 首次查询启动`
      : `${vecState.modelId} q8 · 约${vecState.approxCacheMb}MB`;

  return (
    <div
      className="shrink-0 border-t border-[var(--border-hairline)] bg-alabaster/60 px-3 py-2 flex items-center justify-between gap-2"
      title={`端侧语义向量模型：${vecState.modelId} (q8) · ${cacheHint} · 仅在首次自定义检测/追问或手动点击时加载${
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
              vecState.status === 'ready' || vecState.isCached
                ? 'text-emeraldLab-700'
                : 'text-[var(--ink-secondary)]'
            )}
            strokeWidth={1.85}
          />
        )}

        <div className="min-w-0 leading-tight">
          <p className="text-[11px] font-medium text-[var(--ink-primary)] truncate">
            {statusText}
          </p>
          <p className="font-mono text-[10px] tabular-num text-[var(--ink-secondary)] truncate">
            {subText}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {vecState.status === 'idle' && vecState.isCached && (
          <button
            type="button"
            onClick={handleManualLoad}
            title="立即从本地缓存预热进内存（0 下载）"
            className="inline-flex items-center gap-1 h-6 px-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[10px] font-medium text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-colors duration-150"
          >
            <Play className="h-2.5 w-2.5" strokeWidth={2} />
            <span>预热</span>
          </button>
        )}

        {vecState.status === 'ready' || (vecState.status === 'idle' && vecState.isCached) ? (
          <button
            type="button"
            onClick={() => void handleClearCache()}
            onBlur={() => setConfirmClear(false)}
            title={confirmClear ? '再次点击确认清除本地模型缓存' : '清除浏览器端模型缓存'}
            aria-label={confirmClear ? '再次点击确认清除本地模型缓存' : '清除浏览器端模型缓存'}
            className={cn(
              'inline-flex items-center gap-1 h-6 px-1.5 rounded-[4px] border text-[10px] font-medium transition-colors duration-150',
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
            title="立即下载并永久缓存端侧向量模型到浏览器（首次约 38MB）"
            className="inline-flex items-center gap-1 h-6 px-2 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[10px] font-medium text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-colors duration-150"
          >
            <Download className="h-3 w-3" strokeWidth={1.85} />
            <span>{vecState.status === 'error' ? '重试' : '缓存'}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
