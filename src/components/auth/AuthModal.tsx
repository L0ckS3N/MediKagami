'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyRound,
  Loader2,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus';
import { useMediLensStore } from '@/store/useMediLensStore';
import { cn } from '@/lib/utils';

export function AuthModal() {
  const authModalOpen = useMediLensStore((s) => s.authModalOpen);
  const authModalReason = useMediLensStore((s) => s.authModalReason);
  const demoLoginEnabled = useMediLensStore((s) => s.demoLoginEnabled);
  const closeAuthModal = useMediLensStore((s) => s.closeAuthModal);
  const applyAuthSuccess = useMediLensStore((s) => s.applyAuthSuccess);

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [account, setAccount] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const closeRef = useRef(closeAuthModal);
  closeRef.current = closeAuthModal;
  const handleTrapClose = useCallback(() => {
    closeRef.current();
  }, []);

  useDialogFocusTrap({
    open: authModalOpen,
    containerRef: dialogRef,
    onClose: handleTrapClose,
  });

  useEffect(() => {
    if (!authModalOpen) {
      setPassword('');
      setError('');
      return;
    }
    setError('');
    if (typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [authModalOpen]);

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    const tabs: Array<'login' | 'register'> = ['login', 'register'];
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % tabs.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + tabs.length) % tabs.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = tabs.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      setTab(tabs[nextIdx]);
      setError('');
      tabRefs.current[nextIdx]?.focus();
    }
  };

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const endpoint =
        tab === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        tab === 'login'
          ? { account: account.trim(), password }
          : {
              username: username.trim(),
              displayName: displayName.trim() || undefined,
              email: email.trim() || undefined,
              password,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as
        | { error?: string; user?: unknown }
        | null;
      if (!res.ok) {
        setError(
          data?.error ||
            (res.status >= 500
              ? '服务暂时不可用，请稍后重试'
              : '操作失败，请检查填写内容')
        );
        return;
      }
      if (!data || !data.user) {
        setError('服务器返回格式异常，请稍后重试');
        return;
      }

      applyAuthSuccess(
        data as Parameters<typeof applyAuthSuccess>[0]
      );
      setPassword('');
    } catch {
      setError('网络连接异常，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setError('');
    setDemoLoading(true);
    try {
      const res = await fetch('/api/auth/demo', {
        method: 'POST',
        credentials: 'same-origin',
      });
      const data = (await res.json().catch(() => null)) as
        | { error?: string; user?: unknown }
        | null;
      if (!res.ok) {
        setError(
          data?.error ||
            (res.status >= 500 ? '演示服务暂时不可用，请稍后重试' : '演示账号暂不可用')
        );
        return;
      }
      if (!data || !data.user) {
        setError('服务器返回格式异常，请稍后重试');
        return;
      }
      applyAuthSuccess(
        data as Parameters<typeof applyAuthSuccess>[0]
      );
      setPassword('');
    } catch {
      setError('网络连接异常，请稍后重试');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={closeAuthModal}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0B1210]/60 backdrop-blur-[2px] p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="overlay-scroll w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-specimen"
      >
        <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-[var(--border-hairline)]">
          <div className="min-w-0">
            <h3
              id="auth-modal-title"
              className="font-serif text-[19px] font-bold text-[var(--ink-primary)]"
            >
              登录食药明鉴
            </h3>
            <p className="mt-1 text-[13px] text-[var(--ink-secondary)] leading-[1.55] prose-pretty">
              {authModalReason ||
                '登录后解锁实拍视觉识图、自定义 AI 深度解读、多轮追问与多端人群档案云同步。'}
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭登录窗口"
            onClick={closeAuthModal}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] shrink-0 transition-colors duration-150"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* 评委/访客一键演示体验号 */}
          {demoLoginEnabled && (
            <div className="dark-surface relative overflow-hidden rounded-[4px] bg-[#0B1210] p-4 text-[#F6F5F0] border border-[rgba(246,245,240,0.16)] space-y-3">
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-prism-bar-dark" />
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-semibold text-prism-gradient-dark">
                  评审与访客快速体验通道
                </span>
                <span className="text-[11px] text-[rgba(246,245,240,0.7)]">
                  免注册 / 含预置档案
                </span>
              </div>
              <p className="text-[12px] text-[rgba(246,245,240,0.78)] leading-[1.55]">
                无需填写注册信息，一键进入演示账号，即刻测试完整拍照识图、多轮追问与云端药箱同步。
              </p>
              <button
                type="button"
                disabled={demoLoading || submitting}
                onClick={() => void handleDemoLogin()}
                className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[4px] bg-prism-cta text-[13px] font-bold disabled:opacity-50 transition-[filter,transform] duration-150 enabled:active:scale-[0.96]"
              >
                {demoLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                <span>{demoLoading ? '正在登录演示账号…' : '一键体验（演示账号登录）'}</span>
              </button>
            </div>
          )}

          {/* 登录 / 注册 Tab */}
          <div
            role="tablist"
            aria-label="登录或注册"
            className="grid grid-cols-2 border border-[var(--border-hairline)] rounded-[4px] bg-[var(--bg-canvas)] divide-x divide-[var(--border-hairline)]"
          >
            <button
              ref={(el) => {
                tabRefs.current[0] = el;
              }}
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              tabIndex={tab === 'login' ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, 0)}
              onClick={() => {
                setTab('login');
                setError('');
              }}
              className={cn(
                'focus-ring-inset focus-visible:z-10 relative inline-flex items-center justify-center gap-1.5 py-2.5 text-[13px] font-medium transition-colors duration-150',
                tab === 'login'
                  ? 'bg-[#0B1210] text-[#F6F5F0] focus-ring-on-dark'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              )}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>账号登录</span>
            </button>
            <button
              ref={(el) => {
                tabRefs.current[1] = el;
              }}
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              tabIndex={tab === 'register' ? 0 : -1}
              onKeyDown={(e) => handleTabKeyDown(e, 1)}
              onClick={() => {
                setTab('register');
                setError('');
              }}
              className={cn(
                'focus-ring-inset focus-visible:z-10 relative inline-flex items-center justify-center gap-1.5 py-2.5 text-[13px] font-medium transition-colors duration-150',
                tab === 'register'
                  ? 'bg-[#0B1210] text-[#F6F5F0] focus-ring-on-dark'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              )}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>注册新账号</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {tab === 'login' ? (
              <div>
                <label
                  htmlFor="auth-account"
                  className="block text-[13px] font-medium text-[var(--ink-primary)] mb-1.5"
                >
                  用户名或邮箱
                </label>
                <input
                  id="auth-account"
                  name="account"
                  type="text"
                  required
                  maxLength={100}
                  autoComplete="username"
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  placeholder="输入用户名或邮箱"
                  className="w-full h-10 rounded-[4px] border border-[var(--border-strong)] bg-white px-3 text-base sm:text-[14px] text-[var(--ink-primary)]"
                />
              </div>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="auth-username"
                    className="block text-[13px] font-medium text-[var(--ink-primary)] mb-1.5"
                  >
                    用户名（2–20 位中英文或数字）
                  </label>
                  <input
                    id="auth-username"
                    name="username"
                    type="text"
                    required
                    minLength={2}
                    maxLength={20}
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="例如：lin_family"
                    className="w-full h-10 rounded-[4px] border border-[var(--border-strong)] bg-white px-3 text-base sm:text-[14px] text-[var(--ink-primary)]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="auth-displayname"
                      className="block text-[13px] font-medium text-[var(--ink-primary)] mb-1.5"
                    >
                      显示昵称（选填）
                    </label>
                    <input
                      id="auth-displayname"
                      name="displayName"
                      type="text"
                      maxLength={24}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="如：林同学"
                      className="w-full h-10 rounded-[4px] border border-[var(--border-strong)] bg-white px-3 text-base sm:text-[14px] text-[var(--ink-primary)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-[13px] font-medium text-[var(--ink-primary)] mb-1.5"
                    >
                      邮箱（选填）
                    </label>
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      maxLength={100}
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full h-10 rounded-[4px] border border-[var(--border-strong)] bg-white px-3 text-base sm:text-[14px] text-[var(--ink-primary)]"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-[13px] font-medium text-[var(--ink-primary)] mb-1.5"
              >
                密码{tab === 'register' ? '（6–64 位）' : ''}
              </label>
              <input
                id="auth-password"
                name="password"
                type="password"
                required
                minLength={tab === 'register' ? 6 : 1}
                maxLength={64}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入密码"
                className="w-full h-10 rounded-[4px] border border-[var(--border-strong)] bg-white px-3 text-base sm:text-[14px] text-[var(--ink-primary)]"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-[4px] bg-risk-dangerBg border-l-2 border-risk-danger px-3.5 py-2.5 text-[13px] text-[#991B1B] font-medium"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || demoLoading}
              className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[4px] bg-[#0B1210] text-[14px] font-medium text-[#F6F5F0] hover:bg-emeraldLab-700 disabled:opacity-50 transition-[background-color,transform] duration-150 enabled:active:scale-[0.96]"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{tab === 'login' ? '立即登录' : '注册并初始化健康档案'}</span>
            </button>
          </form>

          <p className="border-t border-[var(--border-hairline)] pt-3.5 text-[12px] text-[var(--ink-secondary)] leading-[1.55]">
            端云分层隐私保护：仅人群档案、常备药箱与检测摘要同步至数据库；实拍包装与药盒原图仅留在浏览器本机处理，绝不落盘云端。
          </p>
        </div>
      </div>
    </div>
  );
}
