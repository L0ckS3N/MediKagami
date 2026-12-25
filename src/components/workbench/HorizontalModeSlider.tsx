'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { Flame, GripHorizontal, Pill, Utensils } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ScanMode } from '@/types/medilens';

interface ModeOption {
  id: ScanMode;
  label: string;
  shortDesc: string;
  Icon: typeof Utensils;
}

export const WORKBENCH_MODES: ModeOption[] = [
  {
    id: 'food',
    label: '食品配料',
    shortDesc: '包装配料与 GB 2760 添加剂核验',
    Icon: Utensils,
  },
  {
    id: 'meal',
    label: '餐食热量',
    shortDesc: '餐盘热量拆解与今日饮食账本',
    Icon: Flame,
  },
  {
    id: 'drug',
    label: '多药检测',
    shortDesc: '复方叠药与家庭药箱食药扫雷',
    Icon: Pill,
  },
];

interface HorizontalModeSliderProps {
  value: ScanMode;
  onChange: (mode: ScanMode) => void;
  className?: string;
}

/**
 * 横向可拖动的三功能模式选择器（支持鼠标/触控横向拖动滑块、单点直选与左右方向键无障碍切换）。
 */
export function HorizontalModeSlider({
  value,
  onChange,
  className,
}: HorizontalModeSliderProps) {
  const prefersReducedMotion = useReducedMotion();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [segmentWidth, setSegmentWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startClientX: number;
    startThumbX: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startClientX: 0,
    startThumbX: 0,
    moved: false,
  });

  const activeIdx = Math.max(
    0,
    WORKBENCH_MODES.findIndex((m) => m.id === value)
  );
  const visualIdx = previewIdx ?? activeIdx;
  const x = useMotionValue(0);

  // 测量轨道单段宽度（响应式跟随侧边栏宽度变化）
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    const measure = () => {
      const innerWidth = el.clientWidth - 8; // 扣除左右各 4px padding
      if (innerWidth > 0) {
        const nextSeg = innerWidth / WORKBENCH_MODES.length;
        setSegmentWidth(nextSeg);
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 非拖动状态下将滑块弹簧对齐至当前激活索引
  useEffect(() => {
    if (dragging || segmentWidth <= 0) return;
    const targetX = activeIdx * segmentWidth;
    if (prefersReducedMotion) {
      x.set(targetX);
      return;
    }
    const controls = animate(x, targetX, {
      type: 'spring',
      duration: 0.35,
      bounce: 0,
    });
    return () => controls.stop();
  }, [activeIdx, dragging, prefersReducedMotion, segmentWidth, x]);

  const clampX = useCallback(
    (rawX: number) => {
      const max = segmentWidth * (WORKBENCH_MODES.length - 1);
      return Math.max(0, Math.min(max, rawX));
    },
    [segmentWidth]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (segmentWidth <= 0) return;
    const el = trackRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const clickOffsetX = e.clientX - rect.left - 4;
    const clickedIdx = Math.max(
      0,
      Math.min(WORKBENCH_MODES.length - 1, Math.floor(clickOffsetX / segmentWidth))
    );

    const currentThumbX = x.get();
    const pressedOnThumb =
      clickOffsetX >= currentThumbX && clickOffsetX <= currentThumbX + segmentWidth;

    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startThumbX: pressedOnThumb ? currentThumbX : clickedIdx * segmentWidth,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active || segmentWidth <= 0) return;

    const deltaX = e.clientX - state.startClientX;
    if (!state.moved && Math.abs(deltaX) > 4) {
      state.moved = true;
      setDragging(true);
      if (state.pointerId !== null && !e.currentTarget.hasPointerCapture(state.pointerId)) {
        e.currentTarget.setPointerCapture(state.pointerId);
      }
    }

    if (state.moved) {
      const nextX = clampX(state.startThumbX + deltaX);
      x.set(nextX);
      const nearest = Math.round(nextX / segmentWidth);
      setPreviewIdx(nearest);
    }
  };

  const lastDragEndAtRef = useRef(0);

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active) return;

    const wasDragged = state.moved;
    try {
      if (
        state.pointerId !== null &&
        e.currentTarget.hasPointerCapture(state.pointerId)
      ) {
        e.currentTarget.releasePointerCapture(state.pointerId);
      }
    } catch {
      // pointer capture may already be released on pointercancel
    }

    dragStateRef.current.active = false;
    dragStateRef.current.pointerId = null;
    dragStateRef.current.moved = false;
    if (wasDragged) {
      lastDragEndAtRef.current = performance.now();
    }
    setDragging(false);
    setPreviewIdx(null);

    if (!wasDragged || segmentWidth <= 0) return;

    const targetIdx = Math.max(
      0,
      Math.min(WORKBENCH_MODES.length - 1, Math.round(x.get() / segmentWidth))
    );
    const nextMode = WORKBENCH_MODES[targetIdx]?.id;
    if (nextMode && nextMode !== value) {
      onChange(nextMode);
    } else if (prefersReducedMotion) {
      x.set(activeIdx * segmentWidth);
    } else {
      animate(x, activeIdx * segmentWidth, {
        type: 'spring',
        duration: 0.3,
        bounce: 0,
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % WORKBENCH_MODES.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + WORKBENCH_MODES.length) % WORKBENCH_MODES.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = WORKBENCH_MODES.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      onChange(WORKBENCH_MODES[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const activeMeta = WORKBENCH_MODES[visualIdx] ?? WORKBENCH_MODES[0];

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-[var(--ink-secondary)]">
        <span className="font-semibold text-[var(--ink-primary)]">检测模式</span>
        <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--ink-secondary)]">
          <GripHorizontal className="h-3 w-3 text-emeraldLab-700" strokeWidth={2} />
          <span>横向拖动或点选</span>
        </span>
      </div>

      {/* 横向拖动轨道 */}
      <div
        ref={trackRef}
        role="tablist"
        aria-label="横向拖动切换检测功能模式"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        style={{ touchAction: 'pan-y' }}
        className={cn(
          'relative grid grid-cols-3 p-1 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] select-none',
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        )}
      >
        {/* 可拖动黑曜石折光滑块 */}
        <motion.div
          aria-hidden="true"
          style={{
            x,
            width: segmentWidth > 0 ? segmentWidth : 'calc((100% - 8px) / 3)',
          }}
          className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-[6px] bg-[#0B1210] shadow-sm overflow-hidden"
        >
          {/* 顶部微型物理抓握刻纹 */}
          <span className="absolute top-1 left-1/2 -translate-x-1/2 h-[2px] w-5 rounded-full bg-[rgba(246,245,240,0.28)]" />
          {/* 底部绿→琥珀→橙棱镜光条 */}
          <span className="absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark" />
        </motion.div>

        {WORKBENCH_MODES.map((mode, idx) => {
          const isSelected = idx === visualIdx;
          const Icon = mode.Icon;
          return (
            <button
              key={mode.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              aria-selected={mode.id === value}
              tabIndex={mode.id === value ? 0 : -1}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              onClick={(e) => {
                // 仅过滤刚结束的鼠标拖动尾随点击；键盘 Enter/Space 触发的点击（detail === 0）始终放行
                const isTrailingDragClick =
                  e.detail !== 0 &&
                  performance.now() - lastDragEndAtRef.current < 120;
                if (!isTrailingDragClick && mode.id !== value) {
                  onChange(mode.id);
                }
              }}
              className={cn(
                'focus-ring-inset focus-visible:z-20 relative z-10 flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-[7px] text-center transition-colors duration-150 min-w-0',
                isSelected
                  ? 'text-[#F6F5F0] focus-ring-on-dark'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              )}
            >
              <Icon
                className={cn(
                  'h-3.5 w-3.5 shrink-0 transition-colors duration-150',
                  isSelected
                    ? mode.id === 'meal'
                      ? 'text-[#FB923C]'
                      : mode.id === 'drug'
                      ? 'text-[#FBBF24]'
                      : 'text-[#34D399]'
                    : 'text-[var(--ink-secondary)]'
                )}
                strokeWidth={1.9}
              />
              <span className="text-[11.5px] font-semibold leading-none tracking-[-0.01em] whitespace-nowrap">
                {mode.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* 当前功能一句话提示 */}
      <p className="px-0.5 text-[11px] text-[var(--ink-secondary)] truncate">
        {activeMeta.shortDesc}
      </p>
    </div>
  );
}

interface MobileGeminiModeSwitcherProps {
  value: ScanMode;
  onChange: (mode: ScanMode) => void;
  layoutId?: string;
  className?: string;
}

/**
 * 手机端 Gemini 风格底部模式切换条：悬浮于底部对话框上方，选中项呈克制高光胶囊，未选项为纯文本。
 */
export function MobileGeminiModeSwitcher({
  value,
  onChange,
  layoutId = 'mobileGeminiModePill',
  className,
}: MobileGeminiModeSwitcherProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % WORKBENCH_MODES.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + WORKBENCH_MODES.length) % WORKBENCH_MODES.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = WORKBENCH_MODES.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      onChange(WORKBENCH_MODES[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div
      role="tablist"
      aria-label="切换检测功能模式"
      className={cn('inline-flex items-center justify-center gap-1.5', className)}
    >
      {WORKBENCH_MODES.map((mode, idx) => {
        const isSelected = mode.id === value;
        return (
          <button
            key={mode.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            tabIndex={isSelected ? 0 : -1}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            onClick={() => {
              if (mode.id !== value) onChange(mode.id);
            }}
            className={cn(
              'relative inline-flex items-center justify-center h-9 px-4 rounded-full text-[13px] leading-none whitespace-nowrap select-none transition-[color,transform] duration-150 enabled:active:scale-[0.96]',
              isSelected
                ? 'font-semibold text-[var(--ink-primary)]'
                : 'font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            )}
          >
            {isSelected && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[0_1px_3px_rgba(11,18,16,0.08),0_4px_12px_-4px_rgba(11,18,16,0.12)] overflow-hidden"
              >
                <span className="absolute inset-x-3.5 bottom-0 h-[1.5px] rounded-full bg-prism-bar opacity-85" />
              </motion.span>
            )}
            <span className="relative z-10">{mode.label}</span>
          </button>
        );
      })}
    </div>
  );
}
