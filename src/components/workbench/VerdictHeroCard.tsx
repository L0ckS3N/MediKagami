'use client';

import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertOctagon,
  AlertTriangle,
  CalendarPlus,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  PhoneCall,
  RotateCw,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { RichText } from '@/components/ui/RichText';
import type { AnalysisResult } from '@/types/medilens';
import { buildMedicationIcs, cn, getRiskMeta, triggerFileDownload } from '@/lib/utils';

interface VerdictHeroCardProps {
  result: AnalysisResult;
  onOpenPoster: () => void;
  portionMultiplier?: number;
  isStreamingAi?: boolean;
  isFromCache?: boolean;
  isPendingImageUpload?: boolean;
  imageErrorMessage?: string | null;
  onRetryImageAnalysis?: () => void;
  onRefreshAi?: () => void;
  onRetakeCamera?: () => void;
  onReuploadImage?: () => void;
}

export function VerdictHeroCard({
  result,
  onOpenPoster,
  portionMultiplier = 1,
  isStreamingAi = false,
  isFromCache = false,
  isPendingImageUpload = false,
  imageErrorMessage = null,
  onRetryImageAnalysis,
  onRefreshAi,
  onRetakeCamera,
  onReuploadImage,
}: VerdictHeroCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const meta = getRiskMeta(result.overallRisk);
  const hasPortionScale = portionMultiplier !== 1;

  // 1. 急症 120 紧急硬拦截板（高对比纯红急救框）
  if (result.emergencyIntercept?.triggered) {
    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        role="alert"
        className="rounded-[4px] bg-[#991B1B] text-white border-2 border-[#FEECEB] overflow-hidden"
      >
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-white/40 bg-black/20 text-[12px] font-bold">
                <AlertOctagon className="h-4 w-4 shrink-0" />
                <span>急症安全硬拦截</span>
              </span>
              <h2 className="font-serif text-[22px] sm:text-[26px] font-bold leading-[1.25]">
                {result.emergencyIntercept.headline}
              </h2>
            </div>
            <a
              href="tel:120"
              className="shrink-0 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-[4px] bg-white text-[15px] font-extrabold text-[#991B1B] hover:bg-[#FEECEB] transition-colors duration-150 active:scale-[0.96]"
            >
              <PhoneCall className="h-4 w-4 shrink-0" />
              <span>立即拨打 120</span>
            </a>
          </div>

          <p className="text-[14px] sm:text-[15px] text-[#FEECEB] leading-[1.6] prose-pretty">
            {result.verdictSummary}
          </p>

          <div className="border-t border-white/25 pt-4 space-y-2">
            <p className="text-[13px] font-bold text-[#FEF6E4]">
              请立刻执行以下应急处置：
            </p>
            <ol className="space-y-1.5 text-[14px] text-white leading-[1.55]">
              {result.emergencyIntercept.instructions.map((ins, i) => (
                <li key={ins} className="flex items-start gap-2.5">
                  <span className="font-mono tabular-num font-bold text-[#FEF6E4] shrink-0">
                    {i + 1}.
                  </span>
                  <span>{ins}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </motion.div>
    );
  }

  // 2. 图像质量与领域相关性门控拒答引导板
  if (result.qualityRejection?.rejected) {
    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="rounded-[4px] bg-[var(--bg-surface)] border border-[#945200] overflow-hidden"
      >
        <div className="h-[3px] w-full bg-[#945200]" />
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-[#945200] bg-risk-cautionBg text-[12px] font-bold text-[#945200]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>图像质量门控拒答</span>
            </span>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-serif text-[20px] font-bold text-[var(--ink-primary)] leading-[1.3]">
              {result.mode === 'meal'
                ? '当前图片无法可靠辨认食物或菜品'
                : '当前图片无法可靠辨认配料或药名'}
            </h2>
            <p className="text-[14px] text-[var(--ink-secondary)] leading-[1.6] prose-pretty">
              {result.qualityRejection.reason}
            </p>
          </div>

          <div className="border-t border-[var(--border-hairline)] pt-4 space-y-2">
            <p className="text-[13px] font-semibold text-[var(--ink-primary)]">
              重新拍摄建议
            </p>
            <ul className="space-y-1.5 text-[13px] text-[var(--ink-secondary)] leading-[1.55]">
              {result.qualityRejection.retakeTips.map((tip) => (
                <li key={tip} className="flex items-start gap-2">
                  <span className="text-[#945200] font-bold shrink-0">—</span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            {onRetakeCamera && (
              <button
                type="button"
                onClick={onRetakeCamera}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-emeraldLab-700 transition-[background-color,transform] duration-150 enabled:active:scale-[0.96]"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>重新拍照</span>
              </button>
            )}
            {onReuploadImage && (
              <button
                type="button"
                onClick={onReuploadImage}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <ImagePlus className="h-3.5 w-3.5 text-emeraldLab-700" />
                <span>重新选择图片</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    );
  }

  // 2.5 实拍图片识别尚未完成 / 识别失败态（绝不展示虚假 60/100 安全指数）
  if (imageErrorMessage && !isPendingImageUpload) {
    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        role="alert"
        className="rounded-[4px] bg-[var(--bg-surface)] border border-risk-danger/60 overflow-hidden"
      >
        <div className="h-[3px] w-full bg-risk-danger" />
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] border border-risk-danger bg-risk-dangerBg text-[12px] font-bold text-[#991B1B]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>图片视觉识别未完成</span>
            </span>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-serif text-[20px] font-bold text-[var(--ink-primary)] leading-[1.3]">
              本次实拍图片未能完成成分识别
            </h2>
            <p className="text-[14px] text-[var(--ink-secondary)] leading-[1.6] prose-pretty">
              {imageErrorMessage}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {onRetryImageAnalysis && (
              <button
                type="button"
                onClick={onRetryImageAnalysis}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-emeraldLab-700 transition-[background-color,transform] duration-150 enabled:active:scale-[0.96]"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>重新识别此图</span>
              </button>
            )}
            {onRetakeCamera && (
              <button
                type="button"
                onClick={onRetakeCamera}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>重新拍照</span>
              </button>
            )}
            {onReuploadImage && (
              <button
                type="button"
                onClick={onReuploadImage}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <ImagePlus className="h-3.5 w-3.5 text-emeraldLab-700" />
                <span>重新选择图片</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    );
  }

  if (isPendingImageUpload) {
    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        aria-live="polite"
        className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-strong)] overflow-hidden"
      >
        <div className="h-[3px] w-full bg-emeraldLab-600" />
        <div className="p-5 sm:p-6 space-y-3">
          <div className="inline-flex items-center gap-2 text-[12px] font-semibold text-emeraldLab-700">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span>正在执行端侧压缩脱敏与多模态视觉结构化提取…</span>
          </div>
          <h2 className="font-serif text-[20px] sm:text-[22px] font-bold text-[var(--ink-primary)] leading-[1.3]">
            {result.verdictTitle}
          </h2>
          <p className="text-[14px] text-[var(--ink-secondary)] leading-[1.6] prose-pretty">
            {result.verdictSummary}
          </p>
        </div>
      </motion.div>
    );
  }

  const handleExportIcs = () => {
    const ics = buildMedicationIcs({
      medTitle: result.itemTitle,
      profileName: result.profileSnapshotName,
      note: `${result.verdictTitle}。建议：${result.aiRecommendations.join('；')}`,
    });
    triggerFileDownload(
      ics,
      `medikagami-${result.profileSnapshotName}-服药提醒.ics`,
      'text/calendar;charset=utf-8'
    );
  };

  const isDanger = result.overallRisk === 'FATAL' || result.overallRisk === 'HIGH';
  const topBarColor = isDanger
    ? 'bg-risk-danger'
    : result.overallRisk === 'CAUTION'
    ? 'bg-[#945200]'
    : 'bg-[#0B7A53]';
  const verdictBadgeBg = isDanger
    ? meta.solidBg
    : result.overallRisk === 'CAUTION'
    ? 'bg-[#945200]'
    : 'bg-[#0B7A53]';
  const scoreTextColor = isDanger
    ? meta.colorText
    : result.overallRisk === 'CAUTION'
    ? 'text-[#945200]'
    : 'text-[#0B7A53]';

  return (
    <motion.article
      key={`${result.mode}-${result.profileId}-${result.itemTitle}`}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className="rounded-[4px] bg-[var(--bg-surface)] border border-[var(--border-strong)] overflow-hidden"
    >
      {/* 顶部 3px 临床语义标尺条 */}
      <div className={cn('h-[3px] w-full', topBarColor)} />

      {/* 1. 核心裁决头：PMDA 风险印记 + 巨型安全指数标尺 */}
      <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-12 gap-5 items-start border-b border-[var(--border-hairline)]">
        <div className="sm:col-span-8 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[3px] text-[12px] font-bold text-white',
                verdictBadgeBg
              )}
            >
              {isDanger ? (
                <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
              ) : result.overallRisk === 'CAUTION' ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{meta.label}</span>
            </span>

            <span className="px-2.5 py-1 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[12px] font-medium text-[var(--ink-primary)]">
              适用人群：{result.profileSnapshotName}
            </span>

            {hasPortionScale && (
              <span className="px-2.5 py-1 rounded-[3px] bg-[#0B1210] font-mono text-[11px] font-semibold tabular-num text-[#F6F5F0]">
                份量校准 {portionMultiplier}×
              </span>
            )}

            {result.deterministicOverrideApplied && isDanger && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-[3px] border border-risk-danger bg-risk-dangerBg text-[11px] font-semibold text-[#991B1B]">
                <ShieldCheck className="h-3 w-3 shrink-0" />
                <span>红灯确定性硬锁</span>
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <p className="text-[12px] text-[var(--ink-secondary)] break-words">
              {result.itemTitle}
            </p>
            <h2 className="display-head font-serif text-[22px] sm:text-[26px] font-bold leading-[1.28] text-[var(--ink-primary)]">
              {result.verdictTitle}
            </h2>
            <p className="text-[14px] sm:text-[15px] leading-[1.6] text-[var(--ink-secondary)] prose-pretty">
              {result.verdictSummary}
            </p>
          </div>
        </div>

        {/* 右侧：等宽大字号安全指数与校准刻条 */}
        <div className="sm:col-span-4 sm:border-l sm:border-[var(--border-hairline)] sm:pl-5 flex flex-row sm:flex-col justify-between items-baseline sm:items-end gap-3">
          <div className="sm:text-right">
            <p className="text-[12px] text-[var(--ink-secondary)]">综合安全指数</p>
            <div className="mt-1 flex items-baseline sm:justify-end gap-1 font-mono tabular-num">
              <span
                className={cn(
                  'text-[42px] sm:text-[48px] font-semibold leading-none tracking-[-0.03em]',
                  scoreTextColor
                )}
              >
                {result.riskScore}
              </span>
              <span className="text-[13px] text-[var(--ink-secondary)]">/100</span>
            </div>
          </div>

          <div className="w-32 sm:w-full space-y-1">
            <div className="h-1.5 w-full bg-ink-primary/10 rounded-[2px] overflow-hidden">
              <div
                className={cn(
                  'h-full w-full origin-left transition-transform duration-300 ease-out',
                  topBarColor
                )}
                style={{
                  transform: `scaleX(${Math.max(0.04, Math.min(1, result.riskScore / 100))})`,
                }}
              />
            </div>
            <div className="flex justify-between font-mono text-[10px] tabular-num text-[var(--ink-secondary)]">
              <span>0</span>
              <span>50</span>
              <span>100</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. 鏡音专属解读、实操建议与平替（平铺细线区，零卡中卡嵌套） */}
      <div className="p-5 sm:p-6 bg-alabaster/55 space-y-3.5 border-b border-[var(--border-hairline)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--ink-primary)]">
            {isStreamingAi && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emeraldLab-700 shrink-0" />
            )}
            <span>
              {isStreamingAi
                ? `鏡音正在为「${result.profileSnapshotName}」整理解读与平替建议…`
                : hasPortionScale
                ? `按 ${portionMultiplier}× 校准份量重算的「${result.profileSnapshotName}」专属建议`
                : result.aiInsight
                ? `鏡音为「${result.profileSnapshotName}」定制的解读与建议`
                : `面向「${result.profileSnapshotName}」的规则核验建议与平替`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {hasPortionScale && !isStreamingAi && (
              <span className="px-2 py-0.5 rounded-[3px] border border-emeraldLab-600/30 bg-emeraldLab-50 font-mono text-[11px] tabular-num font-medium text-emeraldLab-900">
                已按 {portionMultiplier}× 份量实时重算
              </span>
            )}
            {!hasPortionScale && isFromCache && !isStreamingAi && result.aiInsight && (
              <span className="px-2 py-0.5 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] text-[var(--ink-secondary)]">
                已缓存（未扣额度）
              </span>
            )}
            {!hasPortionScale && !isFromCache && result.runtimeMode === 'live-ai' && result.aiInsight && (
              <span className="px-2 py-0.5 rounded-[3px] border border-emeraldLab-600/30 bg-emeraldLab-50 text-[11px] font-medium text-emeraldLab-900">
                实时推理
              </span>
            )}
            {!hasPortionScale && !result.aiInsight && !isStreamingAi && (
              <span className="px-2 py-0.5 rounded-[3px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[11px] text-[var(--ink-secondary)]">
                规则引擎即时核验
              </span>
            )}
            {!hasPortionScale && onRefreshAi && !isStreamingAi && (
              <button
                type="button"
                onClick={onRefreshAi}
                title="重新调用 AI 生成最新解读"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11px] font-medium text-[var(--ink-primary)] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-colors duration-150 enabled:active:scale-[0.96]"
              >
                <RotateCw className="h-3 w-3" />
                <span>重新生成</span>
              </button>
            )}
          </div>
        </div>

        {result.aiInsight && !hasPortionScale ? (
          <RichText text={result.aiInsight} />
        ) : isStreamingAi && !hasPortionScale ? (
          <p className="text-[13px] text-[var(--ink-secondary)] leading-[1.6]">
            正在结合当前人群健康档案、常备药箱与国标条款整合风险解读、应对建议及同类平替…
          </p>
        ) : (
          <div className="space-y-3.5">
            <ul className="space-y-1.5 text-[13px] sm:text-[14px] text-[var(--ink-primary)] leading-[1.6]">
              {result.aiRecommendations.map((rec, idx) => (
                <li key={`${rec}-${idx}`} className="flex items-start gap-2.5">
                  <span className="font-mono text-[12px] tabular-num text-emeraldLab-700 font-semibold shrink-0 mt-0.5">
                    0{idx + 1}
                  </span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>

            {result.saferAlternatives.length > 0 && (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-1.5">
                <p className="text-[12px] font-semibold text-emeraldLab-900">
                  同类更优平替参考
                </p>
                <ul className="space-y-1 text-[13px] text-[var(--ink-secondary)] leading-[1.6]">
                  {result.saferAlternatives.map((alt, idx) => (
                    <li key={`${alt}-${idx}`} className="flex items-start gap-2">
                      <span className="text-emeraldLab-600 font-semibold shrink-0">
                        —
                      </span>
                      <span>{alt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {result.runtimeNotice && !isStreamingAi && (
          <p className="pt-2.5 border-t border-[var(--border-hairline)] text-[12px] text-[var(--ink-secondary)] leading-[1.55]">
            {result.runtimeNotice}
          </p>
        )}
      </div>

      {/* 3. 底部操作栏与合规声明 */}
      <div className="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenPoster}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[4px] bg-[#0B1210] text-[13px] font-medium text-[#F6F5F0] hover:bg-emeraldLab-700 transition-[background-color,transform] duration-150 enabled:active:scale-[0.96]"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>生成安全提醒长图</span>
          </button>

          {result.canExportSchedule && (
            <button
              type="button"
              onClick={handleExportIcs}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)] transition-colors duration-150 enabled:active:scale-[0.96]"
            >
              <CalendarPlus className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" strokeWidth={1.75} />
              <span>导出服药提醒日历</span>
            </button>
          )}
        </div>

        <p className="text-[11px] text-[var(--ink-secondary)]">
          基于现行国标与药品说明书辅助核验，不替代执业医师诊断
        </p>
      </div>
    </motion.article>
  );
}
