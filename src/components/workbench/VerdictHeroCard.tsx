'use client';

import React from 'react';
import { motion } from 'framer-motion';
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
  Sparkles,
} from 'lucide-react';
import { RichText } from '@/components/ui/RichText';
import type { AnalysisResult } from '@/types/medilens';
import { buildMedicationIcs, cn, getRiskMeta, triggerFileDownload } from '@/lib/utils';

interface VerdictHeroCardProps {
  result: AnalysisResult;
  onOpenPoster: () => void;
  isStreamingAi?: boolean;
  isFromCache?: boolean;
  onRefreshAi?: () => void;
  onRetakeCamera?: () => void;
  onReuploadImage?: () => void;
}

export function VerdictHeroCard({
  result,
  onOpenPoster,
  isStreamingAi = false,
  isFromCache = false,
  onRefreshAi,
  onRetakeCamera,
  onReuploadImage,
}: VerdictHeroCardProps) {
  const meta = getRiskMeta(result.overallRisk);

  // 1. 急症 120 紧急提醒卡
  if (result.emergencyIntercept?.triggered) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        className="rounded-[26px] bg-[#991B1B] text-white p-5 sm:p-7 shadow-2xl border-2 border-rose-300 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">
              <AlertOctagon className="h-4 w-4 shrink-0" />
              紧急安全提醒
            </span>
            <h3 className="text-xl sm:text-2xl font-bold leading-tight">
              {result.emergencyIntercept.headline}
            </h3>
          </div>
          <a
            href="tel:120"
            className="shrink-0 inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-base font-extrabold text-[#B42318] shadow-lg hover:bg-rose-50 transition-colors"
          >
            <PhoneCall className="h-5 w-5 shrink-0" />
            <span>拨打 120</span>
          </a>
        </div>

        <p className="text-sm sm:text-base text-rose-100 leading-relaxed">
          {result.verdictSummary}
        </p>

        <div className="rounded-2xl bg-black/25 border border-white/15 p-4 space-y-2">
          <p className="text-xs font-bold text-amber-200">
            请立刻执行以下应急处置：
          </p>
          <ul className="space-y-1.5 text-sm text-white/95">
            {result.emergencyIntercept.instructions.map((ins, i) => (
              <li key={ins} className="flex items-start gap-2">
                <span className="font-mono font-bold text-amber-300 shrink-0">
                  {i + 1}.
                </span>
                <span>{ins}</span>
              </li>
            ))}
          </ul>
        </div>
      </motion.div>
    );
  }

  // 2. 图像质量与领域相关性门控拒答引导卡
  if (result.qualityRejection?.rejected) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-[26px] bg-gradient-to-br from-[#FFFBF2] via-white to-[#FEF3D9] border border-[#F3C677] p-5 sm:p-7 shadow-specimen space-y-4"
      >
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-3 py-1 text-xs font-bold text-white">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            图像质量门控拦截 · 防止误判
          </span>
        </div>

        <div className="space-y-2">
          <h3 className="text-lg sm:text-xl font-bold text-[#7A4500]">
            这张图片暂时无法可靠辨认配料或药名
          </h3>
          <p className="text-sm text-[#5C4422] leading-relaxed">
            {result.qualityRejection.reason}
          </p>
        </div>

        <div className="rounded-2xl bg-white/90 border border-amber-200/90 p-4 space-y-2">
          <p className="text-xs font-bold text-[#0F1916]">拍摄与使用建议：</p>
          <ul className="space-y-1.5 text-xs sm:text-[13px] text-[#3B4A45]">
            {result.qualityRejection.retakeTips.map((tip) => (
              <li key={tip} className="flex items-start gap-2">
                <span className="text-amber-600 font-bold shrink-0">•</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {onRetakeCamera && (
            <button
              type="button"
              onClick={onRetakeCamera}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1916] px-4 py-2 text-xs font-semibold text-white hover:bg-emeraldLab-700 transition-colors"
            >
              <Camera className="h-3.5 w-3.5" />
              重新拍照
            </button>
          )}
          {onReuploadImage && (
            <button
              type="button"
              onClick={onReuploadImage}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 bg-white px-4 py-2 text-xs font-semibold text-[#0F1916] hover:bg-alabaster transition-colors"
            >
              <ImagePlus className="h-3.5 w-3.5 text-emeraldLab-700" />
              重新选择图片
            </button>
          )}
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

  return (
    <motion.div
      key={`${result.id}-${result.profileId}`}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={cn(
        'relative overflow-hidden rounded-[26px] p-5 sm:p-7 border transition-all',
        isDanger
          ? 'bg-gradient-to-br from-[#FFF5F5] via-white to-[#FEECEB] border-[#F9C6C2] shadow-specimen'
          : result.overallRisk === 'CAUTION'
          ? 'bg-gradient-to-br from-[#FFFBF2] via-white to-[#FEF6E4] border-[#FDE1A8] shadow-specimen'
          : 'bg-gradient-to-br from-[#F2FCF7] via-white to-[#E7F7F0] border-[#B6E9D3] shadow-specimen'
      )}
    >
      {/* 顶部标签行 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-white shadow-sm',
              meta.solidBg
            )}
          >
            {isDanger ? (
              <AlertOctagon className="h-4 w-4 shrink-0" />
            ) : result.overallRisk === 'CAUTION' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            {meta.label}
          </span>

          <span className="rounded-full bg-white/90 border border-black/10 px-3 py-1 text-xs font-medium text-[#2E3C37]">
            成员：{result.profileSnapshotName}
          </span>

          {result.deterministicOverrideApplied && isDanger && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100/90 border border-rose-300/70 px-2.5 py-1 text-[11px] font-semibold text-rose-800">
              <ShieldCheck className="h-3 w-3 shrink-0" />
              确定性红灯硬锁
            </span>
          )}
        </div>

        {/* 安全指数 */}
        <div className="flex items-center gap-1.5 rounded-2xl bg-white/90 border border-black/10 px-3.5 py-1.5 shrink-0">
          <span className="text-[11px] text-[#5B6B65]">安全指数</span>
          <span className={cn('font-mono text-lg sm:text-xl font-extrabold', meta.colorText)}>
            {result.riskScore}
          </span>
          <span className="font-mono text-[10px] text-[#667771]">/100</span>
        </div>
      </div>

      {/* 主结论 */}
      <div className="mt-4">
        <p className="text-xs text-[#667771] break-words">{result.itemTitle}</p>
        <h3
          className={cn(
            'mt-1 text-lg sm:text-2xl font-bold leading-snug break-words',
            meta.colorText
          )}
        >
          {result.verdictTitle}
        </h3>
        <p className="mt-2.5 text-sm sm:text-[15px] leading-relaxed text-[#2D3D37]">
          {result.verdictSummary}
        </p>
      </div>

      {/* 流式 AI 深度个性化解读卡（富文本渲染 + 命中缓存提示 + 手动重新生成） */}
      {(result.aiInsight || isStreamingAi) && (
        <div className="mt-4 rounded-2xl bg-[#0F1916]/[0.04] border border-black/[0.08] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F1916]">
              {isStreamingAi ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emeraldLab-700" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-emeraldLab-700" />
              )}
              <span>
                {isStreamingAi
                  ? `鏡音正在为「${result.profileSnapshotName}」整理建议…`
                  : `鏡音为「${result.profileSnapshotName}」定制的解读`}
              </span>
            </span>

            <div className="flex items-center gap-1.5">
              {isFromCache && !isStreamingAi && (
                <span className="rounded-md bg-white border border-black/10 px-2 py-0.5 text-[10px] font-medium text-[#4A5954]">
                  已缓存 · 未消耗额度
                </span>
              )}
              {!isFromCache && result.runtimeMode === 'live-ai' && (
                <span className="rounded-md bg-emeraldLab-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emeraldLab-800">
                  实时推理
                </span>
              )}
              {onRefreshAi && !isStreamingAi && (
                <button
                  type="button"
                  onClick={onRefreshAi}
                  title="重新调用 AI 生成最新解读"
                  className="inline-flex items-center gap-1 rounded-md border border-black/10 bg-white px-2 py-0.5 text-[10px] font-medium text-[#3B4A45] hover:border-emeraldLab-600 hover:text-emeraldLab-700 transition-colors"
                >
                  <RotateCw className="h-2.5 w-2.5" />
                  重新生成
                </button>
              )}
            </div>
          </div>
          {result.aiInsight && <RichText text={result.aiInsight} />}
        </div>
      )}

      {/* 演示保护模式或访客模式轻量提示 */}
      {result.runtimeNotice && !isStreamingAi && (
        <p className="mt-3 text-[11px] text-[#5B6B65] bg-white/70 border border-black/[0.06] rounded-xl px-3 py-2 leading-relaxed">
          {result.runtimeNotice}
        </p>
      )}

      {/* 建议与替代方案 */}
      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="rounded-2xl bg-white/85 border border-black/[0.08] p-4 min-w-0">
          <p className="text-xs font-bold text-[#0F1916] flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-emeraldLab-600 shrink-0" />
            安全建议
          </p>
          <ul className="mt-2 space-y-1.5 text-xs sm:text-[13px] text-[#3B4A45] leading-relaxed">
            {result.aiRecommendations.map((rec) => (
              <li key={rec} className="flex items-start gap-1.5">
                <span className="text-emeraldLab-600 font-bold shrink-0">•</span>
                <span>{rec}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl bg-white/85 border border-black/[0.08] p-4 min-w-0">
          <p className="text-xs font-bold text-[#0F1916] flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emeraldLab-600 shrink-0" />
            更优替代方案
          </p>
          <ul className="mt-2 space-y-1.5 text-xs sm:text-[13px] text-[#3B4A45] leading-relaxed">
            {result.saferAlternatives.map((alt) => (
              <li key={alt} className="flex items-start gap-1.5">
                <span className="text-emeraldLab-600 font-bold shrink-0">→</span>
                <span>{alt}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* 底部操作与声明 */}
      <div className="mt-5 pt-4 border-t border-black/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenPoster}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1916] px-4 py-2 text-xs font-semibold text-white hover:bg-emeraldLab-700 transition-colors"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" />
            <span>生成家庭分享长图</span>
          </button>

          {result.canExportSchedule && (
            <button
              type="button"
              onClick={handleExportIcs}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1916] hover:bg-alabaster transition-colors"
            >
              <CalendarPlus className="h-3.5 w-3.5 text-emeraldLab-700 shrink-0" />
              <span>导出服药提醒日历</span>
            </button>
          )}
        </div>

        <p className="text-[11px] text-[#667771]">
          * 基于国标与药品说明书辅助核验，不替代医师诊断
        </p>
      </div>
    </motion.div>
  );
}
