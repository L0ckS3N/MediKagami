'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useInView } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import { ScrollDepthSection } from '@/components/landing/ScrollDepthSection';
import { ShowcaseImage } from '@/components/ui/ShowcaseImage';
import { useHydratedReducedMotion } from '@/lib/use-hydrated-reduced-motion';
import { cn } from '@/lib/utils';

interface CollisionScene {
  id: 'acetaminophen' | 'disulfiram';
  caseCode: string;
  sampleId: string;
  tabLabel: string;
  imageFile: string;
  imageAlt: string;
  drugA: {
    title: string;
    category: string;
    ingredients: Array<{ name: string; danger: boolean }>;
  };
  drugB: {
    title: string;
    category: string;
    ingredients: Array<{ name: string; danger: boolean }>;
  };
  diagram: {
    title: string;
    desc: string;
    sourceALabel: string;
    sourceADose: string;
    sourceBLabel: string;
    sourceBDose: string;
    edgeLabelTop: string;
    edgeLabelBottom: string;
    convergenceTitle: string;
    convergenceSub: string;
    mechanismTitle: string;
    mechanismSub: string;
    outcomeTitle: string;
    outcomeSub: string;
  };
  verdictTitle: string;
  dangerMetric: string;
  advice: string;
  refLabel: string;
}

const COLLISION_SCENES: Record<CollisionScene['id'], CollisionScene> = {
  acetaminophen: {
    id: 'acetaminophen',
    caseCode: '01',
    sampleId: 'sample-cold-meds',
    tabLabel: '999 感冒灵胶囊 × 泰诺林',
    imageFile: 'cold-meds.webp',
    imageAlt: '泰诺林对乙酰氨基酚缓释片与 999 感冒灵胶囊药盒同框实拍图',
    drugA: {
      title: '999 感冒灵胶囊',
      category: '复方感冒药 / OTC',
      ingredients: [
        { name: '对乙酰氨基酚 200mg/次', danger: true },
        { name: '马来酸氯苯那敏 4mg', danger: true },
        { name: '咖啡因 / 三叉苦 / 野菊花', danger: false },
      ],
    },
    drugB: {
      title: '泰诺林 · 对乙酰氨基酚缓释片',
      category: '单一解热镇痛药 / OTC',
      ingredients: [
        { name: '对乙酰氨基酚 650mg/片', danger: true },
        { name: '双层缓释持续释放 8 小时', danger: false },
        { name: '与复方感冒药同服极易超量', danger: true },
      ],
    },
    diagram: {
      title: '复方感冒药与对乙酰氨基酚缓释片重复叠加药理路径图',
      desc: '展示 999 感冒灵胶囊与泰诺林对乙酰氨基酚缓释片中对乙酰氨基酚剂量叠加引发肝损伤的风险链路。',
      sourceALabel: '999 感冒灵胶囊',
      sourceADose: '对乙酰氨基酚 200mg',
      sourceBLabel: '泰诺林 缓释片',
      sourceBDose: '对乙酰氨基酚 650mg',
      edgeLabelTop: '同源成分',
      edgeLabelBottom: '剂量叠加',
      convergenceTitle: '单次重复叠加 ≥ 850mg',
      convergenceSub: '日累计极易突破 2000mg 安全线',
      mechanismTitle: '肝脏谷胱甘肽耗竭',
      mechanismSub: 'NAPQI 毒性代谢物蓄积',
      outcomeTitle: '急性药物性肝损伤',
      outcomeSub: 'MCP 确定性硬锁红灯',
    },
    verdictTitle: '对乙酰氨基酚重复叠加',
    dangerMetric: '单日过量易引发急性肝损伤',
    advice: '严禁同时服用含相同对乙酰氨基酚成分的复方感冒药与解热镇痛药，请仅保留其中一种，并核对单日总剂量。',
    refLabel: '参考依据：《中国药典》',
  },
  disulfiram: {
    id: 'disulfiram',
    caseCode: '02',
    sampleId: 'sample-cefixime-huoxiang',
    tabLabel: '头孢克肟 × 藿香正气水',
    imageFile: 'cefixime-huoxiang.webp',
    imageAlt: '头孢克肟胶囊药盒与藿香正气水同框实拍图',
    drugA: {
      title: '头孢克肟胶囊',
      category: '头孢类抗生素 / 处方药',
      ingredients: [
        { name: '头孢菌素类活性成分', danger: true },
        { name: '抑制体内乙醛脱氢酶', danger: true },
        { name: '停药 7 日内仍需禁醇', danger: false },
      ],
    },
    drugB: {
      title: '传统藿香正气水',
      category: '含醇中成药 / OTC',
      ingredients: [
        { name: '含乙醇（酒精）40%–50%', danger: true },
        { name: '广藿香油 / 紫苏叶油', danger: false },
        { name: '陈皮 / 厚朴 / 白芷提取物', danger: false },
      ],
    },
    diagram: {
      title: '头孢菌素与含醇中成药双硫仑样反应药理路径图',
      desc: '展示头孢克肟胶囊与含 40% 至 50% 乙醇的藿香正气水联用抑制乙醛脱氢酶导致双硫仑休克的路径。',
      sourceALabel: '头孢克肟胶囊',
      sourceADose: '头孢菌素活性结构',
      sourceBLabel: '传统藿香正气水',
      sourceBDose: '乙醇含量 40%–50%',
      edgeLabelTop: '阻断代谢酶',
      edgeLabelBottom: '高浓度乙醇',
      convergenceTitle: '乙醛脱氢酶（ALDH）受抑',
      convergenceSub: '乙醇氧化停滞于乙醛阶段',
      mechanismTitle: '体内乙醛急剧蓄积',
      mechanismSub: '血管扩张与交感神经紊乱',
      outcomeTitle: '双硫仑样休克风险',
      outcomeSub: 'MCP 确定性硬锁红灯',
    },
    verdictTitle: '头孢菌素 × 酒精（双硫仑反应）',
    dangerMetric: '短时间内可引发血压骤降与休克',
    advice: '绝对禁服！服药期间及停药 7 日内如需解暑，请改用不含酒精的藿香正气软胶囊或口服液。',
    refLabel: '参考依据：临床用药警示',
  },
};

export function DrugCollisionStage() {
  const prefersReducedMotion = useHydratedReducedMotion();
  const [sceneKey, setSceneKey] = useState<CollisionScene['id']>('acetaminophen');
  const [hasSwitchedScene, setHasSwitchedScene] = useState(false);
  const diagramRef = useRef<HTMLDivElement | null>(null);
  const verdictRef = useRef<HTMLDivElement | null>(null);
  const diagramInView = useInView(diagramRef, { once: true, amount: 0.25 });
  const verdictInView = useInView(verdictRef, { once: true, amount: 0.2 });

  const scene = COLLISION_SCENES[sceneKey];
  const traceActive = prefersReducedMotion || diagramInView;
  const verdictBarActive = prefersReducedMotion || diagramInView || verdictInView;
  const t0 = hasSwitchedScene ? 0.04 : 0.12;
  const easeOutCurve = [0.2, 0, 0, 1] as const;

  const handleSelectScene = (key: CollisionScene['id']) => {
    if (key === sceneKey) return;
    setHasSwitchedScene(true);
    setSceneKey(key);
  };

  return (
    <ScrollDepthSection
      id="collision"
      sectionClassName="scroll-mt-14 dark-surface bg-[#0B1210] text-[#F6F5F0] border-b border-[rgba(246,245,240,0.12)] py-16 sm:py-24"
      innerClassName="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-10"
      chrome={
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-prism-bar-dark opacity-80"
        />
      }
    >
        {/* 标题与案例切换 */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.32, ease: 'easeOut' }
          }
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[rgba(246,245,240,0.14)]"
        >
          <div className="max-w-2xl space-y-3 min-w-0">
            <h2 className="display-head font-serif font-bold text-[28px] sm:text-[38px] leading-[1.18] tracking-[-0.02em] text-[#F6F5F0]">
              两盒居家常备药，还原隐藏成分的叠加路径。
            </h2>
            <p className="prose-pretty text-[15px] sm:text-[16px] leading-[1.6] text-[rgba(246,245,240,0.78)]">
              拆解中西复方药的有效活性成分，与常备药箱自动交叉比对，在服药前截断重复过量与致命配伍。
            </p>
          </div>

          <div
            role="tablist"
            aria-label="多药冲突机制案例"
            className="inline-flex flex-wrap sm:flex-nowrap shrink-0 border border-[rgba(246,245,240,0.2)] rounded-[4px] bg-[#101C18] p-0.5 self-start lg:self-end"
          >
            {(Object.keys(COLLISION_SCENES) as Array<CollisionScene['id']>).map(
              (key, idx, allKeys) => {
                const item = COLLISION_SCENES[key];
                const active = sceneKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    onKeyDown={(e) => {
                      let nextIdx: number | null = null;
                      if (e.key === 'ArrowRight') {
                        nextIdx = (idx + 1) % allKeys.length;
                      } else if (e.key === 'ArrowLeft') {
                        nextIdx = (idx - 1 + allKeys.length) % allKeys.length;
                      } else if (e.key === 'Home') {
                        nextIdx = 0;
                      } else if (e.key === 'End') {
                        nextIdx = allKeys.length - 1;
                      }
                      if (nextIdx !== null) {
                        e.preventDefault();
                        handleSelectScene(allKeys[nextIdx]);
                        const buttons =
                          e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                            '[role="tab"]'
                          );
                        buttons?.[nextIdx]?.focus();
                      }
                    }}
                    onClick={() => handleSelectScene(key)}
                    className={cn(
                      'focus-ring-inset focus-visible:z-10 relative overflow-hidden inline-flex items-baseline gap-2 px-4 py-2 rounded-[3px] text-[13px] font-medium transition-[background-color,color] duration-150 whitespace-nowrap',
                      active
                        ? 'bg-[#F6F5F0] text-[#0B1210] focus-ring-on-light'
                        : 'text-[rgba(246,245,240,0.78)] hover:text-[#F6F5F0]'
                    )}
                  >
                    <span
                      className={cn(
                        'font-mono text-[11px] tabular-num',
                        active ? 'text-[#B8530A] font-semibold' : 'text-emeraldLab-500'
                      )}
                    >
                      {item.caseCode}
                    </span>
                    <span>{item.tabLabel}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-prism-bar"
                      />
                    )}
                  </button>
                );
              }
            )}
          </div>
        </motion.div>

        {/* 12 栏建筑工程图板：左药剂档案 / 中正交药理路径图 / 右 PMDA 截断裁决 */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.12 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.34, delay: 0.06, ease: 'easeOut' }
          }
          className="grid grid-cols-1 lg:grid-cols-12 border border-[rgba(246,245,240,0.16)] rounded-[4px] bg-[#0B1210] divide-y lg:divide-y-0 lg:divide-x divide-[rgba(246,245,240,0.14)]"
        >
          {/* 左 4 栏：样本实拍 + 双药品成分档案 */}
          <div className="lg:col-span-4 bg-[#101C18]/50 flex flex-col divide-y divide-[rgba(246,245,240,0.12)] min-w-0">
            <div className="p-4 sm:p-5">
              <div className="overflow-hidden rounded-[3px] aspect-[16/9] bg-[#F6F5F0]">
                <ShowcaseImage
                  filename={scene.imageFile}
                  alt={scene.imageAlt}
                  className="h-full w-full object-cover outline outline-1 -outline-offset-1 outline-white/10"
                />
              </div>
            </div>

            {[
              { code: 'A', data: scene.drugA },
              { code: 'B', data: scene.drugB },
            ].map(({ code, data }) => (
              <div key={code} className="p-4 sm:p-5 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-emeraldLab-500 shrink-0">
                      药品 {code}
                    </span>
                    <h3 className="font-serif text-[16px] font-bold text-[#F6F5F0] truncate">
                      {data.title}
                    </h3>
                  </div>
                  <span className="text-[11px] text-[rgba(246,245,240,0.68)] shrink-0">
                    {data.category}
                  </span>
                </div>

                <ul className="space-y-1.5">
                  {data.ingredients.map((ing) => (
                    <li
                      key={ing.name}
                      className={cn(
                        'pl-3 py-1.5 text-[13px] border-l-2 leading-[1.4]',
                        ing.danger
                          ? 'border-[#D92D20] bg-[#D92D20]/12 text-[#FEECEB] font-medium'
                          : 'border-[rgba(246,245,240,0.2)] text-[rgba(246,245,240,0.75)]'
                      )}
                    >
                      {ing.name}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* 中 5 栏：Diagram Design 正交药理汇流图（零斜线、带不透明遮罩、箭头在节点底层） */}
          <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between bg-[#0B1210] min-w-0">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-[rgba(246,245,240,0.12)] text-[12px]">
              <span className="font-medium text-[#F6F5F0]">
                药理交互正交路径图
              </span>
              <span className="font-mono text-[11px] tabular-num text-emeraldLab-500">
                案例 {scene.caseCode} / 确定性图谱
              </span>
            </div>

            <div ref={diagramRef} className="my-4">
              <svg
                viewBox="0 0 520 308"
                role="img"
                aria-labelledby={`collision-svg-title-${scene.id} collision-svg-desc-${scene.id}`}
                className="w-full h-auto block"
              >
                <title id={`collision-svg-title-${scene.id}`}>
                  {scene.diagram.title}
                </title>
                <desc id={`collision-svg-desc-${scene.id}`}>
                  {scene.diagram.desc}
                </desc>

                <g key={scene.id}>
                  {/* 1. 正交连线层（严格 r=8 直角弯头，随滚入/切案按因果顺序描边汇流） */}
                  {/* 药品 A -> 中央成分汇流节点 */}
                  <motion.path
                    d="M 154 52 H 242 Q 250 52 250 60 V 96"
                    fill="none"
                    stroke="#D92D20"
                    strokeWidth="1.6"
                    initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.25 }}
                    animate={traceActive ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.25 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : {
                            pathLength: { duration: 0.42, delay: t0, ease: easeOutCurve },
                            opacity: { duration: 0.14, delay: t0 },
                          }
                    }
                  />
                  <motion.polygon
                    points="246.5,95 253.5,95 250,102.5"
                    fill="#D92D20"
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: traceActive ? 1 : 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.14, delay: t0 + 0.36, ease: 'easeOut' }
                    }
                  />

                  {/* 药品 B -> 中央成分汇流节点 */}
                  <motion.path
                    d="M 154 216 H 242 Q 250 216 250 208 V 172"
                    fill="none"
                    stroke="#D92D20"
                    strokeWidth="1.6"
                    initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.25 }}
                    animate={traceActive ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.25 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : {
                            pathLength: { duration: 0.42, delay: t0, ease: easeOutCurve },
                            opacity: { duration: 0.14, delay: t0 },
                          }
                    }
                  />
                  <motion.polygon
                    points="246.5,173 253.5,173 250,165.5"
                    fill="#D92D20"
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: traceActive ? 1 : 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.14, delay: t0 + 0.36, ease: 'easeOut' }
                    }
                  />

                  {/* 汇流节点 -> 生理代谢机制节点 */}
                  <motion.path
                    d="M 334 134 H 342 Q 350 134 350 126 V 60 Q 350 52 358 52 H 359"
                    fill="none"
                    stroke="rgba(246,245,240,0.62)"
                    strokeWidth="1.5"
                    initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.25 }}
                    animate={traceActive ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.25 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : {
                            pathLength: { duration: 0.32, delay: t0 + 0.5, ease: easeOutCurve },
                            opacity: { duration: 0.12, delay: t0 + 0.5 },
                          }
                    }
                  />
                  <motion.polygon
                    points="357.5,48.5 357.5,55.5 364.5,52"
                    fill="rgba(246,245,240,0.62)"
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: traceActive ? 1 : 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.14, delay: t0 + 0.76, ease: 'easeOut' }
                    }
                  />

                  {/* 生理代谢机制 -> 临床终局硬锁节点 */}
                  <motion.path
                    d="M 438 80 V 176"
                    fill="none"
                    stroke="#D92D20"
                    strokeWidth="1.6"
                    initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.25 }}
                    animate={traceActive ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.25 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : {
                            pathLength: { duration: 0.24, delay: t0 + 0.84, ease: easeOutCurve },
                            opacity: { duration: 0.12, delay: t0 + 0.84 },
                          }
                    }
                  />
                  <motion.polygon
                    points="434.5,175 441.5,175 438,182.5"
                    fill="#D92D20"
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: traceActive ? 1 : 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.12, delay: t0 + 1.02, ease: 'easeOut' }
                    }
                  />

                  {/* 路径标注（置于不透明遮罩之上，距离线段 ≥8px） */}
                  <motion.g
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: traceActive ? 1 : 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.2, delay: t0 + 0.22, ease: 'easeOut' }
                    }
                  >
                    <rect x="170" y="26" width="56" height="18" rx="2" fill="#0B1210" />
                    <text
                      x="198"
                      y="38"
                      textAnchor="middle"
                      fill="rgba(246,245,240,0.82)"
                      fontSize="10"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.edgeLabelTop}
                    </text>

                    <rect x="170" y="224" width="56" height="18" rx="2" fill="#0B1210" />
                    <text
                      x="198"
                      y="236"
                      textAnchor="middle"
                      fill="rgba(246,245,240,0.82)"
                      fontSize="10"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.edgeLabelBottom}
                    </text>
                  </motion.g>

                  <motion.g
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: traceActive ? 1 : 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.16, delay: t0 + 0.9, ease: 'easeOut' }
                    }
                  >
                    <rect x="372" y="122" width="56" height="18" rx="2" fill="#0B1210" />
                    <text
                      x="424"
                      y="134"
                      textAnchor="end"
                      fill="#FDA29B"
                      fontSize="10"
                      fontFamily="var(--font-noto-sans)"
                    >
                      诱发危象
                    </text>
                  </motion.g>

                  {/* 2. 节点层 */}
                  {/* 输入节点 A */}
                  <g>
                    <rect
                      x="10"
                      y="24"
                      width="144"
                      height="56"
                      rx="4"
                      fill="#101C18"
                      stroke="rgba(246,245,240,0.28)"
                      strokeWidth="1.2"
                    />
                    <rect x="10" y="24" width="3" height="56" rx="1" fill="#10B981" />
                    <text
                      x="22"
                      y="46"
                      fill="#F6F5F0"
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.sourceALabel}
                    </text>
                    <text
                      x="22"
                      y="66"
                      fill="#FDA29B"
                      fontSize="9.8"
                      fontFamily="var(--font-jetbrains-mono)"
                    >
                      {scene.diagram.sourceADose}
                    </text>
                  </g>

                  {/* 输入节点 B */}
                  <g>
                    <rect
                      x="10"
                      y="188"
                      width="144"
                      height="56"
                      rx="4"
                      fill="#101C18"
                      stroke="rgba(246,245,240,0.28)"
                      strokeWidth="1.2"
                    />
                    <rect x="10" y="188" width="3" height="56" rx="1" fill="#C27803" />
                    <text
                      x="22"
                      y="210"
                      fill="#F6F5F0"
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.sourceBLabel}
                    </text>
                    <text
                      x="22"
                      y="230"
                      fill="#FDA29B"
                      fontSize="9.8"
                      fontFamily="var(--font-jetbrains-mono)"
                    >
                      {scene.diagram.sourceBDose}
                    </text>
                  </g>

                  {/* 焦点节点 1：成分汇流触发点（扩宽至 168px，预留充足右内边距防止中英混排溢出） */}
                  <motion.g
                    initial={prefersReducedMotion ? false : { opacity: 0.36 }}
                    animate={{ opacity: traceActive ? 1 : 0.36 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.22, delay: t0 + 0.4, ease: 'easeOut' }
                    }
                  >
                    <rect
                      x="166"
                      y="104"
                      width="168"
                      height="60"
                      rx="4"
                      fill="#1A0D0E"
                      stroke="#D92D20"
                      strokeWidth="1.5"
                    />
                    <text
                      x="178"
                      y="128"
                      fill="#FEECEB"
                      fontSize="11"
                      fontWeight="700"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.convergenceTitle}
                    </text>
                    <text
                      x="178"
                      y="148"
                      fill="rgba(254,236,235,0.82)"
                      fontSize="9"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.convergenceSub}
                    </text>
                  </motion.g>

                  {/* 右上：生理代谢机制节点 */}
                  <motion.g
                    initial={prefersReducedMotion ? false : { opacity: 0.4 }}
                    animate={{ opacity: traceActive ? 1 : 0.4 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.22, delay: t0 + 0.76, ease: 'easeOut' }
                    }
                  >
                    <rect
                      x="366"
                      y="24"
                      width="144"
                      height="56"
                      rx="4"
                      fill="#101C18"
                      stroke="rgba(246,245,240,0.28)"
                      strokeWidth="1.2"
                    />
                    <text
                      x="378"
                      y="46"
                      fill="#F6F5F0"
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.mechanismTitle}
                    </text>
                    <text
                      x="378"
                      y="66"
                      fill="rgba(246,245,240,0.75)"
                      fontSize="9.2"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.mechanismSub}
                    </text>
                  </motion.g>

                  {/* 右下焦点节点 2：高危结局与硬锁截断 */}
                  <motion.g
                    initial={prefersReducedMotion ? false : { opacity: 0.3 }}
                    animate={{ opacity: traceActive ? 1 : 0.3 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { duration: 0.24, delay: t0 + 1.0, ease: 'easeOut' }
                    }
                  >
                    {!prefersReducedMotion && (
                      <motion.rect
                        x="363"
                        y="181"
                        width="150"
                        height="66"
                        rx="6"
                        fill="none"
                        stroke="#FDA29B"
                        strokeWidth="1.25"
                        initial={{ opacity: 0 }}
                        animate={traceActive ? { opacity: [0, 0.72, 0] } : { opacity: 0 }}
                        transition={{ duration: 0.48, delay: t0 + 1.02, ease: 'easeOut' }}
                      />
                    )}
                    <rect
                      x="366"
                      y="184"
                      width="144"
                      height="60"
                      rx="4"
                      fill="#B42318"
                      stroke="#D92D20"
                      strokeWidth="1.2"
                    />
                    <text
                      x="378"
                      y="208"
                      fill="#FFFFFF"
                      fontSize="11.5"
                      fontWeight="700"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.outcomeTitle}
                    </text>
                    <text
                      x="378"
                      y="228"
                      fill="#FFFFFF"
                      fontSize="9.8"
                      fontFamily="var(--font-noto-sans)"
                    >
                      {scene.diagram.outcomeSub}
                    </text>
                  </motion.g>
                </g>

                {/* 底部水平图例栏 */}
                <line
                  x1="10"
                  y1="272"
                  x2="510"
                  y2="272"
                  stroke="rgba(246,245,240,0.14)"
                  strokeWidth="1"
                />
                <rect x="10" y="286" width="10" height="3" fill="#10B981" />
                <text
                  x="26"
                  y="291"
                  fill="rgba(246,245,240,0.74)"
                  fontSize="10"
                  fontFamily="var(--font-noto-sans)"
                >
                  待检药品
                </text>
                <rect x="92" y="286" width="10" height="3" fill="#C27803" />
                <text
                  x="108"
                  y="291"
                  fill="rgba(246,245,240,0.74)"
                  fontSize="10"
                  fontFamily="var(--font-noto-sans)"
                >
                  在服药箱
                </text>
                <rect x="174" y="286" width="10" height="3" fill="#D92D20" />
                <text
                  x="190"
                  y="291"
                  fill="rgba(246,245,240,0.74)"
                  fontSize="10"
                  fontFamily="var(--font-noto-sans)"
                >
                  高危冲突与红灯硬锁链路
                </text>
              </svg>
            </div>

            <p className="text-[12px] text-[rgba(246,245,240,0.68)] leading-[1.5]">
              MCP 确定性工具在药理冲突命中 FATAL / HIGH 级别时自动锁定红灯裁决，大模型解读层无法弱化覆盖。
            </p>
          </div>

          {/* 右 3 栏：PMDA 风格临床截断裁决栏 */}
          <div
            ref={verdictRef}
            className="lg:col-span-3 flex flex-col justify-between bg-[#0B1210] min-w-0"
          >
            <div>
              {/* 顶部 3px 红灯警告横条（与药理图硬锁节点落锁时刻同步展开） */}
              <motion.div
                key={`verdict-bar-${scene.id}`}
                initial={prefersReducedMotion ? false : { scaleX: 0 }}
                animate={{ scaleX: verdictBarActive ? 1 : 0 }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : {
                        duration: 0.34,
                        delay: diagramInView ? t0 + 1.02 : 0.08,
                        ease: easeOutCurve,
                      }
                }
                className="h-[3px] w-full bg-[#D92D20] origin-left"
              />

              <div className="p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-[3px] border border-[#D92D20] bg-[#D92D20]/20 text-[12px] font-bold text-[#FEECEB]">
                    高危用药冲突
                  </span>
                  <span className="font-mono text-[11px] text-[#FDA29B]">
                    FATAL / LOCK
                  </span>
                </div>

                <div className="space-y-2">
                  <h3 className="font-serif text-[20px] font-bold text-[#F6F5F0] leading-[1.3]">
                    {scene.verdictTitle}
                  </h3>
                  <p className="text-[13px] font-medium text-[#FCD34D] border-l-2 border-[#C27803] pl-3 py-0.5">
                    {scene.dangerMetric}
                  </p>
                </div>

                <p className="text-[14px] leading-[1.65] text-[rgba(246,245,240,0.85)] prose-pretty">
                  {scene.advice}
                </p>

                <p className="pt-3 border-t border-[rgba(246,245,240,0.14)] text-[12px] text-[rgba(246,245,240,0.72)]">
                  {scene.refLabel}
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 border-t border-[rgba(246,245,240,0.14)]">
              <Link
                href={`/workbench?sample=${scene.sampleId}`}
                className="w-full inline-flex items-center justify-center gap-2 h-11 px-4 rounded-[4px] bg-[#F6F5F0] text-[#0B1210] text-[14px] font-semibold hover:bg-emeraldLab-100 transition-[background-color,transform] duration-150 active:scale-[0.96]"
              >
                <span>在工作台核验药箱</span>
                <ArrowUpRight className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              </Link>
            </div>
          </div>
        </motion.div>
    </ScrollDepthSection>
  );
}
