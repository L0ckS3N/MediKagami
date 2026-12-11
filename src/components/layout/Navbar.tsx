'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowRight,
  Eye,
  Lock,
  ScanSearch,
  Settings2,
  X,
} from 'lucide-react';
import { useMediLensStore } from '@/store/useMediLensStore';
import { MediKagamiMark } from '@/components/brand/MediKagamiMark';
import { cn } from '@/lib/utils';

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
    byokBaseUrl,
    byokApiKey,
    setByokConfig,
  } = useMediLensStore();

  const [scrolled, setScrolled] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftBaseUrl, setDraftBaseUrl] = useState(byokBaseUrl);
  const [draftKey, setDraftKey] = useState(byokApiKey);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSaveByok = (e: React.FormEvent) => {
    e.preventDefault();
    setByokConfig(draftBaseUrl.trim(), draftKey.trim());
    setSettingsOpen(false);
  };

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 pointer-events-none">
        {/* 顶部精细滚动进度光线 */}
        <motion.div
          className="h-[2.5px] bg-gradient-to-r from-emeraldLab-600 via-emeraldLab-500 to-amber-500 origin-left"
          style={{ scaleX }}
        />

        <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-3">
          <div
            className={cn(
              'pointer-events-auto flex items-center justify-between gap-3 rounded-2xl px-4 py-2.5 transition-all duration-300',
              scrolled || variant === 'workbench'
                ? 'glass-panel shadow-glass'
                : 'bg-ivory/65 backdrop-blur-md border border-black/[0.05]'
            )}
          >
            {/* Brand Logo */}
            <Link href="/" className="flex items-center gap-2.5 group shrink-0">
              <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F1916] text-emerald-400 shadow-sm transition-transform duration-300 group-hover:scale-105">
                <ScanSearch className="h-5 w-5" />
                <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                </span>
              </div>
              <div className="leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold tracking-tight text-[15px] text-[#0F1916]">
                    食药明鉴
                  </span>
                  <span className="inline-flex items-center bg-emeraldLab-50/90 border border-emeraldLab-500/25 px-2 py-0.5 rounded-lg">
                    <MediKagamiMark size="sm" />
                  </span>
                </div>
                <p className="hidden sm:block text-[11px] text-[#5B6B65]">
                  家庭食药安全光学明镜 · GB 2760-2024
                </p>
              </div>
            </Link>

            {/* Navigation Anchors */}
            {variant === 'landing' ? (
              <nav className="hidden lg:flex items-center gap-1 text-sm text-[#42524C]">
                <a
                  href="#scrollytelling"
                  className="rounded-lg px-3 py-1.5 hover:bg-black/[0.04] hover:text-[#0F1916] transition-colors"
                >
                  视界剧变
                </a>
                <a
                  href="#collision"
                  className="rounded-lg px-3 py-1.5 hover:bg-black/[0.04] hover:text-[#0F1916] transition-colors"
                >
                  多药扫雷
                </a>
                <a
                  href="#architecture"
                  className="rounded-lg px-3 py-1.5 hover:bg-black/[0.04] hover:text-[#0F1916] transition-colors"
                >
                  MCP 架构
                </a>
                <a
                  href="#workbench"
                  className="rounded-lg px-3 py-1.5 font-medium text-emeraldLab-700 hover:bg-emeraldLab-50 transition-colors"
                >
                  实操工作台
                </a>
              </nav>
            ) : (
              <div className="hidden md:flex items-center gap-2 text-xs text-[#4A5954]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emeraldLab-50 px-3 py-1 text-emeraldLab-700 border border-emeraldLab-500/20 font-medium">
                  <Lock className="h-3.5 w-3.5" />
                  本地 IndexedDB 隐私零落盘
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.04] px-3 py-1 font-mono text-[11px]">
                  EdgeOne Makers 静态加速
                </span>
              </div>
            )}

            {/* Right Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleElderlyMode}
                title="切换适老化高对比大字关怀模式"
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-all border',
                  elderlyMode
                    ? 'bg-[#0F1916] text-amber-300 border-[#0F1916] shadow-sm'
                    : 'bg-white/80 text-[#2E3C37] border-black/10 hover:bg-white'
                )}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>{elderlyMode ? '关怀大字·开' : '长辈模式'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDraftBaseUrl(byokBaseUrl);
                  setDraftKey(byokApiKey);
                  setSettingsOpen(true);
                }}
                title="模型接口与隐私设置（BYOK 应急通道）"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 bg-white/80 text-[#3B4A45] hover:bg-white hover:text-[#0F1916] transition-colors"
              >
                <Settings2 className="h-4 w-4" />
              </button>

              {variant === 'landing' ? (
                <Link
                  href="/workbench"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1916] px-3.5 py-2 text-xs sm:text-sm font-medium text-white shadow-sm hover:bg-emeraldLab-700 transition-colors"
                >
                  <span>独立工作台</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-[#0F1916] hover:bg-black/[0.03] transition-colors"
                >
                  <span>返回叙事首页</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* BYOK 与演示保护设置弹窗 */}
      {settingsOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-ivory p-6 shadow-2xl border border-black/10">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-[#0F1916]">
                  接口与隐私保护配置
                </h3>
                <p className="mt-1 text-xs text-[#5B6B65]">
                  默认使用内置确定性引擎与服务端统一路由；如需测试自定义 OpenAI 兼容模型，可在此填入（仅存当前会话内存，绝不上传）。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-1.5 text-[#5B6B65] hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveByok} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#2E3C37] mb-1.5">
                  OpenAI 兼容 Base URL（可选）
                </label>
                <input
                  type="url"
                  placeholder="https://api.example.com/v1"
                  value={draftBaseUrl}
                  onChange={(e) => setDraftBaseUrl(e.target.value)}
                  className="w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm font-mono focus:border-emeraldLab-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2E3C37] mb-1.5">
                  自定义 API Key · BYOK（可选）
                </label>
                <input
                  type="password"
                  placeholder="sk-..."
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  className="w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm font-mono focus:border-emeraldLab-600 focus:outline-none"
                />
              </div>

              <div className="rounded-2xl bg-emeraldLab-50/80 border border-emeraldLab-500/20 p-3.5 text-xs text-emeraldLab-900 space-y-1">
                <p className="font-semibold">静态图与隐私架构声明</p>
                <p>
                  • 公开示例图托管于 <strong>腾讯云 EdgeOne Makers</strong> 边缘节点；
                </p>
                <p>
                  • 家庭健康档案、小药箱与个人实拍图 <strong>100% 留存浏览器本地 IndexedDB</strong>，零云端落盘。
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-medium text-[#4A5954] hover:bg-black/5"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0F1916] px-4 py-2 text-xs font-medium text-white hover:bg-emeraldLab-700 transition-colors"
                >
                  保存至当前会话
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
