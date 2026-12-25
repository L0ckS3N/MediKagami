'use client';

import React, { useCallback, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { CheckCircle2, Download, ShieldAlert, X } from 'lucide-react';
import type { AnalysisResult } from '@/types/medilens';
import { KagamiSeal, MediKagamiMark } from '@/components/brand/MediKagamiMark';
import { RichText } from '@/components/ui/RichText';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus';
import { sanitizeDownloadFilename } from '@/lib/workbench-helpers';
import { cn, getRiskMeta } from '@/lib/utils';

interface SharePosterModalProps {
  result: AnalysisResult;
  portionMultiplier?: number;
  onClose: () => void;
}

export function SharePosterModal({
  result,
  portionMultiplier = 1,
  onClose,
}: SharePosterModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const posterRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const meta = getRiskMeta(result.overallRisk);
  const hasPortionScale = portionMultiplier !== 1;

  const handleTrapClose = useCallback(() => {
    onCloseRef.current();
  }, []);

  useDialogFocusTrap({
    open: true,
    containerRef: dialogRef,
    onClose: handleTrapClose,
  });

  const handleDownloadPng = async () => {
    if (!posterRef.current) return;
    setExporting(true);
    setExportError(null);
    try {
      // 禁掉 cacheBust 与全页字体内嵌，避免 html-to-image 对 200+ Noto CJK unicode-range 字体分片发起无缓存请求风暴
      const dataUrl = await toPng(posterRef.current, {
        skipFonts: true,
        pixelRatio: 2,
        backgroundColor: '#FCFBF8',
      });
      const portionSuffix = hasPortionScale ? `-${portionMultiplier}x` : '';
      const safeBase = sanitizeDownloadFilename(
        `食药明鉴安全提示-${result.profileSnapshotName}-${result.itemTitle}${portionSuffix}`,
        'medikagami-safety-poster'
      );
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${safeBase}.png`;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setExported(true);
    } catch {
      setExportError('长图生成失败，请重试或直接使用系统截屏保存');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="poster-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-[85] flex items-center justify-center bg-[#0B1210]/65 backdrop-blur-[2px] p-4 overflow-y-auto"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="overlay-scroll w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-specimen my-auto"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-hairline)]">
          <h3 id="poster-modal-title" className="font-serif text-[16px] font-bold text-[var(--ink-primary)]">
            安全提醒长图预览
          </h3>
          <button
            type="button"
            aria-label="关闭分享长图预览"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] hover:bg-[var(--bg-canvas)] text-[var(--ink-secondary)] transition-colors duration-150"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* 实际导出为 PNG 的编排海报区域 */}
        <div className="p-4 bg-[#EAE8E0] max-h-[62vh] overflow-y-auto">
          <div
            ref={posterRef}
            className="rounded-[4px] bg-[#FCFBF8] border border-[#0F1916]/20 overflow-hidden"
          >
            <div className={cn('h-[3px] w-full', meta.solidBg)} />

            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-[#0F1916]/12 pb-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <KagamiSeal className="h-7 w-7" />
                  <div className="leading-tight min-w-0">
                    <p className="font-serif font-bold text-[15px] text-[#0F1916]">
                      食药明鉴安全提醒单
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#4A5954] inline-flex items-center gap-1.5">
                      <MediKagamiMark size="sm" />
                      <span>国标与药典核验</span>
                    </p>
                  </div>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  <span
                    className={cn(
                      'rounded-[3px] px-2.5 py-1 text-[11px] font-bold text-white',
                      meta.solidBg
                    )}
                  >
                    {meta.label}
                  </span>
                  <span className="font-mono text-[10.5px] tabular-num text-[#4A5954]">
                    安全指数{' '}
                    <strong className={cn('font-semibold', meta.colorText)}>
                      {result.riskScore}
                    </strong>
                    /100
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pb-3.5 border-b border-[#0F1916]/12">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#4A5954]">
                  <p>
                    适用人群：
                    <strong className="text-[#0F1916]">
                      {result.profileSnapshotName}
                    </strong>
                  </p>
                  {hasPortionScale && (
                    <span className="rounded-[2px] bg-[#0F1916] px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-num text-[#FCFBF8]">
                      份量校准 {portionMultiplier}×
                    </span>
                  )}
                </div>
                <p className="font-serif text-[18px] font-bold text-[#0F1916] leading-[1.3]">
                  {result.itemTitle}
                </p>
                <p className={cn('text-[14px] font-bold leading-[1.4]', meta.colorText)}>
                  {result.verdictTitle}
                </p>
                <p className="text-[13px] leading-[1.6] text-[#4A5954]">
                  {result.verdictSummary}
                </p>
                {result.mealAnalysis ? (
                  <div className="mt-2.5 pt-2.5 border-t border-[#0F1916]/10 space-y-2">
                    <p className="text-[11px] font-semibold text-[#0F1916]">
                      {result.nutrition?.servingLabel ||
                        (hasPortionScale
                          ? `${portionMultiplier}× 份量估算（约 ${result.mealAnalysis.totalCaloriesKcal} kcal）`
                          : `整餐估算（约 ${result.mealAnalysis.totalCaloriesKcal} kcal）`)}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-num text-[#0F1916]">
                      <span className="font-semibold">
                        约 {result.mealAnalysis.totalCaloriesKcal} kcal
                      </span>
                      <span>蛋白 {result.mealAnalysis.totalProteinG}g</span>
                      <span>碳水 {result.mealAnalysis.totalCarbG}g</span>
                      <span>脂肪 {result.mealAnalysis.totalFatG}g</span>
                      <span>糖 {result.mealAnalysis.totalSugarG}g</span>
                      <span>钠 {result.mealAnalysis.totalSodiumMg}mg</span>
                    </div>
                    {result.mealAnalysis.items.length > 0 && (
                      <div className="space-y-1 pt-1.5 border-t border-[#0F1916]/8">
                        {result.mealAnalysis.items.slice(0, 5).map((dish) => (
                          <div
                            key={dish.id}
                            className="flex items-baseline justify-between gap-2 text-[11px] text-[#4A5954]"
                          >
                            <span className="min-w-0 truncate">
                              <strong className="font-medium text-[#0F1916]">
                                {dish.name}
                              </strong>
                              <span className="ml-1 text-[10.5px]">
                                ({dish.portionLabel})
                              </span>
                            </span>
                            <span className="shrink-0 font-mono text-[10.5px] tabular-num text-[#0F1916]">
                              {dish.caloriesKcal} kcal
                            </span>
                          </div>
                        ))}
                        {result.mealAnalysis.items.length > 5 && (
                          <p className="text-[10px] text-[#4A5954]">
                            等共 {result.mealAnalysis.items.length} 项食物
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : result.nutrition ? (
                  <div className="mt-2.5 pt-2.5 border-t border-[#0F1916]/10 space-y-1.5">
                    <p className="text-[11px] font-semibold text-[#0F1916]">
                      营养摘要（{result.nutrition.servingLabel}）
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-num text-[#0F1916]">
                      <span>能量 {result.nutrition.energyKj} kJ</span>
                      <span>糖 {result.nutrition.sugarG}g</span>
                      <span>脂肪 {result.nutrition.fatG}g</span>
                      <span>钠 {result.nutrition.sodiumMg}mg</span>
                    </div>
                  </div>
                ) : null}
                {result.nrvMetrics && result.nrvMetrics.length > 0 && (
                  <div className="pt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] tabular-num">
                    {result.nrvMetrics.map((m) => (
                      <span
                        key={m.label}
                        className={cn(
                          'rounded-[2px] border px-1.5 py-0.5',
                          m.status === 'HIGH' || m.status === 'FATAL'
                            ? 'border-[#D92D20]/35 bg-[#FEECEB] text-[#991B1B] font-semibold'
                            : m.status === 'CAUTION'
                            ? 'border-[#C27803]/35 bg-[#FEF6E4] text-[#854D0E]'
                            : 'border-[#0F1916]/12 bg-[#F6F5F0] text-[#4A5954]'
                        )}
                      >
                        {m.label} {m.percent}%
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {result.conflicts.length > 0 && (
                <div className="rounded-[3px] bg-[#0B1210] text-[#F6F5F0] p-4 space-y-1.5 border-l-2 border-[#D92D20]">
                  <p className="text-[12px] font-bold text-[#FDA29B] flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    <span>核心冲突提示</span>
                  </p>
                  {result.conflicts.map((c) => (
                    <p key={c.id} className="text-[12px] text-[#F6F5F0]/90 leading-[1.55]">
                      {c.sourceNode} ✕ {c.targetNode}（{c.sharedOrTriggerIngredient}）
                    </p>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[12px] font-bold text-[#0F1916]">行动与食用提醒</p>
                  {hasPortionScale && (
                    <span className="font-mono text-[10px] tabular-num text-[#4A5954]">
                      已按 {portionMultiplier}× 份量重算
                    </span>
                  )}
                </div>
                {result.aiInsight && !hasPortionScale ? (
                  <RichText
                    text={result.aiInsight}
                    className="text-[12px] sm:text-[12px] text-[#4A5954] leading-[1.6]"
                  />
                ) : result.aiRecommendations.length > 0 ? (
                  result.aiRecommendations.slice(0, 3).map((rec, idx) => (
                    <p key={`${rec}-${idx}`} className="text-[12px] text-[#4A5954] leading-[1.6]">
                      — {rec}
                    </p>
                  ))
                ) : result.aiInsight ? (
                  <RichText
                    text={result.aiInsight}
                    className="text-[12px] sm:text-[12px] text-[#4A5954] leading-[1.6]"
                  />
                ) : null}
              </div>

              <div className="pt-3 border-t border-[#0F1916]/12 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#4A5954]">
                <span className="font-mono">
                  依据：
                  {result.ragReferences
                    .map((r) => r.code)
                    .slice(0, 2)
                    .join(' / ') || '基础膳食规范'}
                </span>
                <span>辅助参考，不替代医师诊断</span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)] border-t border-[var(--border-hairline)]">
          <span className="text-[12px] text-[var(--ink-secondary)]">
            {exportError ? (
              <span className="text-risk-danger font-medium">{exportError}</span>
            ) : exported ? (
              <span className="inline-flex items-center gap-1.5 text-emeraldLab-700 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>高清图片已保存至本机</span>
              </span>
            ) : (
              '本机生成高清提醒单，可直接保存或分享给亲友'
            )}
          </span>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDownloadPng()}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-emeraldLab-700 disabled:opacity-50 transition-[background-color,transform] duration-150 shrink-0 enabled:active:scale-[0.96]"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>{exporting ? '正在生成…' : '保存长图'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
