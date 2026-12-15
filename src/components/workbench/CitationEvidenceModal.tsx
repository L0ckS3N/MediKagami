'use client';

import React, { useCallback, useRef } from 'react';
import { BookOpenCheck, X } from 'lucide-react';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus';
import type { RagReference } from '@/types/medilens';

interface CitationEvidenceModalProps {
  citation: RagReference | null;
  onClose: () => void;
}

export function CitationEvidenceModal({
  citation,
  onClose,
}: CitationEvidenceModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const handleTrapClose = useCallback(() => {
    onCloseRef.current();
  }, []);

  useDialogFocusTrap({
    open: Boolean(citation),
    containerRef: dialogRef,
    onClose: handleTrapClose,
  });

  if (!citation) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="citation-dialog-title"
      onClick={onClose}
      className="fixed inset-0 z-[85] flex items-center justify-center bg-[#0B1210]/60 backdrop-blur-[2px] p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="overlay-scroll w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-specimen"
      >
        <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-[var(--border-hairline)]">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-[#0B1210] px-2.5 py-1 font-mono text-[12px] font-medium text-emeraldLab-500">
                <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                <span>{citation.code}</span>
              </span>
              {citation.newStandard2024 && (
                <span className="rounded-[3px] bg-risk-danger px-2 py-1 text-[11px] font-bold text-white">
                  2025 实施新国标
                </span>
              )}
            </div>
            <h4
              id="citation-dialog-title"
              className="font-serif text-[18px] font-bold text-[var(--ink-primary)] leading-[1.35]"
            >
              {citation.title}
            </h4>
          </div>

          <button
            type="button"
            aria-label="关闭标准说明"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)] shrink-0 transition-colors duration-150"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="border-l-2 border-emeraldLab-600 bg-[var(--bg-canvas)] pl-4 pr-4 py-3.5 text-[14px] leading-[1.65] text-[var(--ink-primary)] prose-pretty">
            {citation.excerpt}
          </div>

          <div className="flex items-center justify-between gap-3 text-[12px] text-[var(--ink-secondary)]">
            <span>参考标准条款摘录，供日常消费与用药核验参考</span>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-emeraldLab-700 transition-[background-color,transform] duration-150 enabled:active:scale-[0.96]"
            >
              关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
