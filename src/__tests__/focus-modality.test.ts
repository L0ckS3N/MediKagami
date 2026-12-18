import { describe, expect, it, vi } from 'vitest';
import {
  getLastInputModality,
  installFocusModalityGuard,
  isEditableOrNativeSelectElement,
  isKeyboardFocusNavigationEvent,
  setLastInputModalityForTest,
  shouldBlurOnUnhandledEscape,
} from '@/lib/focus-modality';

function makeElement(
  tagName: string,
  extra: Record<string, unknown> = {}
): Element & { blur: ReturnType<typeof vi.fn> } {
  return {
    tagName: tagName.toUpperCase(),
    isContentEditable: false,
    blur: vi.fn(),
    ...extra,
  } as unknown as Element & { blur: ReturnType<typeof vi.fn> };
}

describe('Esc 焦点模态守卫与键盘焦点环回归测试', () => {
  it('区分可编辑输入控件、原生下拉框与普通按钮/交互卡片', () => {
    expect(isEditableOrNativeSelectElement(makeElement('input', { type: 'text' }))).toBe(true);
    expect(isEditableOrNativeSelectElement(makeElement('input', { type: 'search' }))).toBe(true);
    expect(isEditableOrNativeSelectElement(makeElement('textarea'))).toBe(true);
    expect(isEditableOrNativeSelectElement(makeElement('select'))).toBe(true);
    expect(
      isEditableOrNativeSelectElement(makeElement('div', { isContentEditable: true }))
    ).toBe(true);

    expect(isEditableOrNativeSelectElement(makeElement('button'))).toBe(false);
    expect(isEditableOrNativeSelectElement(makeElement('a'))).toBe(false);
    expect(isEditableOrNativeSelectElement(makeElement('div'))).toBe(false);
    expect(isEditableOrNativeSelectElement(makeElement('input', { type: 'checkbox' }))).toBe(false);
    expect(isEditableOrNativeSelectElement(makeElement('input', { type: 'range' }))).toBe(false);
  });

  it('未消费的 Escape 仅对按钮、链接、选项卡和报告交互控件执行失焦', () => {
    const body = makeElement('body');
    const html = makeElement('html');
    const button = makeElement('button');
    const textInput = makeElement('input', { type: 'text' });
    const select = makeElement('select');
    const slider = makeElement('div');

    expect(
      shouldBlurOnUnhandledEscape(
        { key: 'Escape', defaultPrevented: false, isComposing: false },
        button,
        body,
        html
      )
    ).toBe(true);

    expect(
      shouldBlurOnUnhandledEscape(
        { key: 'Escape', defaultPrevented: false, isComposing: false },
        slider,
        body,
        html
      )
    ).toBe(true);

    // 已被弹窗消费或处于输入法组合态时不得干预
    expect(
      shouldBlurOnUnhandledEscape(
        { key: 'Escape', defaultPrevented: true, isComposing: false },
        button,
        body,
        html
      )
    ).toBe(false);

    expect(
      shouldBlurOnUnhandledEscape(
        { key: 'Escape', defaultPrevented: false, isComposing: true },
        button,
        body,
        html
      )
    ).toBe(false);

    // 非 Escape 按键、body/html、文本输入框与原生 select 不执行失焦
    expect(
      shouldBlurOnUnhandledEscape(
        { key: 'Tab', defaultPrevented: false, isComposing: false },
        button,
        body,
        html
      )
    ).toBe(false);

    expect(
      shouldBlurOnUnhandledEscape(
        { key: 'Escape', defaultPrevented: false, isComposing: false },
        body,
        body,
        html
      )
    ).toBe(false);

    expect(
      shouldBlurOnUnhandledEscape(
        { key: 'Escape', defaultPrevented: false, isComposing: false },
        textInput,
        body,
        html
      )
    ).toBe(false);

    expect(
      shouldBlurOnUnhandledEscape(
        { key: 'Escape', defaultPrevented: false, isComposing: false },
        select,
        body,
        html
      )
    ).toBe(false);
  });

  it('Escape 不被识别为键盘焦点导航，Tab 与按钮上的方向/确认键正常触发键盘态', () => {
    const button = makeElement('button');
    const textInput = makeElement('input', { type: 'text' });

    expect(
      isKeyboardFocusNavigationEvent(
        { key: 'Escape', metaKey: false, ctrlKey: false, altKey: false },
        button
      )
    ).toBe(false);

    expect(
      isKeyboardFocusNavigationEvent(
        { key: 'Tab', metaKey: false, ctrlKey: false, altKey: false },
        textInput
      )
    ).toBe(true);

    expect(
      isKeyboardFocusNavigationEvent(
        { key: 'ArrowRight', metaKey: false, ctrlKey: false, altKey: false },
        button
      )
    ).toBe(true);

    expect(
      isKeyboardFocusNavigationEvent(
        { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false },
        button
      )
    ).toBe(true);

    // 文本输入框内按方向键/空格/回车属于编辑，不应将模态误判为键盘焦点导航
    expect(
      isKeyboardFocusNavigationEvent(
        { key: 'ArrowLeft', metaKey: false, ctrlKey: false, altKey: false },
        textInput
      )
    ).toBe(false);
    expect(
      isKeyboardFocusNavigationEvent(
        { key: 'Enter', metaKey: false, ctrlKey: false, altKey: false },
        textInput
      )
    ).toBe(false);
    expect(
      isKeyboardFocusNavigationEvent(
        { key: ' ', metaKey: false, ctrlKey: false, altKey: false },
        textInput
      )
    ).toBe(false);

    // 修饰组合键不触发
    expect(
      isKeyboardFocusNavigationEvent(
        { key: 'Tab', metaKey: false, ctrlKey: true, altKey: false },
        button
      )
    ).toBe(false);
  });

  it('全局守卫在鼠标点击后按 Esc 自动失焦且保持指针态，按 Tab 切回键盘态', () => {
    const body = makeElement('body');
    const documentElement = makeElement('html');
    const button = makeElement('button');

    const listeners = new Map<string, Set<(ev: unknown) => void>>();
    const keyOf = (type: string, capture: boolean) => `${type}:${capture ? 'c' : 'b'}`;

    const fakeDoc = {
      body,
      documentElement,
      activeElement: button as Element | null,
      addEventListener(
        type: string,
        fn: (ev: unknown) => void,
        options?: boolean | AddEventListenerOptions
      ) {
        const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
        const k = keyOf(type, capture);
        if (!listeners.has(k)) listeners.set(k, new Set());
        listeners.get(k)!.add(fn);
      },
      removeEventListener(
        type: string,
        fn: (ev: unknown) => void,
        options?: boolean | EventListenerOptions
      ) {
        const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
        listeners.get(keyOf(type, capture))?.delete(fn);
      },
    };

    const dispatch = (type: string, ev: unknown) => {
      for (const fn of listeners.get(keyOf(type, true)) ?? []) fn(ev);
      for (const fn of listeners.get(keyOf(type, false)) ?? []) fn(ev);
    };

    const originalDoc = globalThis.document;
    Object.defineProperty(globalThis, 'document', {
      value: fakeDoc,
      configurable: true,
    });

    setLastInputModalityForTest('keyboard');
    const cleanup = installFocusModalityGuard();

    try {
      dispatch('pointerdown', {});
      expect(getLastInputModality()).toBe('pointer');

      dispatch('keydown', {
        key: 'Escape',
        defaultPrevented: false,
        isComposing: false,
        metaKey: false,
        ctrlKey: false,
        altKey: false,
      });
      expect(button.blur).toHaveBeenCalledTimes(1);
      expect(getLastInputModality()).toBe('pointer');

      dispatch('keydown', {
        key: 'Tab',
        defaultPrevented: false,
        isComposing: false,
        metaKey: false,
        ctrlKey: false,
        altKey: false,
      });
      expect(getLastInputModality()).toBe('keyboard');
    } finally {
      cleanup();
      Object.defineProperty(globalThis, 'document', {
        value: originalDoc,
        configurable: true,
      });
    }
  });
});
