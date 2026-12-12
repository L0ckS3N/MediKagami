'use client';

import React, { useEffect, useState } from 'react';
import {
  Cloud,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { useMediLensStore } from '@/store/useMediLensStore';
import { cn } from '@/lib/utils';

export function AuthModal() {
  const {
    authModalOpen,
    authModalReason,
    demoLoginEnabled,
    closeAuthModal,
    applyAuthSuccess,
  } = useMediLensStore();

  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [account, setAccount] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  useEffect(() => {
    if (!authModalOpen) return;
    setError('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, closeAuthModal]);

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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || '操作失败，请检查填写内容');
        return;
      }

      applyAuthSuccess(data);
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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || '演示账号暂不可用');
        return;
      }
      applyAuthSuccess(data);
    } catch {
      setError('网络连接异常，请稍后重试');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div
      onClick={closeAuthModal}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[28px] bg-ivory p-6 shadow-2xl border border-black/10 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-[#0F1916]">
              登录食药明鉴 · MediKagami
            </h3>
            <p className="mt-1 text-xs text-[#5B6B65] leading-relaxed">
              {authModalReason ||
                '登录后即可解锁实拍视觉识图、自定义 AI 深度解读、多轮追问与多端家庭档案云同步。'}
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭登录窗口"
            onClick={closeAuthModal}
            className="rounded-lg p-1.5 text-[#5B6B65] hover:bg-black/5 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 评委/访客一键演示体验号 */}
        {demoLoginEnabled && (
          <div className="rounded-2xl bg-gradient-to-br from-[#0F1916] to-[#173028] p-4 text-white space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                评审 / 访客快速体验通道
              </span>
              <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-[10px] text-white/80">
                免注册 · 含预置家庭档案
              </span>
            </div>
            <p className="text-[11px] text-white/75 leading-relaxed">
              无需填写注册信息，一键进入演示体验账号，即刻测试完整拍照识图、多轮追问与云端药箱同步。
            </p>
            <button
              type="button"
              disabled={demoLoading || submitting}
              onClick={() => void handleDemoLogin()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emeraldLab-500 px-4 py-2.5 text-xs font-bold text-[#06241B] hover:bg-emerald-400 disabled:opacity-60 transition-colors"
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
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-alabaster p-1 border border-black/[0.06]">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError('');
            }}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all',
              tab === 'login'
                ? 'bg-white text-[#0F1916] shadow-sm'
                : 'text-[#5B6B65] hover:text-[#0F1916]'
            )}
          >
            <KeyRound className="h-3.5 w-3.5" />
            账号登录
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError('');
            }}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all',
              tab === 'register'
                ? 'bg-white text-[#0F1916] shadow-sm'
                : 'text-[#5B6B65] hover:text-[#0F1916]'
            )}
          >
            <UserPlus className="h-3.5 w-3.5" />
            注册新账号
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {tab === 'login' ? (
            <div>
              <label className="block text-xs font-medium text-[#2E3C37] mb-1">
                用户名或邮箱
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder="输入用户名或邮箱（演示号：demo）"
                className="w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm focus:border-emeraldLab-600 focus:outline-none"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-[#2E3C37] mb-1">
                  用户名（2~20位中英文/数字）
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="例如：lin_family"
                  className="w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm focus:border-emeraldLab-600 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[#2E3C37] mb-1">
                    显示昵称（选填）
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="如：林同学"
                    className="w-full rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm focus:border-emeraldLab-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2E3C37] mb-1">
                    邮箱（选填）
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm focus:border-emeraldLab-600 focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-[#2E3C37] mb-1">
              密码{tab === 'register' ? '（至少 6 位）' : ''}
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="请输入密码"
              className="w-full rounded-xl border border-black/15 bg-white px-3.5 py-2.5 text-sm focus:border-emeraldLab-600 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || demoLoading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F1916] px-4 py-2.5 text-sm font-semibold text-white hover:bg-emeraldLab-700 disabled:opacity-60 transition-colors"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{tab === 'login' ? '立即登录' : '注册并自动初始化家庭档案'}</span>
          </button>
        </form>

        {/* 端云分层隐私声明 */}
        <div className="rounded-2xl bg-emeraldLab-50/75 border border-emeraldLab-500/20 p-3 text-[11px] text-emeraldLab-900 space-y-1 leading-relaxed">
          <p className="font-semibold inline-flex items-center gap-1">
            <Cloud className="h-3.5 w-3.5 shrink-0" />
            端云分层隐私保护
          </p>
          <p className="inline-flex items-start gap-1 text-emeraldLab-900/85">
            <Lock className="h-3 w-3 shrink-0 mt-0.5" />
            <span>
              仅家庭档案、在服药箱与检测摘要加密存于数据库实现多端同步；您上传的实拍包装与药盒原图仅在浏览器本地处理，绝不落盘云端。
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
