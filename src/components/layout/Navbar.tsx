'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUpRight,
  LogIn,
  LogOut,
  Settings2,
} from 'lucide-react';
import { AuthModal } from '@/components/auth/AuthModal';
import { ByokSettingsModal } from '@/components/layout/ByokSettingsModal';
import { KagamiSeal, MediKagamiMark } from '@/components/brand/MediKagamiMark';
import { cn } from '@/lib/utils';
import { useMediLensStore } from '@/store/useMediLensStore';

interface NavbarProps {
  variant?: 'landing' | 'workbench';
}

export function Navbar({ variant = 'landing' }: NavbarProps) {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 36,
    restDelta: 0.001,
  });

  const {
    hydrate,
    user,
    quota,
    openAuthModal,
    logout,
  } = useMediLensStore();

  const [scrolled, setScrolled] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <header
        className={cn(
          'fixed top-0 inset-x-0 z-50 border-b border-[var(--border-hairline)] transition-colors duration-200',
          scrolled || variant === 'workbench'
            ? 'bg-[var(--bg-surface)]/95 backdrop-blur-md'
            : 'bg-[var(--bg-canvas)]/92 backdrop-blur-sm'
        )}
      >
        <div className="mx-auto max-w-[1360px] px-2.5 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2 sm:gap-3">
          {/* Brand Masthead */}
          <Link
            href="/"
            className="flex items-center gap-2 sm:gap-2.5 shrink-0 min-w-0 group"
          >
            <KagamiSeal className="h-6 w-6 sm:h-7 sm:w-7 transition-transform duration-200 group-hover:scale-[1.03]" />
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="font-serif font-bold tracking-[-0.02em] text-[15px] sm:text-[16px] text-[var(--ink-primary)] whitespace-nowrap">
                食药明鉴
              </span>
              <span
                aria-hidden="true"
                className="hidden md:block h-3.5 w-px bg-[var(--border-strong)] shrink-0"
              />
              <MediKagamiMark size="sm" className="hidden md:inline-flex" />
            </div>
          </Link>

          {/* Center Editorial Index (Landing Only) */}
          {variant === 'landing' && (
            <nav
              aria-label="页面导航"
              className="hidden lg:flex items-center gap-7 text-[14px] text-[var(--ink-secondary)]"
            >
              <a
                href="#scenarios"
                className="inline-flex items-baseline gap-1.5 py-1 hover:text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap"
              >
                <span className="font-mono text-[11px] tabular-num text-emeraldLab-600">
                  01
                </span>
                <span>人群分镜</span>
              </a>
              <a
                href="#collision"
                className="inline-flex items-baseline gap-1.5 py-1 hover:text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap"
              >
                <span className="font-mono text-[11px] tabular-num text-emeraldLab-600">
                  02
                </span>
                <span>多药碰撞</span>
              </a>
              <a
                href="#trust"
                className="inline-flex items-baseline gap-1.5 py-1 hover:text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap"
              >
                <span className="font-mono text-[11px] tabular-num text-emeraldLab-600">
                  03
                </span>
                <span>核验机制</span>
              </a>
            </nav>
          )}

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {user ? (
              <div className="inline-flex items-center h-8 sm:h-9 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] pl-2 sm:pl-2.5 pr-1 gap-1.5 sm:gap-2 text-[12px] sm:text-[13px] text-[var(--ink-primary)]">
                <span className="font-medium max-w-[64px] sm:max-w-[96px] truncate">
                  {user.displayName}
                </span>
                {quota && (
                  <span
                    title={`今日剩余 AI 深度调用额度：${quota.remaining}/${quota.limit}`}
                    className="hidden md:inline-flex items-center border-l border-[var(--border-hairline)] pl-2 font-mono text-[11px] tabular-num text-emeraldLab-700"
                  >
                    {quota.remaining}/{quota.limit}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void logout()}
                  title="退出登录"
                  aria-label="退出登录"
                  className="inline-flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-[3px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-risk-danger transition-colors duration-150 enabled:active:scale-[0.96]"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal()}
                className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] sm:text-[13px] font-medium text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-[border-color,color,transform] duration-150 whitespace-nowrap enabled:active:scale-[0.96]"
              >
                <LogIn className="hidden sm:inline-block h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>登录</span>
              </button>
            )}

            {variant === 'workbench' && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="模型接口设置"
                aria-label="模型接口设置"
                className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] transition-[border-color,color,transform] duration-150 shrink-0 enabled:active:scale-[0.96]"
              >
                <Settings2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.75} />
              </button>
            )}

            {variant === 'landing' ? (
              <Link
                href="/workbench"
                className="relative overflow-hidden inline-flex items-center gap-1 sm:gap-1.5 h-8 sm:h-9 px-2.5 sm:px-4 rounded-[4px] bg-[#0B1210] text-[#F6F5F0] text-[12px] sm:text-[13px] font-medium hover:bg-[#101C18] transition-[background-color,transform] duration-150 whitespace-nowrap active:scale-[0.96]"
              >
                <span className="sm:hidden">工作台</span>
                <span className="hidden sm:inline">进入工作台</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#FB923C]" strokeWidth={1.75} />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark"
                />
              </Link>
            ) : (
              <Link
                href="/"
                className="inline-flex items-center gap-1 sm:gap-1.5 h-8 sm:h-9 px-2 sm:px-3 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[12px] sm:text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-[border-color,transform] duration-150 whitespace-nowrap active:scale-[0.96]"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="sm:hidden">首页</span>
                <span className="hidden sm:inline">返回首页</span>
              </Link>
            )}
          </div>
        </div>

        {/* 底部 2px 绿→琥珀→橙光学棱镜标尺细线（首页随滚动推进，工作台常驻细折光线） */}
        {variant === 'landing' ? (
          <motion.div
            aria-hidden="true"
            className="h-[2.5px] bg-prism-bar origin-left"
            style={{ scaleX }}
          />
        ) : (
          <div
            aria-hidden="true"
            className="h-[2px] w-full bg-prism-bar opacity-85"
          />
        )}
      </header>

      {/* 登录 / 注册弹窗 */}
      <AuthModal />

      {/* 模型接口设置弹窗 */}
      <ByokSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  );
}
