'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  Loader2,
  LogIn,
  LogOut,
  ScanSearch,
  Settings2,
  UserCircle2,
  Wifi,
  X,
} from 'lucide-react';
import { AuthModal } from '@/components/auth/AuthModal';
import { MediKagamiMark } from '@/components/brand/MediKagamiMark';
import { cn } from '@/lib/utils';
import { useMediLensStore } from '@/store/useMediLensStore';

interface NavbarProps {
  variant?: 'landing' | 'workbench';
}

export function Navbar({ variant = 'landing' }: NavbarProps) {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  const {
    elderlyMode,
    toggleElderlyMode,
    hydrate,
    user,
    quota,
    openAuthModal,
    logout,
    byokBaseUrl,
    byokApiKey,
    byokVisionModel,
    byokChatModel,
    setByokConfig,
  } = useMediLensStore();

  const [scrolled, setScrolled] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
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
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen]);

  const handleSaveByok = (e: React.FormEvent) => {
    e.preventDefault();
    setByokConfig({
      baseUrl: draftBaseUrl.trim(),
      apiKey: draftKey.trim(),
      visionModel: draftVisionModel.trim(),
      chatModel: draftChatModel.trim(),
    });
    setSettingsOpen(false);
  };

  const handleTestConnectivity = async () => {
    if (!user) {
      setSettingsOpen(false);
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
          message: `连接成功！模型 ${data.chatModel} 响应 ${data.latencyMs}ms（来源：${data.source === 'byok' ? '自定义 BYOK' : '服务器默认配置'}）`,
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
    <>
      <header className="fixed top-0 left-0 right-0 z-50 pointer-events-none">
        {variant === 'landing' && (
          <motion.div
            className="h-[2px] bg-gradient-to-r from-emeraldLab-600 via-emeraldLab-500 to-amber-500 origin-left"
            style={{ scaleX }}
          />
        )}

        <div className="mx-auto max-w-7xl px-3 sm:px-6 pt-3">
          <div
            className={cn(
              'pointer-events-auto flex items-center justify-between gap-2 sm:gap-3 rounded-2xl px-2.5 sm:px-4 py-2 transition-all duration-300',
              scrolled || variant === 'workbench'
                ? 'glass-panel shadow-glass'
                : 'bg-ivory/75 backdrop-blur-md border border-black/[0.06]'
            )}
          >
            {/* Brand Logo */}
            <Link
              href="/"
              className="flex items-center gap-1.5 sm:gap-2.5 group shrink-0 min-w-0"
            >
              <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl bg-[#0F1916] text-emerald-400 shadow-sm transition-transform duration-300 group-hover:scale-105">
                <ScanSearch className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold tracking-tight text-[14px] sm:text-[15px] text-[#0F1916] whitespace-nowrap">
                  食药明鉴
                </span>
                <span className="hidden md:inline-flex items-center bg-emeraldLab-50/90 border border-emeraldLab-500/20 px-2 py-0.5 rounded-lg shrink-0">
                  <MediKagamiMark size="sm" />
                </span>
              </div>
            </Link>

            {/* Center Navigation (Home Only) */}
            {variant === 'landing' && (
              <nav className="hidden lg:flex items-center gap-1 text-sm text-[#42524C]">
                <a
                  href="#scenarios"
                  className="rounded-lg px-3 py-1.5 hover:bg-black/[0.04] hover:text-[#0F1916] transition-colors whitespace-nowrap"
                >
                  家庭视角
                </a>
                <a
                  href="#collision"
                  className="rounded-lg px-3 py-1.5 hover:bg-black/[0.04] hover:text-[#0F1916] transition-colors whitespace-nowrap"
                >
                  多药检测
                </a>
                <a
                  href="#trust"
                  className="rounded-lg px-3 py-1.5 hover:bg-black/[0.04] hover:text-[#0F1916] transition-colors whitespace-nowrap"
                >
                  安全保障
                </a>
              </nav>
            )}

            {/* Right Actions */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleElderlyMode}
                title="切换适老化高对比大字模式"
                aria-pressed={elderlyMode}
                className={cn(
                  'inline-flex items-center gap-1 sm:gap-1.5 rounded-xl px-2 sm:px-3 py-1.5 sm:py-2 text-[12px] sm:text-xs font-medium transition-all border whitespace-nowrap',
                  elderlyMode
                    ? 'bg-[#0F1916] text-amber-300 border-[#0F1916] shadow-sm'
                    : 'bg-white/85 text-[#2E3C37] border-black/10 hover:bg-white'
                )}
              >
                <Eye className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">大字</span>
                <span className="hidden sm:inline">
                  {elderlyMode ? '长辈大字·开' : '长辈模式'}
                </span>
              </button>

              {/* Auth Status Pill / Login Button */}
              {user ? (
                <div className="inline-flex items-center gap-1 rounded-xl border border-emeraldLab-500/25 bg-emeraldLab-50/90 pl-2 sm:pl-2.5 pr-1 py-1 text-xs text-emeraldLab-900">
                  <UserCircle2 className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" />
                  <span className="font-semibold max-w-[72px] sm:max-w-[96px] truncate">
                    {user.displayName}
                  </span>
                  {quota && (
                    <span
                      title={`今日剩余 AI 深度调用额度：${quota.remaining}/${quota.limit}`}
                      className="hidden md:inline-flex rounded-md bg-white/90 border border-emeraldLab-500/20 px-1.5 py-0.5 font-mono text-[10px] text-emeraldLab-800"
                    >
                      AI {quota.remaining}/{quota.limit}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void logout()}
                    title="退出登录"
                    aria-label="退出登录"
                    className="ml-0.5 rounded-lg p-1 text-emeraldLab-800/75 hover:bg-white hover:text-rose-700 transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuthModal()}
                  className="inline-flex items-center gap-1 sm:gap-1.5 rounded-xl border border-emeraldLab-600/30 bg-emeraldLab-50/90 px-2.5 sm:px-3 py-1.5 sm:py-2 text-[12px] sm:text-xs font-semibold text-emeraldLab-800 hover:bg-emeraldLab-100/80 transition-colors whitespace-nowrap"
                >
                  <LogIn className="h-3.5 w-3.5 shrink-0" />
                  <span>登录</span>
                </button>
              )}

              {variant === 'workbench' && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftBaseUrl(byokBaseUrl);
                    setDraftKey(byokApiKey);
                    setDraftVisionModel(byokVisionModel);
                    setDraftChatModel(byokChatModel);
                    setConnResult(null);
                    setSettingsOpen(true);
                  }}
                  title="模型接口设置"
                  aria-label="模型接口设置"
                  className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-black/10 bg-white/85 text-[#3B4A45] hover:bg-white hover:text-[#0F1916] transition-colors shrink-0"
                >
                  <Settings2 className="h-4 w-4" />
                </button>
              )}

              {variant === 'landing' ? (
                <Link
                  href="/workbench"
                  className="inline-flex items-center gap-1 sm:gap-1.5 rounded-xl bg-[#0F1916] px-2.5 sm:px-4 py-1.5 sm:py-2 text-[12px] sm:text-sm font-medium text-white shadow-sm hover:bg-emeraldLab-700 transition-colors whitespace-nowrap"
                >
                  <span className="sm:hidden">工作台</span>
                  <span className="hidden sm:inline">进入工作台</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                </Link>
              ) : (
                <Link
                  href="/"
                  className="inline-flex items-center gap-1 sm:gap-1.5 rounded-xl border border-black/12 bg-white px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[12px] sm:text-sm font-medium text-[#0F1916] hover:bg-black/[0.03] transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">首页</span>
                  <span className="hidden sm:inline">返回首页</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 登录 / 注册弹窗 */}
      <AuthModal />

      {/* 模型接口设置弹窗（支持 BYOK 自定义 OpenAI 兼容协议 + 连通性检测） */}
      {settingsOpen && (
        <div
          onClick={() => setSettingsOpen(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-ivory p-6 shadow-2xl border border-black/10"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#0F1916]">
                  模型接口与隐私设置
                </h3>
                <p className="mt-1 text-xs text-[#5B6B65] leading-relaxed">
                  默认使用服务器配置的 OpenAI 兼容模型；如需自备 Key（BYOK，如阿里云百炼 / 智谱 / DeepSeek），可在此覆盖（仅留存当前会话内存）。
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭设置"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-1.5 text-[#5B6B65] hover:bg-black/5 shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveByok} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#2E3C37] mb-1">
                  OpenAI 兼容接口地址 Base URL（可选）
                </label>
                <input
                  type="url"
                  placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1"
                  value={draftBaseUrl}
                  onChange={(e) => setDraftBaseUrl(e.target.value)}
                  className="w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-xs font-mono focus:border-emeraldLab-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2E3C37] mb-1">
                  API 密钥 Key（可选）
                </label>
                <input
                  type="password"
                  placeholder="sk-..."
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  className="w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-xs font-mono focus:border-emeraldLab-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#2E3C37] mb-1">
                    视觉模型名（可选）
                  </label>
                  <input
                    type="text"
                    placeholder="qwen-vl-plus"
                    value={draftVisionModel}
                    onChange={(e) => setDraftVisionModel(e.target.value)}
                    className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs font-mono focus:border-emeraldLab-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2E3C37] mb-1">
                    推理对话模型名（可选）
                  </label>
                  <input
                    type="text"
                    placeholder="qwen-plus"
                    value={draftChatModel}
                    onChange={(e) => setDraftChatModel(e.target.value)}
                    className="w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-xs font-mono focus:border-emeraldLab-600 focus:outline-none"
                  />
                </div>
              </div>

              {connResult && (
                <div
                  className={cn(
                    'rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2',
                    connResult.ok
                      ? 'bg-emeraldLab-50 border-emeraldLab-500/25 text-emeraldLab-900'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  )}
                >
                  {connResult.ok && (
                    <CheckCircle2 className="h-4 w-4 text-emeraldLab-700 shrink-0 mt-0.5" />
                  )}
                  <span>{connResult.message}</span>
                </div>
              )}

              <div className="rounded-2xl bg-emeraldLab-50/80 border border-emeraldLab-500/20 p-3 text-[11px] text-emeraldLab-900 leading-relaxed">
                隐私说明：登录后的家庭档案与常备药箱保存在独立 SQLite 数据库用于多端同步；您上传的实拍包装与药盒原图绝不落盘服务器。
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={testingConn}
                  onClick={() => void handleTestConnectivity()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3 py-2 text-xs font-semibold text-[#0F1916] hover:bg-alabaster disabled:opacity-60"
                >
                  {testingConn ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wifi className="h-3.5 w-3.5 text-emeraldLab-700" />
                  )}
                  <span>测试连通性</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    className="rounded-xl px-3.5 py-2 text-xs font-medium text-[#4A5954] hover:bg-black/5"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#0F1916] px-4 py-2 text-xs font-medium text-white hover:bg-emeraldLab-700 transition-colors"
                  >
                    保存设置
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
