'use client';

import React, { useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { installFocusModalityGuard } from '@/lib/focus-modality';

export function MotionProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => installFocusModalityGuard(), []);
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
