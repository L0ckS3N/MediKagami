'use client';

import React, { useRef } from 'react';
import {
  motion,
  useScroll,
  useTransform,
} from 'framer-motion';
import { useHydratedReducedMotion } from '@/lib/use-hydrated-reduced-motion';
import { cn } from '@/lib/utils';

interface ScrollDepthSectionProps {
  id?: string;
  sectionClassName?: string;
  innerClassName?: string;
  /** 置于外层全宽 <section> 内的装饰元素（如顶部棱镜细线），不随内层内容缩放 */
  chrome?: React.ReactNode;
  /** 禁用向上划出顶部的淡出（适用于页尾最后一个区块） */
  disableTopExit?: boolean;
  /** 禁用向下划出底部的淡出（适用于页首第一个区块） */
  disableBottomExit?: boolean;
  children: React.ReactNode;
}

function ScrollDepthMotionSection({
  id,
  sectionClassName,
  innerClassName,
  chrome,
  disableTopExit = false,
  disableBottomExit = false,
  children,
}: ScrollDepthSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);

  // 向下滑时：区块底边越过视口 32% 线 -> 离开顶边（0 -> 1）
  const { scrollYProgress: topExitProgress } = useScroll({
    target: sectionRef,
    offset: ['end 32%', 'end start'],
  });

  // 向上滑（及初次进入）时：区块顶边从视口底边 -> 升至 72% 线（0 -> 1，反转后 1 -> 0 为底部离场度）
  const { scrollYProgress: bottomEnterProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'start 72%'],
  });

  const opacity = useTransform(
    [topExitProgress, bottomEnterProgress],
    ([topRaw, bottomRaw]: number[]) => {
      const topExit = disableTopExit ? 0 : topRaw;
      const bottomExit = disableBottomExit ? 0 : 1 - bottomRaw;
      const exit = Math.max(topExit, bottomExit);
      if (exit <= 0) return 1;
      if (exit >= 1) return 0.42;
      return 1 - 0.58 * Math.pow(exit, 1.35);
    }
  );

  const scale = useTransform(
    [topExitProgress, bottomEnterProgress],
    ([topRaw, bottomRaw]: number[]) => {
      const topExit = disableTopExit ? 0 : topRaw;
      const bottomExit = disableBottomExit ? 0 : 1 - bottomRaw;
      const exit = Math.max(topExit, bottomExit);
      return 1 - 0.04 * exit;
    }
  );

  const y = useTransform(
    [topExitProgress, bottomEnterProgress],
    ([topRaw, bottomRaw]: number[]) => {
      const topExit = disableTopExit ? 0 : topRaw;
      const bottomExit = disableBottomExit ? 0 : 1 - bottomRaw;
      return (bottomExit - topExit) * 28;
    }
  );

  return (
    <section ref={sectionRef} id={id} className={cn('relative', sectionClassName)}>
      {chrome}
      <motion.div
        className={innerClassName}
        style={{
          opacity,
          scale,
          y,
          transformOrigin: '50% 50%',
        }}
      >
        {children}
      </motion.div>
    </section>
  );
}

/**
 * 双向光学景深进退场容器：
 * - 外层 <section> 保持 100% 全宽背景与建筑细线不产生侧边漏白；
 * - 向下滑出顶部（底边 32% → 0%）与向上滑出底部（顶边 72% → 100%）对称执行轻微淡出与景深沉降；
 * - 区块处于主阅读区时保持 100% 清晰无变形；系统开启 prefers-reduced-motion 时不挂载滚动监听。
 */
export function ScrollDepthSection({
  id,
  sectionClassName,
  innerClassName,
  chrome,
  disableTopExit = false,
  disableBottomExit = false,
  children,
}: ScrollDepthSectionProps) {
  const prefersReducedMotion = useHydratedReducedMotion();

  if ((disableTopExit && disableBottomExit) || prefersReducedMotion) {
    return (
      <section id={id} className={cn('relative', sectionClassName)}>
        {chrome}
        <div className={innerClassName}>{children}</div>
      </section>
    );
  }

  return (
    <ScrollDepthMotionSection
      id={id}
      sectionClassName={sectionClassName}
      innerClassName={innerClassName}
      chrome={chrome}
      disableTopExit={disableTopExit}
      disableBottomExit={disableBottomExit}
    >
      {children}
    </ScrollDepthMotionSection>
  );
}
