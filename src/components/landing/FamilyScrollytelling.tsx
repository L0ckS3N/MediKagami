'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';

type RiskTone = 'danger' | 'caution' | 'safe';

interface SpecimenIngredient {
  id: string;
  label: string;
}

interface GenerationAssessment {
  id: 'self' | 'grandpa' | 'baby';
  folio: string;
  memberName: string;
  age: string;
  profileSummary: string;
  verdictLabel: string;
  tone: RiskTone;
  headline: string;
  explanation: string;
  rulerLabel: string;
  rulerReading: string;
  rulerPercent: number;
  flaggedIngredientIds: Record<string, RiskTone>;
}

interface BroadsheetSpecimen {
  id: string;
  sampleId: string;
  title: string;
  category: string;
  barcode: string;
  netWeight: string;
  imageSrc: string;
  imageAlt: string;
  ingredients: SpecimenIngredient[];
  generations: GenerationAssessment[];
}

const SPECIMENS: BroadsheetSpecimen[] = [
  {
    id: 'yolk-pie',
    sampleId: 'sample-yolk-pie',
    title: '法式夹心蛋黄派（旧标）',
    category: '烘焙糕点样本',
    barcode: '6902891023045',
    netWeight: '每 2 枚 56g',
    imageSrc: '/samples/yolk-pie.webp',
    imageAlt: '切开的法式夹心蛋黄派与带壳花生样本静物摄影',
    ingredients: [
      { id: 'flour', label: '小麦粉' },
      { id: 'egg', label: '全蛋液' },
      { id: 'sugar', label: '白砂糖' },
      { id: 'shortening', label: '起酥油' },
      { id: 'alcohol', label: '食用酒精' },
      { id: 'dha', label: '脱氢乙酸钠' },
      { id: 'peanut', label: '花生蛋白痕量' },
      { id: 'yellow', label: '柠檬黄' },
    ],
    generations: [
      {
        id: 'baby',
        folio: '01',
        memberName: '儿童',
        age: '5 岁',
        profileSummary: '花生强致敏原 / 儿童膳食规范',
        verdictLabel: '绝对禁食',
        tone: 'danger',
        headline: '花生蛋白致敏 + 新国标禁用防腐剂',
        explanation:
          '产线含花生蛋白极易诱发儿童急性过敏休克；同时含《GB 2760-2024》已禁止用于糕点的脱氢乙酸钠及保鲜食用酒精。',
        rulerLabel: '过敏与新国标红线',
        rulerReading: '2 项高危命中',
        rulerPercent: 100,
        flaggedIngredientIds: {
          peanut: 'danger',
          dha: 'danger',
          alcohol: 'danger',
          yellow: 'caution',
        },
      },
      {
        id: 'grandpa',
        folio: '02',
        memberName: '老人',
        age: '68 岁',
        profileSummary: '高血压与糖尿病 / 药箱在服 3 药',
        verdictLabel: '高危慎避',
        tone: 'danger',
        headline: '旧标防腐剂叠加高脂高糖负荷',
        explanation:
          '除脱氢乙酸钠外，含食用酒精若近期服用头孢类药物存在双硫仑隐患；两枚即突破控糖老人日糖限额。',
        rulerLabel: '游离糖占日限',
        rulerReading: '14.5g / 12g',
        rulerPercent: 121,
        flaggedIngredientIds: {
          dha: 'danger',
          alcohol: 'danger',
          sugar: 'caution',
          shortening: 'caution',
        },
      },
      {
        id: 'self',
        folio: '03',
        memberName: '青年',
        age: '22 岁',
        profileSummary: '控糖减脂 / 控糖上限 25g',
        verdictLabel: '不建议选购',
        tone: 'caution',
        headline: '新国标禁添防腐剂，建议换新批次',
        explanation:
          '该旧标准配料仍保留糕点禁用添加剂脱氢乙酸钠，且精制糖与起酥油热量密度高，宜换选无脱氢乙酸钠的新标全麦烘焙。',
        rulerLabel: '游离糖占日限',
        rulerReading: '14.5g / 25g',
        rulerPercent: 58,
        flaggedIngredientIds: {
          dha: 'danger',
          sugar: 'caution',
          shortening: 'caution',
        },
      },
    ],
  },
  {
    id: 'braised-pork',
    sampleId: 'sample-meal-braised-pork',
    title: '红烧肉盖饭配例汤',
    category: '日常中式餐盘样本',
    barcode: 'MEAL-775-KCAL',
    netWeight: '约 775 kcal',
    imageSrc: '/samples/meal-braised-pork.webp',
    imageAlt: '红烧五花肉盖饭与紫菜蛋花例汤俯拍静物摄影',
    ingredients: [
      { id: 'pork', label: '红烧五花肉 120g' },
      { id: 'rice', label: '蒸白米饭 220g' },
      { id: 'veg', label: '蒜蓉油麦菜 110g' },
      { id: 'soup', label: '紫菜蛋花例汤 200mL' },
      { id: 'sodium', label: '估算总钠 1614mg' },
      { id: 'fat', label: '脂肪供能比 46%' },
    ],
    generations: [
      {
        id: 'grandpa',
        folio: '01',
        memberName: '老人',
        age: '68 岁',
        profileSummary: '高血压控钠 1500mg / 2 型糖尿病',
        verdictLabel: '显著超标',
        tone: 'danger',
        headline: '单餐钠含量突破全天控压上限',
        explanation:
          '卤汁与快餐例汤叠加钠约 1614mg（占控压全天上限 108%），精制白米饭升糖偏快，建议去汤、少浇肉汁并减半主食。',
        rulerLabel: '单餐钠占日限',
        rulerReading: '1614mg / 1500mg',
        rulerPercent: 108,
        flaggedIngredientIds: {
          sodium: 'danger',
          pork: 'danger',
          soup: 'caution',
          rice: 'caution',
          veg: 'safe',
        },
      },
      {
        id: 'self',
        folio: '02',
        memberName: '青年',
        age: '22 岁',
        profileSummary: '控糖减脂 / 日常热量参考 1800 kcal',
        verdictLabel: '注意份量',
        tone: 'caution',
        headline: '油脂密度偏高，单餐占全日热量 43%',
        explanation:
          '优质动物蛋白 26.1g 表现尚可，但五花肉与快炒用油使脂肪占比达 46%。若搭配清淡晚餐仍可控制在热量缺口内。',
        rulerLabel: '单餐热量占日限',
        rulerReading: '775 / 1800 kcal',
        rulerPercent: 43,
        flaggedIngredientIds: {
          fat: 'caution',
          pork: 'caution',
          rice: 'caution',
          veg: 'safe',
        },
      },
      {
        id: 'baby',
        folio: '03',
        memberName: '儿童',
        age: '5 岁',
        profileSummary: '无坚果过敏触发 / 需控盐',
        verdictLabel: '宜清淡减盐',
        tone: 'caution',
        headline: '未检出花生致敏原，但调味过咸',
        explanation:
          '餐盘配菜未涉及花生风险，但单餐钠与红烧糖汁偏重；儿童分食时应先用温水涮去表面卤汁并补充时蔬。',
        rulerLabel: '儿童参考钠占比',
        rulerReading: '1614mg / 1200mg',
        rulerPercent: 135,
        flaggedIngredientIds: {
          sodium: 'danger',
          soup: 'caution',
          veg: 'safe',
        },
      },
    ],
  },
];

export function FamilyScrollytelling() {
  const [specimenIdx, setSpecimenIdx] = useState(0);
  const [focusedMemberId, setFocusedMemberId] = useState<string>(
    SPECIMENS[0].generations[0].id
  );

  const specimen = SPECIMENS[specimenIdx];
  const activeGen =
    specimen.generations.find((g) => g.id === focusedMemberId) ??
    specimen.generations[0];

  const handleSwitchSpecimen = (idx: number) => {
    setSpecimenIdx(idx);
    setFocusedMemberId(SPECIMENS[idx].generations[0].id);
  };

  return (
    <section
      id="scenarios"
      className="bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-10">
        {/* 顶部标题与样本切换行（无眉标，无居中堆砌） */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[var(--border-hairline)]">
          <div className="max-w-2xl space-y-3 min-w-0">
            <h2 className="display-head font-serif font-bold text-[28px] sm:text-[38px] leading-[1.18] tracking-[-0.02em] text-[var(--ink-primary)]">
              同一份食物，三类人群的临床实况同屏对照。
            </h2>
            <p className="prose-pretty text-[15px] sm:text-[16px] leading-[1.6] text-[var(--ink-secondary)]">
              移动鼠标或点击下方任意人群列（儿童、老人、青年），顶部原始配料栏将即时标出对应人群真正需要回避的成分与阈值红线。
            </p>
          </div>

          <div
            role="tablist"
            aria-label="对照样本选择"
            className="inline-flex shrink-0 border border-[var(--border-strong)] rounded-[4px] bg-[var(--bg-canvas)] p-0.5 self-start lg:self-end"
          >
            {SPECIMENS.map((item, idx) => {
              const active = idx === specimenIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSwitchSpecimen(idx)}
                  className={cn(
                    'relative overflow-hidden px-3.5 py-2 rounded-[3px] text-[13px] font-medium transition-[background-color,color] duration-150 whitespace-nowrap',
                    active
                      ? 'bg-[#0B1210] text-[#F6F5F0]'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  )}
                >
                  {item.title}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar-dark"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 样本档案与动态配料 X 光条 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center border border-[var(--border-hairline)] bg-[var(--bg-canvas)] rounded-[4px] p-4 sm:p-5">
          <div className="lg:col-span-4 flex items-center gap-4 min-w-0">
            <img
              src={specimen.imageSrc}
              alt={specimen.imageAlt}
              className="h-20 w-28 sm:h-24 sm:w-32 shrink-0 rounded-[3px] object-cover outline outline-1 -outline-offset-1 outline-black/10"
            />
            <div className="min-w-0 space-y-1">
              <p className="text-[12px] text-[var(--ink-secondary)]">
                {specimen.category}
              </p>
              <h3 className="font-serif text-[18px] font-bold text-[var(--ink-primary)] leading-[1.3]">
                {specimen.title}
              </h3>
              <div className="flex items-center gap-3 font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
                <span>{specimen.netWeight}</span>
                <span aria-hidden="true" className="h-3 w-px bg-[var(--border-hairline)]" />
                <span className="truncate">{specimen.barcode}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 lg:border-l lg:border-[var(--border-hairline)] lg:pl-6 space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="text-[var(--ink-secondary)]">
                当前聚焦透视：<strong className="font-semibold text-[var(--ink-primary)]">{activeGen.memberName}</strong>
              </span>
              <span className="text-[var(--ink-secondary)]">
                红线为禁避风险，琥珀线为定量提醒
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {specimen.ingredients.map((ing) => {
                const flaggedTone = activeGen.flaggedIngredientIds[ing.id];
                return (
                  <span
                    key={ing.id}
                    className={cn(
                      'inline-flex items-center px-2.5 py-1 text-[13px] rounded-[3px] border transition-[background-color,border-color,color,opacity] duration-150',
                      flaggedTone === 'danger'
                        ? 'bg-risk-dangerBg border-risk-danger text-[#991B1B] font-semibold border-b-2'
                        : flaggedTone === 'caution'
                        ? 'bg-risk-cautionBg border-risk-caution text-[#854D0E] font-medium border-b-2'
                        : flaggedTone === 'safe'
                        ? 'bg-risk-safeBg border-risk-safe text-emeraldLab-900 font-medium'
                        : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-secondary)] opacity-65'
                    )}
                  >
                    {ing.label}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* 三代人同时呈现的建筑细线对照矩阵（摒弃隐藏 2/3 信息的 Tab 卡） */}
        <div className="grid grid-cols-1 lg:grid-cols-3 border border-[var(--border-hairline)] rounded-[4px] bg-[var(--bg-surface)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
          {specimen.generations.map((gen) => {
            const isSelected = gen.id === activeGen.id;
            const isDanger = gen.tone === 'danger';

            return (
              <div
                key={gen.id}
                onMouseEnter={() => setFocusedMemberId(gen.id)}
                className={cn(
                  'relative flex flex-col justify-between p-6 sm:p-7 transition-colors duration-150 min-w-0',
                  isSelected ? 'bg-[var(--bg-canvas)]/70' : 'bg-[var(--bg-surface)]'
                )}
              >
                {/* 顶部激活标尺指示线 */}
                <div
                  aria-hidden="true"
                  className={cn(
                    'absolute top-0 inset-x-0 h-[3px] transition-opacity duration-150',
                    isSelected ? 'opacity-100' : 'opacity-0',
                    isDanger ? 'bg-risk-danger' : 'bg-risk-caution'
                  )}
                />

                <div className="space-y-5">
                  {/* 成员序号、身份与 PMDA 框线裁决印 */}
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setFocusedMemberId(gen.id)}
                      onFocus={() => setFocusedMemberId(gen.id)}
                      aria-pressed={isSelected}
                      className="text-left min-w-0 group"
                    >
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-[13px] tabular-num text-emeraldLab-700 font-semibold">
                          {gen.folio}
                        </span>
                        <span className="font-serif text-[20px] font-bold text-[var(--ink-primary)] group-hover:text-emeraldLab-700 transition-colors duration-150">
                          {gen.memberName}
                        </span>
                        <span className="font-mono text-[12px] tabular-num text-[var(--ink-secondary)]">
                          {gen.age}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] text-[var(--ink-secondary)]">
                        {gen.profileSummary}
                      </p>
                    </button>

                    <span
                      className={cn(
                        'shrink-0 px-2.5 py-1 rounded-[3px] border-[1.5px] text-[12px] font-bold whitespace-nowrap',
                        isDanger
                          ? 'border-risk-danger bg-risk-dangerBg text-[#991B1B]'
                          : 'border-risk-caution bg-risk-cautionBg text-[#854D0E]'
                      )}
                    >
                      {gen.verdictLabel}
                    </span>
                  </div>

                  {/* 核心临床结论 */}
                  <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
                    <h3 className="text-[16px] font-bold text-[var(--ink-primary)] leading-[1.35]">
                      {gen.headline}
                    </h3>
                    <p className="text-[14px] leading-[1.6] text-[var(--ink-secondary)] prose-pretty">
                      {gen.explanation}
                    </p>
                  </div>
                </div>

                {/* 底部校准阈值标尺（含 100% 每日上限刻度线） */}
                <div className="mt-6 pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2 text-[12px]">
                    <span className="text-[var(--ink-secondary)]">{gen.rulerLabel}</span>
                    <span
                      className={cn(
                        'font-mono font-semibold tabular-num',
                        isDanger ? 'text-risk-danger' : 'text-risk-caution'
                      )}
                    >
                      {gen.rulerReading}
                    </span>
                  </div>

                  <div className="relative h-2 w-full bg-[var(--ink-primary)]/10 rounded-[2px]">
                    {/* 100% 日限刻度垂直标记（位于 75% 视口宽处，允许展示超标溢出） */}
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -bottom-1 left-[75%] w-[1.5px] bg-[var(--ink-primary)]/60 z-10"
                    />
                    <div
                      className={cn(
                        'h-full w-full rounded-[2px] origin-left transition-transform duration-300 ease-out',
                        isDanger ? 'bg-risk-danger' : 'bg-risk-caution'
                      )}
                      style={{
                        transform: `scaleX(${Math.min(1, gen.rulerPercent / 133)})`,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1 text-[12px]">
                    <span className="font-mono text-[11px] tabular-num text-[var(--ink-secondary)]">
                      竖线 = 100% 上限
                    </span>
                    <Link
                      href={`/workbench?sample=${specimen.sampleId}`}
                      className="inline-flex items-center gap-1 font-medium text-emeraldLab-700 hover:text-emeraldLab-900 transition-colors duration-150"
                    >
                      <span>工作台实测</span>
                      <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
