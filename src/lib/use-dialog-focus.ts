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

interface ActiveDialogEntry {
  id: symbol;
  containerRef: RefObject<HTMLElement | null>;
}

/**
 * 模块级活跃弹窗焦点栈：支持嵌套弹窗（如移动端侧栏/档案抽屉上叠开登录或拍照弹窗），
 * 仅允许栈顶弹窗响应 Tab 焦点循环与 Escape 关闭，彻底消除多层监听器互抢焦点死锁。
 */
const activeDialogStack: ActiveDialogEntry[] = [];

export function pushActiveDialog(entry: ActiveDialogEntry): void {
  const existingIdx = activeDialogStack.findIndex((item) => item.id === entry.id);
  if (existingIdx !== -1) {
    activeDialogStack.splice(existingIdx, 1);
  }
  activeDialogStack.push(entry);
}

export function removeActiveDialog(id: symbol): void {
  const idx = activeDialogStack.findIndex((item) => item.id === id);
  if (idx !== -1) {
    activeDialogStack.splice(idx, 1);
  }
}

export function isTopmostActiveDialog(id: symbol): boolean {
  return (
    activeDialogStack.length > 0 &&
    activeDialogStack[activeDialogStack.length - 1].id === id
  );
}

export function getTopmostActiveDialog(): ActiveDialogEntry | null {
  return activeDialogStack.length > 0
    ? activeDialogStack[activeDialogStack.length - 1]
    : null;
}

export function getActiveDialogStackDepth(): number {
  return activeDialogStack.length;
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') {
    return false;
  }
  if (el.offsetParent === null && style.position !== 'fixed') {
    return false;
  }
  return el.getClientRects().length > 0;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => {
      if (el.hasAttribute('aria-hidden')) return false;
      return isElementVisible(el);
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

    const dialogId = Symbol('dialog-focus-trap');
    pushActiveDialog({ id: dialogId, containerRef });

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
    if (container && isElementVisible(container)) {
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
      // 仅栈顶弹窗响应键盘事件，底层弹窗直接放行，避免焦点互抢死锁与 Escape 双关
      if (!isTopmostActiveDialog(dialogId)) return;

      const root = containerRef.current;
      // 若抽屉因视口断点（如平板旋屏至 ≥1024px 的 lg:hidden）处于视觉隐藏，绝不劫持全页 Tab
      if (!root || !isElementVisible(root)) return;

      if (event.key === 'Escape' && !event.isComposing && onClose) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        // 鼠标打开且未在弹窗内使用键盘导航时，关闭前清除弹窗内焦点，避免退场动画期间闪烁焦点框
        if (!openedByKeyboard && !usedKeyboardNavInside) {
          const active = document.activeElement;
          if (active instanceof HTMLElement && root.contains(active)) {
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
      removeActiveDialog(dialogId);

      const remainingTop = getTopmostActiveDialog();
      const active = document.activeElement;
      const focusStillInsideOrBody =
        !active ||
        active === document.body ||
        active === document.documentElement ||
        Boolean(container?.contains(active));

      if (remainingTop) {
        // 仍有下层弹窗处于打开状态时，优先把焦点归还到下层弹窗内的触发按钮或首个控件
        const parentRoot = remainingTop.containerRef.current;
        if (parentRoot && isElementVisible(parentRoot) && focusStillInsideOrBody) {
          if (
            (openedByKeyboard || usedKeyboardNavInside) &&
            previouslyFocused &&
            previouslyFocused.isConnected &&
            parentRoot.contains(previouslyFocused)
          ) {
            previouslyFocused.focus({ preventScroll: true });
          } else if (!parentRoot.contains(document.activeElement)) {
            const parentFocusables = getFocusableElements(parentRoot);
            if (parentFocusables.length > 0) {
              parentFocusables[0].focus({ preventScroll: true });
            } else {
              parentRoot.focus({ preventScroll: true });
            }
          }
        }
        return;
      }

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
