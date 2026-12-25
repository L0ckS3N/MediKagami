'use client';

import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

/**
 * 水合安全的减弱动态偏好 Hook：
 * framer-motion 的 useReducedMotion() 在 SSR 恒返 null/false，而在开启系统减弱动态的客户端首帧水合时
 * 会同步返回 true；若直接用于切换 DOM 结构或文本，会触发 React 19 hydration mismatch。
 * 本 Hook 在首帧水合阶段保持 false 与 SSR 严格一致，挂载后立即切换为真实系统偏好。
 */
export function useHydratedReducedMotion(): boolean {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  return mounted ? Boolean(reduced) : false;
}
