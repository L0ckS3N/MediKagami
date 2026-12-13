'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Wifi, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useMediLensStore } from '@/store/useMediLensStore';

interface ByokSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function ByokSettingsModal({ open, onClose }: ByokSettingsModalProps) {
  const {
    user,
    openAuthModal,
    byokBaseUrl,
    byokApiKey,
    byokVisionModel,
    byokChatModel,
    setByokConfig,
  } = useMediLensStore();

  const [draftBaseUrl, setDraftBaseUrl] = useState(byokBaseUrl);
  const [draftKey, setDraftKey] = useState(byokApiKey);
  const [draftVisionModel, setDraftVisionModel] = useState(byokVisionModel);
  const [draftChatModel, setDraftChatModel] = useState(byokChatModel);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraftBaseUrl(byokBaseUrl);
    setDraftKey(byokApiKey);
    setDraftVisionModel(byokVisionModel);
    setDraftChatModel(byokChatModel);
    setConnResult(null);
  }, [open, byokBaseUrl, byokApiKey, byokVisionModel, byokChatModel]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSaveByok = (e: React.FormEvent) => {
    e.preventDefault();
    setByokConfig({
      baseUrl: draftBaseUrl.trim(),
      apiKey: draftKey.trim(),
      visionModel: draftVisionModel.trim(),
      chatModel: draftChatModel.trim(),
    });
    onClose();
  };

  const handleTestConnectivity = async () => {
    if (!user) {
      onClose();
      openAuthModal('请先登录后测试自定义模型接口连通性。');
      return;
    }
    setTestingConn(true);
    setConnResult(null);
    try {
      const res = await fetch('/api/health', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: draftBaseUrl.trim() || undefined,
          apiKey: draftKey.trim() || undefined,
          visionModel: draftVisionModel.trim() || undefined,
          chatModel: draftChatModel.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setConnResult({
          ok: true,
          message: `连接成功：模型 ${data.chatModel} 响应 ${data.latencyMs}ms（来源：${data.source === 'byok' ? '自定义 BYOK' : '服务器默认配置'}）`,
        });
      } else {
        setConnResult({
          ok: false,
          message: data.error || '未能连通模型接口，请核对地址、Key 与模型名',
        });
      }
    } catch {
      setConnResult({ ok: false, message: '网络请求失败，请检查服务是否在线' });
    } finally {
      setTestingConn(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="byok-settings-title"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0B1210]/60 backdrop-blur-[2px] p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="overlay-scroll w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-specimen overflow-hidden"
      >
        <div aria-hidden="true" className="h-[2px] w-full bg-prism-bar" />
        <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-[var(--border-hairline)]">
          <div className="min-w-0">
            <h3
              id="byok-settings-title"
              className="font-serif text-[18px] font-bold text-[var(--ink-primary)]"
            >
              模型接口与隐私设置
            </h3>
            <p className="mt-1 text-[13px] text-[var(--ink-secondary)] leading-[1.55] prose-pretty">
              默认使用服务器配置的 OpenAI 兼容模型；如需自备 Key（阿里云百炼、智谱或 DeepSeek），可在此覆盖，仅留存当前会话内存。
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭设置"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] transition-colors duration-150 shrink-0"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSaveByok} className="p-6 space-y-4">
          <div>
            <label
              htmlFor="byok-base-url"
              className="block text-[13px] font-medium text-[var(--ink-primary)] mb-1.5"
            >
              OpenAI 兼容接口地址 Base URL（可选）
            </label>
            <input
              id="byok-base-url"
              name="baseUrl"
              type="url"
              placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1"
              value={draftBaseUrl}
              onChange={(e) => setDraftBaseUrl(e.target.value)}
              className="w-full rounded-[4px] border border-[var(--border-strong)] bg-white px-3 py-2 text-base sm:text-[13px] font-mono text-[var(--ink-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="byok-api-key"
              className="block text-[13px] font-medium text-[var(--ink-primary)] mb-1.5"
            >
              API 密钥 Key（可选）
            </label>
            <input
              id="byok-api-key"
              name="apiKey"
              type="password"
              placeholder="sk-..."
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              className="w-full rounded-[4px] border border-[var(--border-strong)] bg-white px-3 py-2 text-base sm:text-[13px] font-mono text-[var(--ink-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="byok-vision-model"
                className="block text-[13px] font-medium text-[var(--ink-primary)] mb-1.5"
              >
                视觉模型名（可选）
              </label>
              <input
                id="byok-vision-model"
                name="visionModel"
                type="text"
                placeholder="qwen-vl-plus"
                value={draftVisionModel}
                onChange={(e) => setDraftVisionModel(e.target.value)}
                className="w-full rounded-[4px] border border-[var(--border-strong)] bg-white px-3 py-2 text-base sm:text-[13px] font-mono text-[var(--ink-primary)]"
              />
            </div>
            <div>
              <label
                htmlFor="byok-chat-model"
                className="block text-[13px] font-medium text-[var(--ink-primary)] mb-1.5"
              >
                推理对话模型名（可选）
              </label>
              <input
                id="byok-chat-model"
                name="chatModel"
                type="text"
                placeholder="qwen-plus"
                value={draftChatModel}
                onChange={(e) => setDraftChatModel(e.target.value)}
                className="w-full rounded-[4px] border border-[var(--border-strong)] bg-white px-3 py-2 text-base sm:text-[13px] font-mono text-[var(--ink-primary)]"
              />
            </div>
          </div>

          {connResult && (
            <div
              role={connResult.ok ? 'status' : 'alert'}
              className={cn(
                'rounded-[4px] border-l-2 px-3.5 py-2.5 text-[13px] leading-[1.5] flex items-start gap-2',
                connResult.ok
                  ? 'bg-risk-safeBg border-risk-safe text-emeraldLab-900'
                  : 'bg-risk-dangerBg border-risk-danger text-[#991B1B]'
              )}
            >
              {connResult.ok && (
                <CheckCircle2 className="h-4 w-4 text-risk-safe shrink-0 mt-0.5" />
              )}
              <span>{connResult.message}</span>
            </div>
          )}

          <p className="border-t border-[var(--border-hairline)] pt-3 text-[12px] text-[var(--ink-secondary)] leading-[1.55]">
            隐私边界：登录后的人群档案与常备药箱存于数据库用于多端同步；您上传的实拍包装与药盒原图仅在浏览器本地处理，绝不落盘服务器。
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={testingConn}
              onClick={() => void handleTestConnectivity()}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] disabled:opacity-50 transition-colors duration-150 enabled:active:scale-[0.96]"
            >
              {testingConn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wifi className="h-3.5 w-3.5 text-emeraldLab-600" />
              )}
              <span>测试连通性</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-[4px] text-[13px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] transition-colors duration-150"
              >
                取消
              </button>
              <button
                type="submit"
                className="relative overflow-hidden h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-[#101C18] transition-[background-color,transform] duration-150 enabled:active:scale-[0.96]"
              >
                <span>保存设置</span>
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
