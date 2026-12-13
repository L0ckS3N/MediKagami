import React from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { HeroParallax } from '@/components/landing/HeroParallax';
import { FamilyScrollytelling } from '@/components/landing/FamilyScrollytelling';
import { DrugCollisionStage } from '@/components/landing/DrugCollisionStage';
import { ArchitectureBento } from '@/components/landing/ArchitectureBento';
import { FooterSection } from '@/components/landing/FooterSection';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex flex-col">
      <Navbar variant="landing" />
      <main id="main-content" className="flex-1">
        <HeroParallax />
        <FamilyScrollytelling />
        <DrugCollisionStage />
        <ArchitectureBento />
      </main>
      <FooterSection />
    </div>
  );
}
