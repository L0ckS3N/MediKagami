import React from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { FooterSection } from '@/components/landing/FooterSection';
import { WorkbenchShell } from '@/components/workbench/WorkbenchShell';

export const metadata = {
  title: '交互工作台 · 食药明鉴 MediLens AI',
};

export default function WorkbenchPage() {
  return (
    <div className="min-h-screen bg-alabaster text-[#0F1916] flex flex-col">
      <Navbar variant="workbench" />
      <main className="flex-1">
        <WorkbenchShell />
      </main>
      <FooterSection />
    </div>
  );
}
