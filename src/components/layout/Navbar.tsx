'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUpRight,
  LogIn,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { AuthModal } from '@/components/auth/AuthModal';
import { KagamiSeal, MediKagamiMark } from '@/components/brand/MediKagamiMark';
import { cn } from '@/lib/utils';
import { useMediLensStore } from '@/store/useMediLensStore';

interface NavbarProps {
  variant?: 'landing' | 'workbench';
}

const LANDING_NAV_ITEMS = [
  { id: 'scenarios', code: '01', label: '人群分镜' },
  { id: 'collision', code: '02', label: '多药碰撞' },
  { id: 'trust', code: '03', label: '核验机制' },
] as const;

type LandingSectionId = (typeof LANDING_NAV_ITEMS)[number]['id'];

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
  const [activeSection, setActiveSection] = useState<LandingSectionId | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!mobileNavOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setMobileNavOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    let rafId = 0;

    const syncScrollState = () => {
      rafId = 0;
      setScrolled(window.scrollY > 12);

      if (variant !== 'landing') {
        setActiveSection(null);
        return;
      }

      const activationY = Math.max(120, Math.min(window.innerHeight * 0.34, 280));
      const nearBottom =
        window.scrollY > 120 &&
        window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 48;

      if (nearBottom) {
        setActiveSection('trust');
        return;
      }

      let current: LandingSectionId | null = null;
      for (const item of LANDING_NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= activationY) {
          current = item.id;
        }
      }
      setActiveSection(current);
    };

    const onScrollOrResize = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(syncScrollState);
    };

    syncScrollState();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [variant]);

  return (
    <>
      <header
        className={cn(
          'fixed top-0 inset-x-0 z-50 border-b border-[var(--border-hairline)] transition-colors duration-200',
          scrolled || variant === 'workbench' || mobileNavOpen
            ? 'bg-ivory/95 backdrop-blur-md'
            : 'bg-alabaster/92 backdrop-blur-sm',
          scrolled && 'shadow-[0_1px_0_rgba(15,25,22,0.06)]'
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
                className={cn(
                  'hidden h-3.5 w-px bg-[var(--border-strong)] shrink-0',
                  variant === 'landing' ? 'lg:block' : 'md:block'
                )}
              />
              <MediKagamiMark
                size="sm"
                className={cn(
                  'hidden',
                  variant === 'landing' ? 'lg:inline-flex' : 'md:inline-flex'
                )}
              />
            </div>
          </Link>

          {/* Center Editorial Index (Landing Only) */}
          {variant === 'landing' && (
            <nav
              aria-label="页面导航"
              className="hidden md:flex items-center gap-4 lg:gap-7 text-[13px] lg:text-[14px] text-[var(--ink-secondary)]"
            >
              {LANDING_NAV_ITEMS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    aria-current={isActive ? 'location' : undefined}
                    className={cn(
                      'relative inline-flex items-baseline gap-1.5 py-1.5 transition-colors duration-150 whitespace-nowrap',
                      isActive
                        ? 'text-[var(--ink-primary)] font-medium'
                        : 'hover:text-[var(--ink-primary)]'
                    )}
                  >
                    <span
                      className={cn(
                        'font-mono text-[11px] tabular-num transition-colors duration-150',
                        isActive
                          ? 'text-emeraldLab-700 font-semibold'
                          : 'text-emeraldLab-600'
                      )}
                    >
                      {item.code}
                    </span>
                    <span>{item.label}</span>
                    {isActive && (
                      <motion.span
                        aria-hidden="true"
                        layoutId="landing-nav-active-indicator"
                        transition={{ type: 'spring', duration: 0.4, bounce: 0 }}
                        className="pointer-events-none absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full bg-emeraldLab-600"
                      />
                    )}
                  </a>
                );
              })}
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

            {variant === 'landing' ? (
              <>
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
                <button
                  type="button"
                  onClick={() => setMobileNavOpen((prev) => !prev)}
                  aria-expanded={mobileNavOpen}
                  aria-controls="landing-mobile-nav"
                  aria-label={mobileNavOpen ? '关闭页面导航' : '展开页面导航'}
                  className="inline-flex md:hidden items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-[border-color,color,transform] duration-150 enabled:active:scale-[0.96]"
                >
                  {mobileNavOpen ? (
                    <X className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Menu className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </button>
              </>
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

        {/* 窄屏下拉页面导航（<md，含移动端与 ~700px 窄窗） */}
        {variant === 'landing' && mobileNavOpen && (
          <nav
            id="landing-mobile-nav"
            aria-label="移动端页面导航"
            className="md:hidden border-t border-[var(--border-hairline)] bg-ivory/98 backdrop-blur-md"
          >
            <div className="mx-auto max-w-[1360px] px-3 sm:px-6 py-2 flex flex-col divide-y divide-[var(--border-hairline)]">
              {LANDING_NAV_ITEMS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    aria-current={isActive ? 'location' : undefined}
                    onClick={() => setMobileNavOpen(false)}
                    className={cn(
                      'flex items-center justify-between py-2.5 px-2.5 rounded-[3px] text-[14px] transition-colors duration-150',
                      isActive
                        ? 'bg-alabaster text-[var(--ink-primary)] font-medium'
                        : 'text-[var(--ink-secondary)] hover:bg-alabaster/70 hover:text-[var(--ink-primary)]'
                    )}
                  >
                    <span className="inline-flex items-baseline gap-2.5">
                      <span
                        className={cn(
                          'font-mono text-[11px] tabular-num',
                          isActive
                            ? 'text-emeraldLab-700 font-semibold'
                            : 'text-emeraldLab-600'
                        )}
                      >
                        {item.code}
                      </span>
                      <span>{item.label}</span>
                    </span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-emeraldLab-600 shrink-0"
                      />
                    )}
                  </a>
                );
              })}
            </div>
          </nav>
        )}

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
    </>
  );
}
