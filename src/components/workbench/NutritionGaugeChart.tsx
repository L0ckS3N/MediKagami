'use client';

import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalysisResult } from '@/types/medilens';
import { cn, getRiskMeta } from '@/lib/utils';

interface NutritionGaugeChartProps {
  result: AnalysisResult;
}

export function NutritionGaugeChart({ result }: NutritionGaugeChartProps) {
  if (!result.nrvMetrics || !result.nutrition) return null;

  const chartData = result.nrvMetrics.map((m) => ({
    ...m,
    cappedPercent: Math.min(m.percent, 180),
  }));

  return (
    <div className="rounded-[26px] bg-ivory border border-black/10 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-base font-bold text-[#0F1916]">
            个性化营养 NRV% 仪表盘
          </h4>
          <p className="text-xs text-[#5B6B65] mt-0.5">
            按「{result.profileSnapshotName}」每日安全红线实时核算（基准：{result.nutrition.servingLabel}）
          </p>
        </div>
        <span className="font-mono text-[11px] rounded-lg bg-alabaster px-2.5 py-1 border border-black/[0.07] text-[#465650]">
          100% 虚线 = 全天安全上限
        </span>
      </div>

      {/* Recharts 动态柱状图 */}
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 6, right: 24, left: 6, bottom: 6 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(15,25,22,0.08)" horizontal={false} />
            <XAxis
              type="number"
              domain={[0, 180]}
              tickFormatter={(v) => `${v}%`}
              tick={{ fontSize: 11, fill: '#5B6B65' }}
              axisLine={false}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={62}
              tick={{ fontSize: 12, fill: '#0F1916', fontWeight: 600 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(13, 122, 90, 0.05)' }}
              formatter={(_val, _name, item) => {
                const payload = item?.payload as (typeof chartData)[number] | undefined;
                if (!payload) return ['', ''];
                return [
                  `${payload.value}${payload.unit} / 限额 ${payload.limit}${payload.unit}（${payload.percent}%）`,
                  payload.label,
                ];
              }}
              contentStyle={{
                borderRadius: '14px',
                border: '1px solid rgba(15,25,22,0.12)',
                backgroundColor: '#FCFBF8',
                fontSize: '12px',
              }}
            />
            <ReferenceLine
              x={100}
              stroke="#D92D20"
              strokeDasharray="4 4"
              strokeWidth={1.5}
            />
            <Bar dataKey="cappedPercent" radius={[0, 10, 10, 0]} barSize={22}>
              {chartData.map((entry) => {
                const fill =
                  entry.status === 'HIGH' || entry.status === 'FATAL'
                    ? '#D92D20'
                    : entry.status === 'CAUTION'
                    ? '#D98200'
                    : '#0E8A5F';
                return <Cell key={entry.label} fill={fill} />;
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* 精确数字卡片 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {result.nrvMetrics.map((m) => {
          const meta = getRiskMeta(m.status);
          return (
            <div
              key={m.label}
              className="rounded-2xl bg-alabaster border border-black/[0.06] p-3"
            >
              <p className="text-[11px] text-[#5B6B65]">{m.label}</p>
              <p className={cn('mt-1 font-mono text-lg font-extrabold', meta.colorText)}>
                {m.percent}%
              </p>
              <p className="font-mono text-[10px] text-[#667771]">
                {m.value}
                {m.unit} / {m.limit}
                {m.unit}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
