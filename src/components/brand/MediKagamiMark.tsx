'use client';

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

interface MediKagamiMarkProps {
  /** 尺寸档位：sm（导航徽章/页脚）、md（正文/海报）、lg（大标题展示） */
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
      text: 'text-[13px] tracking-[-0.02em]',
      aClass: 'h-[15px] w-[14px] -mx-[0.5px] -translate-y-[1px]',
      iClass: 'h-[15px] w-[8px] -ml-[0.5px] -translate-y-[1px]',
    },
    md: {
      text: 'text-[17px] tracking-[-0.025em]',
      aClass: 'h-[20px] w-[18px] -mx-[0.5px] -translate-y-[1.5px]',
      iClass: 'h-[20px] w-[10px] -ml-[0.5px] -translate-y-[1.5px]',
    },
    lg: {
      text: 'text-[26px] sm:text-[30px] tracking-[-0.03em]',
      aClass: 'h-[31px] sm:h-[36px] w-[28px] sm:w-[32px] mx-[0.5px] -translate-y-[2.5px]',
      iClass: 'h-[31px] sm:h-[36px] w-[14px] sm:w-[16px] -translate-y-[2.5px]',
    },
  }[size];

  const baseColor = tone === 'dark' ? 'text-white/90' : 'text-[#13221D]';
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
      aria-label="MediKagami (AI)"
    >
      {/* 共享线性渐变定义（零宽高隐藏 SVG） */}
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

      {/* 定制艺术字 A：高对比度斜体衬线 + 光学菱晶横心 */}
      <svg
        viewBox="0 0 28 32"
        className={cn('inline-block shrink-0 overflow-visible', sizing.aClass)}
        aria-hidden="true"
      >
        {/* 左细斜笔画 */}
        <path
          d="M 3.5 28.5 L 15.2 4.2"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        {/* 右雕塑粗斜笔画 */}
        <path
          d="M 14.6 3.8 L 23.6 28.5 L 19.6 28.5 L 13.0 9.4 Z"
          fill={`url(#${gradId})`}
        />
        {/* 衬线底座 */}
        <path
          d="M 1.5 28.5 L 7.8 28.5 M 17.5 28.5 L 26.2 28.5"
          stroke={`url(#${gradId})`}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        {/* 悬浮光学菱晶横心（替代传统死板横杠） */}
        <path
          d="M 13.6 17.4 L 16.9 20.4 L 13.6 23.4 L 10.3 20.4 Z"
          fill={stopEnd}
        />
        {/* 顶点微光星点 */}
        <circle cx="15.2" cy="2.2" r="1.5" fill={stopEnd} />
      </svg>

      <span>gam</span>

      {/* 定制艺术字 I：微斜镜柱 + 顶部四芒镜光星 */}
      <svg
        viewBox="0 0 16 32"
        className={cn('inline-block shrink-0 overflow-visible', sizing.iClass)}
        aria-hidden="true"
      >
        {/* 顶部四芒光学星辉 */}
        <path
          d="M 9.6 1.2 L 10.7 4.4 L 13.8 5.5 L 10.7 6.6 L 9.6 9.8 L 8.5 6.6 L 5.4 5.5 L 8.5 4.4 Z"
          fill={stopEnd}
        />
        {/* 微斜雕塑衬线竖笔 */}
        <path
          d="M 7.6 11.8 L 11.4 11.8 L 8.6 28.5 L 4.8 28.5 Z"
          fill={`url(#${gradId})`}
        />
        {/* 上下精致衬线 */}
        <path
          d="M 5.4 12.2 L 12.6 12.2 M 2.8 28.5 L 10.8 28.5"
          stroke={`url(#${gradId})`}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>

      {showPrismUnderline && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1.5 right-0 left-[44%] h-[2px] rounded-full bg-gradient-to-r from-emerald-500/80 via-amber-400/90 to-emerald-500/80"
        />
      )}
    </span>
  );
}
