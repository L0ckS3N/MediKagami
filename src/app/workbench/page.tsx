import React from 'react';
import { WorkbenchShell } from '@/components/workbench/WorkbenchShell';
import { getAvailableLocalSampleFiles } from '@/lib/server/samples';

export const metadata = {
  title: '检测工作台 · 食药明鉴 MediKagami',
};

export default function WorkbenchPage() {
  const availableLocalSamples = getAvailableLocalSampleFiles();

  return (
    <main
      id="main-content"
      className="h-[100dvh] w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
    >
      <WorkbenchShell availableLocalSamples={availableLocalSamples} />
    </main>
  );
}
