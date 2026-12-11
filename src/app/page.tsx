import React from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { HeroParallax } from '@/components/landing/HeroParallax';
import { FamilyScrollytelling } from '@/components/landing/FamilyScrollytelling';
import { DrugCollisionStage } from '@/components/landing/DrugCollisionStage';
import { ArchitectureBento } from '@/components/landing/ArchitectureBento';
import { FooterSection } from '@/components/landing/FooterSection';
import { WorkbenchShell } from '@/components/workbench/WorkbenchShell';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-alabaster text-[#0F1916]">
      <Navbar variant="landing" />
      <main>
        <HeroParallax />
        <FamilyScrollytelling />
        <DrugCollisionStage />
        <ArchitectureBento />
        <WorkbenchShell embedded />
      </main>
      <FooterSection />
    </div>
  );
}
