'use client';

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

interface MediKagamiMarkProps {
  /** 尺寸档位：sm（导航徽章/页脚/正文）、md（中号标题/海报）、lg（首屏大字标） */
  size?: 'sm' | 'md' | 'lg';
  /** 深浅背景适配 */
  tone?: 'light' | 'dark';
  /** 是否显示底部精致的 A···I 光学折射连线提示 */
  showPrismUnderline?: boolean;
  className?: string;
}

/**
 * 品牌定制艺术字标：MediK [A] gam [I]
 * 巧妙从日语罗马音「Kagami（鏡 / 明鉴）」中以定制高对比衬线 + 光学菱晶艺术字凸显 “A · I”
 */
export function MediKagamiMark({
  size = 'sm',
  tone = 'light',
  showPrismUnderline = false,
  className,
}: MediKagamiMarkProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `mk-prism-${uid}`;

  const sizing = {
    sm: {
      text: 'text-[13px] tracking-[-0.025em]',
      aClass: 'h-[13.5px] w-[11px] -mx-[0.5px] translate-y-[0.5px]',
      iClass: 'h-[13.5px] w-[6px] -ml-[0.5px] translate-y-[0.5px]',
    },
    md: {
      text: 'text-[16px] tracking-[-0.025em]',
      aClass: 'h-[16.5px] w-[13.5px] -mx-[0.5px] translate-y-[0.5px]',
      iClass: 'h-[16.5px] w-[7.5px] -ml-[0.5px] translate-y-[0.5px]',
    },
    lg: {
      text: 'text-[28px] sm:text-[32px] tracking-[-0.03em]',
      aClass: 'h-[29px] sm:h-[33px] w-[24px] sm:w-[27px] -mx-[1px] translate-y-[1px]',
      iClass: 'h-[29px] sm:h-[33px] w-[12.5px] sm:w-[14px] -ml-[1px] translate-y-[1px]',
    },
  }[size];

  const baseColor = tone === 'dark' ? 'text-white/92' : 'text-[#13221D]';
  const stopStart = tone === 'dark' ? '#34D399' : '#0A5E45';
  const stopMid = tone === 'dark' ? '#6EE7B7' : '#10B981';
  const stopEnd = tone === 'dark' ? '#FBBF24' : '#D98200';

  return (
    <span
      className={cn(
        'relative inline-flex items-baseline font-semibold select-none leading-none',
        sizing.text,
        baseColor,
        className
      )}
      title="MediKagami · 镜鉴 AI"
      aria-label="MediKagami"
    >
      {/* 共享线性渐变定义 */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={stopStart} />
            <stop offset="55%" stopColor={stopMid} />
            <stop offset="100%" stopColor={stopEnd} />
          </linearGradient>
        </defs>
      </svg>

      <span>MediK</span>

      {/* 定制艺术字 A：严丝合缝贴合基线 + 高对比斜体衬线 + 光学菱晶横心 */}
      <span className="sr-only">A</span>
      <svg
        viewBox="1.5 0 24.5 31"
        className={cn('inline-block shrink-0 overflow-visible', sizing.aClass)}
        aria-hidden="true"
      >
        <path
          d="M 3.6 30 L 14.5 4.8"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M 14.0 4.4 L 23.0 30 L 18.8 30 L 12.4 10.4 Z"
          fill={`url(#${gradId})`}
        />
        <path
          d="M 2.0 30 L 7.6 30 M 16.8 30 L 25.2 30"
          stroke={`url(#${gradId})`}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M 13.0 18.8 L 16.2 21.8 L 13.0 24.8 L 9.8 21.8 Z"
          fill={stopEnd}
        />
        <circle cx="14.6" cy="2.6" r="1.5" fill={stopEnd} />
      </svg>

      <span>gam</span>

      {/* 定制艺术字 I：微斜镜柱 + 顶部四芒镜光星 */}
      <span className="sr-only">I</span>
      <svg
        viewBox="2.5 0 11.5 31"
        className={cn('inline-block shrink-0 overflow-visible', sizing.iClass)}
        aria-hidden="true"
      >
        <path
          d="M 9.2 1.2 L 10.3 4.4 L 13.4 5.5 L 10.3 6.6 L 9.2 9.8 L 8.1 6.6 L 5.0 5.5 L 8.1 4.4 Z"
          fill={stopEnd}
        />
        <path
          d="M 7.2 12.2 L 11.1 12.2 L 8.2 30 L 4.3 30 Z"
          fill={`url(#${gradId})`}
        />
        <path
          d="M 5.0 12.6 L 12.2 12.6 M 2.6 30 L 10.4 30"
          stroke={`url(#${gradId})`}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>

      {showPrismUnderline && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-2 right-0 left-[46%] h-[2px] rounded-full bg-gradient-to-r from-emerald-500/80 via-amber-400/90 to-emerald-500/80"
        />
      )}
    </span>
  );
}
