'use client';

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

interface KagamiSealProps {
  className?: string;
  tone?: 'light' | 'dark';
}

/**
 * 定制品牌几何镜印：双半圆光学分镜（明面 / 透视暗面）与绿→琥珀→橙折光中轴，
 * 呼应「食药明鉴 / Kagami（鏡）」的分镜透视与光学棱镜折射内核。
 */
export function KagamiSeal({ className, tone = 'light' }: KagamiSealProps) {
  const uid = useId().replace(/:/g, '');
  const axisGradId = `kagami-axis-${uid}`;
  const coreGradId = `kagami-core-${uid}`;

  const strokeMain = tone === 'dark' ? '#F6F5F0' : '#0F1916';
  const fillDarkHalf = tone === 'dark' ? '#162822' : '#0B1210';
  const coreHalo = tone === 'dark' ? '#0B1210' : '#FCFBF8';

  const stop0 = tone === 'dark' ? '#34D399' : '#0A6248';
  const stop1 = tone === 'dark' ? '#10B981' : '#10B981';
  const stop2 = tone === 'dark' ? '#FBBF24' : '#F5A61A';
  const stop3 = tone === 'dark' ? '#FB923C' : '#EA5E0C';

  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={cn('h-7 w-7 shrink-0', className)}
    >
      <defs>
        <linearGradient
          id={axisGradId}
          x1="14"
          y1="1.5"
          x2="14"
          y2="26.5"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={stop0} />
          <stop offset="36%" stopColor={stop1} />
          <stop offset="68%" stopColor={stop2} />
          <stop offset="100%" stopColor={stop3} />
        </linearGradient>
        <linearGradient
          id={coreGradId}
          x1="11.5"
          y1="11.5"
          x2="16.5"
          y2="16.5"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={stop1} />
          <stop offset="50%" stopColor={stop2} />
          <stop offset="100%" stopColor={stop3} />
        </linearGradient>
      </defs>

      {/* 外框：建筑细线方框 */}
      <rect
        x="1.25"
        y="1.25"
        width="25.5"
        height="25.5"
        rx="2.5"
        stroke={strokeMain}
        strokeWidth="1.4"
      />
      {/* 右半光学暗房透视镜面 */}
      <path d="M14 5.5A8.5 8.5 0 0 1 14 22.5V5.5Z" fill={fillDarkHalf} />
      {/* 完整光学镜环 */}
      <circle
        cx="14"
        cy="14"
        r="8.5"
        stroke={strokeMain}
        strokeWidth="1.4"
      />
      {/* 中央绿→琥珀→橙折射垂直光轴 */}
      <line
        x1="14"
        y1="1.5"
        x2="14"
        y2="26.5"
        stroke={`url(#${axisGradId})`}
        strokeWidth="1.75"
      />
      {/* 镜心折光焦核 */}
      <circle
        cx="14"
        cy="14"
        r="2.35"
        fill={`url(#${coreGradId})`}
        stroke={coreHalo}
        strokeWidth="0.6"
      />
    </svg>
  );
}

interface MediKagamiMarkProps {
  size?: 'sm' | 'md' | 'lg';
  tone?: 'light' | 'dark';
  showPrismUnderline?: boolean;
  className?: string;
}

/**
 * 定制光学棱镜字标：MediK [A] gam [I]
 * - 正体建筑几何字形与无衬线大写字高（0.76em）及底基线严格对齐，随字号自适应缩放
 * - A 采用「左 2.6u 明面细光束 + 右 3.8u 暗面折光主干 + 内嵌对称悬浮梯形暖橙折光横棱」，零色界重叠
 * - I 采用「收窄精致顶底檐 + 25° 折光斜切断口 + 琥珀橙棱冠」，自然衔接 gam 字腰并保持清晰大写 I 识别度
 * - 绿 → 翡翠 → 琥珀金 → 暖橙连续光谱贯穿 A···I，底部微细折光线精准锚定 A 至 I，点题 “AI”
 */
export function MediKagamiMark({
  size = 'sm',
  tone = 'light',
  showPrismUnderline = true,
  className,
}: MediKagamiMarkProps) {
  const uid = useId().replace(/:/g, '');
  const aStemGradId = `mk-a-stem-${uid}`;
  const aBarGradId = `mk-a-bar-${uid}`;
  const iShaftGradId = `mk-i-shaft-${uid}`;
  const iCrownGradId = `mk-i-crown-${uid}`;

  const sizing = {
    sm: {
      text: 'text-[14px] tracking-[-0.02em]',
      rail: '-bottom-[4px] h-[1.5px]',
    },
    md: {
      text: 'text-[16px] tracking-[-0.022em]',
      rail: '-bottom-[4.5px] h-[1.75px]',
    },
    lg: {
      text: 'text-[28px] sm:text-[32px] tracking-[-0.03em]',
      rail: '-bottom-[7px] h-[2px]',
    },
  }[size];

  const baseColor = tone === 'dark' ? 'text-[#F6F5F0]' : 'text-[var(--ink-primary)]';

  // 通透绿 → 翡翠 → 琥珀金 → 暖橙光学折射光谱
  const emeraldDeep = tone === 'dark' ? '#10B981' : '#0A6248';
  const emeraldMid = tone === 'dark' ? '#34D399' : '#10B981';
  const amberGold = tone === 'dark' ? '#FBBF24' : '#F5A61A';
  const orangePeak = tone === 'dark' ? '#FB923C' : '#EA5E0C';
  const orangeDeep = tone === 'dark' ? '#F97316' : '#E55A0A';

  return (
    <span
      className={cn(
        'inline-flex items-baseline font-sans font-semibold leading-none',
        sizing.text,
        baseColor,
        className
      )}
      title="MediKagami · 食药明鉴 AI"
      aria-label="MediKagami"
    >
      <span>MediK</span>

      {/* 包裹 A·gam·I，让底部绿→橙折射细线在任何字号和字体下都精准贴合 A 到 I */}
      <span className="relative inline-flex items-baseline">
        {/* 定制光学棱镜字形 A（底基线严格落于 y=20，独立内嵌 defs 适配 Safari 与长图导出） */}
        <span className="sr-only">A</span>
        <svg
          viewBox="0 0 21 20"
          fill="none"
          className="inline-block shrink-0 overflow-visible h-[0.76em] w-[0.80em] mx-[0.03em]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id={aStemGradId}
              x1="4"
              y1="20"
              x2="15"
              y2="0.2"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={emeraldDeep} />
              <stop offset="36%" stopColor={emeraldMid} />
              <stop offset="68%" stopColor={amberGold} />
              <stop offset="100%" stopColor={orangePeak} />
            </linearGradient>
            <linearGradient
              id={aBarGradId}
              x1="6.8"
              y1="15"
              x2="13.0"
              y2="15"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={amberGold} />
              <stop offset="100%" stopColor={orangeDeep} />
            </linearGradient>
          </defs>

          {/* 单路径精密几何 A 主体：左 2.6u 明面入光细笔 + 右 3.8u 暗面折光粗柱，内外壁严格平行 */}
          <path
            d="M 0.8 20 L 9.1 0.2 H 11.9 L 20.2 20 H 16.4 L 9.9 4.5 L 3.4 20 Z"
            fill={`url(#${aStemGradId})`}
          />
          {/* 悬浮对称梯形折光横棱：与左右内壁保持等距 1.85u 精密光学留缝，无重叠色界 */}
          <path
            d="M 7.85 13.8 H 11.95 L 13.0 16.3 H 6.8 Z"
            fill={`url(#${aBarGradId})`}
          />
        </svg>

        <span>gam</span>

        {/* 定制光学折光柱 I（底基线落于 y=20，收窄建筑顶底檐 + 25° 折光斜切断口） */}
        <span className="sr-only">I</span>
        <svg
          viewBox="0 0 11 20"
          fill="none"
          className="inline-block shrink-0 overflow-visible h-[0.76em] w-[0.42em] ml-[0.04em]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id={iShaftGradId}
              x1="5.5"
              y1="20"
              x2="5.5"
              y2="7.5"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={emeraldDeep} />
              <stop offset="52%" stopColor={emeraldMid} />
              <stop offset="100%" stopColor={amberGold} />
            </linearGradient>
            <linearGradient
              id={iCrownGradId}
              x1="1.8"
              y1="6.8"
              x2="9.2"
              y2="0.2"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={amberGold} />
              <stop offset="100%" stopColor={orangeDeep} />
            </linearGradient>
          </defs>

          {/* 上段棱镜冠：纤细建筑顶檐 + 斜切入光面（琥珀金 → 暖橙） */}
          <path
            d="M 1.8 0.2 H 9.2 V 1.85 H 7.25 V 5.3 L 3.75 6.95 V 1.85 H 1.8 Z"
            fill={`url(#${iCrownGradId})`}
          />
          {/* 下段主折光柱：25° 斜切衔接 + 纤细建筑底檐（深祖母绿 → 亮翡翠 → 琥珀金） */}
          <path
            d="M 3.75 9.15 L 7.25 7.5 V 18.35 H 9.2 V 20.0 H 1.8 V 18.35 H 3.75 Z"
            fill={`url(#${iShaftGradId})`}
          />
        </svg>

        {showPrismUnderline && (
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-x-0 rounded-full opacity-85 transition-opacity duration-200 group-hover:opacity-100',
              sizing.rail,
              tone === 'dark' ? 'bg-prism-bar-dark' : 'bg-prism-bar'
            )}
          />
        )}
      </span>
    </span>
  );
}
