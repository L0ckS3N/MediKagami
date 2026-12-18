'use client';

import { useEffect, type RefObject } from 'react';
import {
  getLastInputModality,
  isEditableOrNativeSelectElement,
} from '@/lib/focus-modality';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => {
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') {
        return false;
      }
      return !el.hasAttribute('aria-hidden');
    }
  );
}

/**
 * 弹窗 / 抽屉通用无障碍焦点陷阱与关闭后焦点恢复（WCAG 2.1.2 & 2.4.3）
 */
export function useDialogFocusTrap(options: {
  open: boolean;
  containerRef: RefObject<HTMLElement | null>;
  onClose?: () => void;
}) {
  const { open, containerRef, onClose } = options;

  useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    let previouslyMatchedFocusVisible = false;
    try {
      previouslyMatchedFocusVisible = Boolean(
        previouslyFocused?.matches(':focus-visible')
      );
    } catch {
      previouslyMatchedFocusVisible = false;
    }

    const openedByKeyboard =
      getLastInputModality() === 'keyboard' || previouslyMatchedFocusVisible;
    let usedKeyboardNavInside = false;

    const container = containerRef.current;
    if (container) {
      // 若焦点不在弹窗内，将初始焦点移至弹窗首个可聚焦控件（或容器本身）
      if (!container.contains(document.activeElement)) {
        const focusables = getFocusableElements(container);
        if (focusables.length > 0) {
          focusables[0].focus({ preventScroll: true });
        } else {
          container.focus({ preventScroll: true });
        }
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && onClose) {
        event.preventDefault();
        event.stopPropagation();
        // 鼠标打开且未在弹窗内使用键盘导航时，关闭前清除弹窗内焦点，避免退场动画期间闪烁焦点框
        if (!openedByKeyboard && !usedKeyboardNavInside) {
          const active = document.activeElement;
          const root = containerRef.current;
          if (active instanceof HTMLElement && (!root || root.contains(active))) {
            active.blur();
          }
        }
        onClose();
        return;
      }

      if (
        event.key === 'Tab' ||
        (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(
          event.key
        ) &&
          !isEditableOrNativeSelectElement(document.activeElement))
      ) {
        usedKeyboardNavInside = true;
      }

      if (event.key !== 'Tab') return;
      const root = containerRef.current;
      if (!root) return;

      const focusables = getFocusableElements(root);
      if (focusables.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (!active || active === first || !root.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      const active = document.activeElement;
      const focusStillInsideOrBody =
        !active ||
        active === document.body ||
        active === document.documentElement ||
        Boolean(container?.contains(active));

      if (openedByKeyboard || usedKeyboardNavInside) {
        if (
          focusStillInsideOrBody &&
          previouslyFocused &&
          previouslyFocused.isConnected
        ) {
          previouslyFocused.focus({ preventScroll: true });
        }
      } else if (active instanceof HTMLElement && container?.contains(active)) {
        active.blur();
      }
    };
  }, [open, containerRef, onClose]);
}
