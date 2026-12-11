'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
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
    setByokConfig(draftBaseUrl.trim(), draftKey.trim());
    setSettingsOpen(false);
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
              'pointer-events-auto flex items-center justify-between gap-2 sm:gap-4 rounded-2xl px-2.5 sm:px-4 py-2 transition-all duration-300',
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
                <span className="hidden sm:inline-flex items-center bg-emeraldLab-50/90 border border-emeraldLab-500/20 px-2 py-0.5 rounded-lg shrink-0">
                  <MediKagamiMark size="sm" />
                </span>
              </div>
            </Link>

            {/* Center Navigation (Home Only, lg+ so 768px stays spacious) */}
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

              {variant === 'workbench' && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftBaseUrl(byokBaseUrl);
                    setDraftKey(byokApiKey);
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

      {/* 模型接口设置弹窗（工作台按需使用） */}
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
                  接口与隐私设置
                </h3>
                <p className="mt-1 text-xs text-[#5B6B65] leading-relaxed">
                  默认使用内置核验服务；如需连接自定义模型接口，可在此填写（仅保留在当前浏览器会话中）。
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

            <form onSubmit={handleSaveByok} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#2E3C37] mb-1.5">
                  自定义接口地址（可选）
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
                  API 密钥（可选）
                </label>
                <input
                  type="password"
                  placeholder="sk-..."
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  className="w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm font-mono focus:border-emeraldLab-600 focus:outline-none"
                />
              </div>

              <div className="rounded-2xl bg-emeraldLab-50/80 border border-emeraldLab-500/20 p-3.5 text-xs text-emeraldLab-900 leading-relaxed">
                家庭健康档案、常备药箱与上传图片均保存在您的本机浏览器中，不会上传至云端服务器。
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
                  保存设置
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
