'use client';

import React, { useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { CheckCircle2, Download, ScanSearch, ShieldAlert, X } from 'lucide-react';
import type { AnalysisResult } from '@/types/medilens';
import { MediKagamiMark } from '@/components/brand/MediKagamiMark';
import { cn, getRiskMeta } from '@/lib/utils';

interface SharePosterModalProps {
  result: AnalysisResult;
  onClose: () => void;
}

export function SharePosterModal({ result, onClose }: SharePosterModalProps) {
  const posterRef = useRef<HTMLDivElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);

  const meta = getRiskMeta(result.overallRisk);

  const handleDownloadPng = async () => {
    if (!posterRef.current) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(posterRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#FCFBF8',
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `食药明鉴安全提示-${result.profileSnapshotName}-${result.itemTitle}.png`;
      a.click();
      setExported(true);
    } catch {
      // ignore rendering error
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl bg-ivory border border-black/15 shadow-2xl my-auto"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/10">
          <span className="text-sm font-bold text-[#0F1916]">
            家庭分享长图预览
          </span>
          <button
            type="button"
            aria-label="关闭分享长图预览"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-black/5 text-[#52625C]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 实际导出为 PNG 的海报区域 */}
        <div className="p-4 bg-[#E9E7DF] max-h-[62vh] overflow-y-auto">
          <div
            ref={posterRef}
            className="rounded-[24px] bg-ivory p-5 sm:p-6 border border-black/10 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-3.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-8 w-8 shrink-0 rounded-xl bg-[#0F1916] text-emerald-400 flex items-center justify-center">
                  <ScanSearch className="h-4 w-4" />
                </div>
                <div className="leading-tight min-w-0">
                  <p className="font-bold text-sm text-[#0F1916]">食药明鉴 · 家庭安全提醒</p>
                  <p className="text-[10px] text-[#5B6B65] inline-flex items-center gap-1">
                    <MediKagamiMark size="sm" />
                    <span>· 国标与药典核验</span>
                  </p>
                </div>
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-full px-3 py-1 text-xs font-bold text-white',
                  meta.solidBg
                )}
              >
                {meta.label}
              </span>
            </div>

            <div className={cn('rounded-2xl p-4 border', meta.colorBg, meta.colorBorder)}>
              <p className="text-xs font-semibold text-[#465650]">
                适用家庭成员：{result.profileSnapshotName}
              </p>
              <p className="mt-1 text-base font-bold text-[#0F1916]">
                {result.itemTitle}
              </p>
              <p className={cn('mt-2 text-sm font-bold leading-snug', meta.colorText)}>
                {result.verdictTitle}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#384842]">
                {result.verdictSummary}
              </p>
            </div>

            {result.conflicts.length > 0 && (
              <div className="rounded-2xl bg-[#0F1916] text-white p-4 space-y-1.5">
                <p className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  核心冲突提醒
                </p>
                {result.conflicts.map((c) => (
                  <p key={c.id} className="text-xs text-white/85 leading-relaxed">
                    • {c.sourceNode} ✕ {c.targetNode}（{c.sharedOrTriggerIngredient}）
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-bold text-[#0F1916]">给家人的提醒：</p>
              {result.aiRecommendations.slice(0, 3).map((rec) => (
                <p key={rec} className="text-xs text-[#3B4A45] leading-relaxed">
                  ✓ {rec}
                </p>
              ))}
            </div>

            <div className="pt-3 border-t border-dashed border-black/15 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#667771]">
              <span>
                参考标准：
                {result.ragReferences
                  .map((r) => r.code)
                  .slice(0, 2)
                  .join(' · ') || '基础膳食规范'}
              </span>
              <span>仅供参考 · 非医师诊断</span>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 bg-ivory border-t border-black/10">
          <span className="text-xs text-[#5B6B65]">
            {exported ? (
              <span className="inline-flex items-center gap-1 text-emeraldLab-700 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                长图已保存至本机
              </span>
            ) : (
              '本地生成高清图片，可直接转发给家人'
            )}
          </span>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDownloadPng()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1916] px-4 py-2.5 text-xs font-semibold text-white hover:bg-emeraldLab-700 disabled:opacity-50 transition-colors shrink-0"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>{exporting ? '正在生成…' : '保存图片'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
