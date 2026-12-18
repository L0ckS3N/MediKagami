'use client';

export type InputModality = 'pointer' | 'keyboard';

const KEYBOARD_NAV_KEYS = new Set([
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

const KEYBOARD_ACTIVATION_KEYS = new Set(['Enter', ' ']);

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'submit',
  'reset',
  'checkbox',
  'radio',
  'range',
  'file',
  'image',
  'color',
]);

let lastInputModality: InputModality = 'keyboard';
let listenerRefCount = 0;
let teardownListeners: (() => void) | null = null;

export function getLastInputModality(): InputModality {
  return lastInputModality;
}

export function setLastInputModalityForTest(modality: InputModality): void {
  lastInputModality = modality;
}

/**
 * 判断元素是否为文本输入或原生下拉控件（此类控件保留原生 Esc 语义，不主动失焦）
 */
export function isEditableOrNativeSelectElement(
  el: Element | null | undefined
): boolean {
  if (!el || typeof el !== 'object') return false;
  const htmlEl = el as HTMLElement;
  if (htmlEl.isContentEditable) return true;
  const tag = htmlEl.tagName?.toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = ((htmlEl as HTMLInputElement).type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

/**
 * 判断按键事件是否代表真实的键盘焦点导航（不含 Esc、修饰键，且排除文本输入框内的字符/光标操作）
 */
export function isKeyboardFocusNavigationEvent(
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>,
  activeElement?: Element | null
): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  if (event.key === 'Tab') return true;
  if (isEditableOrNativeSelectElement(activeElement)) {
    return false;
  }
  return (
    KEYBOARD_NAV_KEYS.has(event.key) || KEYBOARD_ACTIVATION_KEYS.has(event.key)
  );
}

/**
 * 判断未被弹窗/组件消费的 Escape 键是否应对当前聚焦交互控件执行失焦：
 * 避免鼠标点击按钮、卡片或报告交互区后按 Esc 触发浏览器 :focus-visible 滞留外框，
 * 同时保留 Tab/方向键键盘导航、IME 组合输入与文本输入框原生行为。
 */
export function shouldBlurOnUnhandledEscape(
  event: Pick<KeyboardEvent, 'key' | 'defaultPrevented' | 'isComposing'>,
  activeElement: Element | null | undefined,
  body?: Element | null,
  documentElement?: Element | null
): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) {
    return false;
  }
  if (
    !activeElement ||
    activeElement === body ||
    activeElement === documentElement
  ) {
    return false;
  }
  if (isEditableOrNativeSelectElement(activeElement)) {
    return false;
  }
  return typeof (activeElement as HTMLElement).blur === 'function';
}

export function installFocusModalityGuard(): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  listenerRefCount += 1;

  if (listenerRefCount === 1) {
    const markPointer = () => {
      lastInputModality = 'pointer';
    };

    const handleCaptureKeyDown = (event: KeyboardEvent) => {
      if (isKeyboardFocusNavigationEvent(event, document.activeElement)) {
        lastInputModality = 'keyboard';
      }
    };

    const handleBubbleEscape = (event: KeyboardEvent) => {
      if (
        shouldBlurOnUnhandledEscape(
          event,
          document.activeElement,
          document.body,
          document.documentElement
        )
      ) {
        (document.activeElement as HTMLElement).blur();
      }
    };

    document.addEventListener('pointerdown', markPointer, true);
    document.addEventListener('mousedown', markPointer, true);
    document.addEventListener('touchstart', markPointer, {
      capture: true,
      passive: true,
    });
    document.addEventListener('keydown', handleCaptureKeyDown, true);
    document.addEventListener('keydown', handleBubbleEscape, false);

    teardownListeners = () => {
      document.removeEventListener('pointerdown', markPointer, true);
      document.removeEventListener('mousedown', markPointer, true);
      document.removeEventListener('touchstart', markPointer, true);
      document.removeEventListener('keydown', handleCaptureKeyDown, true);
      document.removeEventListener('keydown', handleBubbleEscape, false);
      teardownListeners = null;
    };
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    listenerRefCount = Math.max(0, listenerRefCount - 1);
    if (listenerRefCount === 0 && teardownListeners) {
      teardownListeners();
    }
  };
}
