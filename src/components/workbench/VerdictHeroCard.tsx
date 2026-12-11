'use client';

import React from 'react';
import { motion } from 'framer-motion';
import {
  AlertOctagon,
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  PhoneCall,
  Share2,
  Sparkles,
} from 'lucide-react';
import type { AnalysisResult } from '@/types/medilens';
import { buildMedicationIcs, cn, getRiskMeta, triggerFileDownload } from '@/lib/utils';

interface VerdictHeroCardProps {
  result: AnalysisResult;
  onOpenPoster: () => void;
}

export function VerdictHeroCard({ result, onOpenPoster }: VerdictHeroCardProps) {
  const meta = getRiskMeta(result.overallRisk);

  // 急症 120 紧急提醒卡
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
