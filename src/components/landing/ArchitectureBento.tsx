'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { KNOWLEDGE_BASE_STATS } from '@/data/knowledge-base';
import { PRESET_SAMPLES } from '@/data/preset-samples';

const DISPATCH_SPECIMENS = [
  {
    code: '01',
    sampleId: 'sample-grapefruit-soda',
    title: '鲜榨红西柚气泡饮',
    note: '食药跨界冲突与日糖红线',
  },
  {
    code: '02',
    sampleId: 'sample-cold-meds',
    title: '999 感冒灵 × 泰诺',
    note: '复方解热成分叠加核验',
  },
  {
    code: '03',
    sampleId: 'sample-meal-braised-pork',
    title: '红烧肉盖饭配例汤',
    note: '4 道菜品热量与控钠拆解',
  },
];

export function ArchitectureBento() {
  const verifiedMetrics = [
    {
      label: '结构化国标与药典规则库',
      detail: 'GB 2760-2024 添加剂、OTC 药库与食药交互规则',
      value: `${KNOWLEDGE_BASE_STATS.totalStructuredEntries}`,
      unit: '条',
    },
    {
      label: '内置标准 MCP 确定性核验工具',
      detail: 'JSON-RPC 进程内直连，高危红灯不可由模型改写',
      value: '5',
      unit: '项',
    },
    {
      label: '人群视角切换重算耗时',
      detail: '本地确定性引擎瞬时刷新红绿灯与 NRV 阈值',
      value: '< 50',
      unit: 'ms',
    },
    {
      label: '实拍原图落盘云端服务器字节',
      detail: '浏览器 Canvas 压缩与涂抹脱敏，原图仅存本机',
      value: '0',
      unit: 'B',
    },
  ];

  return (
    <section
      id="trust"
      className="bg-[var(--bg-canvas)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-14">
        {/* 12 栏非对称架构核验台账 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* 左 5 栏：可审计的实时规则体量台账 */}
          <div className="lg:col-span-5 space-y-8 min-w-0">
            <div className="space-y-3">
              <h2 className="display-head font-serif font-bold text-[28px] sm:text-[38px] leading-[1.18] tracking-[-0.02em] text-[var(--ink-primary)]">
                每一条安全裁决，皆有原文依据与隐私边界。
              </h2>
              <p className="prose-pretty text-[15px] sm:text-[16px] leading-[1.6] text-[var(--ink-secondary)]">
                拒绝黑盒猜测。全部高危提示均锚定现行国标条款与公开说明书，同时将用户实拍原图严格留在浏览器端侧。
              </p>
            </div>

            <dl className="border-t border-[var(--border-strong)] divide-y divide-[var(--border-hairline)]">
              {verifiedMetrics.map((row) => (
                <div
                  key={row.label}
                  className="py-4 flex items-baseline justify-between gap-4"
                >
                  <div className="min-w-0 space-y-0.5">
                    <dt className="text-[14px] font-semibold text-[var(--ink-primary)]">
                      {row.label}
                    </dt>
                    <dd className="text-[12px] text-[var(--ink-secondary)] leading-[1.5]">
                      {row.detail}
                    </dd>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-num">
                    <span className="text-[26px] sm:text-[30px] font-semibold text-[var(--ink-primary)] tracking-[-0.02em]">
                      {row.value}
                    </span>
                    <span className="ml-1 text-[12px] text-emeraldLab-700 font-medium">
                      {row.unit}
                    </span>
                  </div>
                </div>
              ))}
            </dl>
          </div>

          {/* 右 7 栏：端云分层隐私边界正交图 + 非等宽三项说明 */}
          <div className="lg:col-span-7 space-y-6 min-w-0">
            <div className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--border-hairline)] text-[13px]">
                <span className="font-semibold text-[var(--ink-primary)]">
                  端云分层隐私边界与核验流向
                </span>
                <span className="font-mono text-[11px] tabular-num text-emeraldLab-700">
                  内置 {PRESET_SAMPLES.length} 组零门槛样本
                </span>
              </div>

              <div className="mt-4">
                {/* 桌面端水平正交边界图（sm+ 100% 完整自适应） */}
                <svg
                  viewBox="0 0 600 236"
                  role="img"
                  aria-labelledby="privacy-svg-title privacy-svg-desc"
                  className="hidden sm:block w-full h-auto"
                >
                  <title id="privacy-svg-title">
                    食药明鉴端云分层隐私与确定性核验架构图
                  </title>
                  <desc id="privacy-svg-desc">
                    左侧展示浏览器本地 Canvas 涂抹脱敏与 IndexedDB 原图留存，中央以隐私隔离线分隔，右侧展示标准 MCP 规则校验与云端结构化档案同步。
                  </desc>

                  <defs>
                    <marker
                      id="privacy-arrow"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#4A5954" />
                    </marker>
                    <marker
                      id="privacy-arrow-accent"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#EA6A12" />
                    </marker>
                    <linearGradient
                      id="privacy-prism-v"
                      x1="300"
                      y1="10"
                      x2="300"
                      y2="196"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" stopColor="#0A5E45" />
                      <stop offset="42%" stopColor="#10B981" />
                      <stop offset="78%" stopColor="#F59E0B" />
                      <stop offset="100%" stopColor="#EA6A12" />
                    </linearGradient>
                    <linearGradient
                      id="privacy-prism-h"
                      x1="264"
                      y1="72"
                      x2="334"
                      y2="72"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" stopColor="#0D7A5A" />
                      <stop offset="50%" stopColor="#F59E0B" />
                      <stop offset="100%" stopColor="#EA6A12" />
                    </linearGradient>
                  </defs>

                  {/* 域底框（浅色建筑线框） */}
                  <rect
                    x="8"
                    y="12"
                    width="274"
                    height="182"
                    rx="4"
                    fill="#F6F5F0"
                    stroke="rgba(15,25,22,0.14)"
                    strokeWidth="1"
                  />
                  <text
                    x="20"
                    y="32"
                    fill="#0F1916"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="var(--font-noto-sans)"
                  >
                    本机浏览器端侧安全域（原图不出端）
                  </text>

                  <rect
                    x="318"
                    y="12"
                    width="274"
                    height="182"
                    rx="4"
                    fill="#FCFBF8"
                    stroke="rgba(15,25,22,0.14)"
                    strokeWidth="1"
                  />
                  <text
                    x="330"
                    y="32"
                    fill="#0F1916"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="var(--font-noto-sans)"
                  >
                    确定性核验与云端同步域（仅结构化摘要）
                  </text>

                  {/* 中央垂直隐私边界隔离线 */}
                  <line
                    x1="300"
                    y1="10"
                    x2="300"
                    y2="196"
                    stroke="url(#privacy-prism-v)"
                    strokeWidth="1.75"
                    strokeDasharray="5 4"
                  />

                  {/* 正交连线（绘制于节点下方） */}
                  <line
                    x1="145"
                    y1="96"
                    x2="145"
                    y2="124"
                    stroke="#4A5954"
                    strokeWidth="1.3"
                    markerEnd="url(#privacy-arrow)"
                  />
                  {/* 跨边界：脱敏文本 / 压缩帧 -> MCP 确定性核验 */}
                  <line
                    x1="264"
                    y1="72"
                    x2="334"
                    y2="72"
                    stroke="url(#privacy-prism-h)"
                    strokeWidth="1.8"
                    markerEnd="url(#privacy-arrow-accent)"
                  />
                  <line
                    x1="455"
                    y1="96"
                    x2="455"
                    y2="124"
                    stroke="#4A5954"
                    strokeWidth="1.3"
                    markerEnd="url(#privacy-arrow)"
                  />

                  {/* 跨线遮罩标签 */}
                  <rect x="272" y="48" width="56" height="16" rx="2" fill="#FCFBF8" />
                  <text
                    x="300"
                    y="59"
                    textAnchor="middle"
                    fill="#0A5E45"
                    fontSize="9.5"
                    fontWeight="600"
                    fontFamily="var(--font-noto-sans)"
                  >
                    脱敏流转
                  </text>

                  {/* 左侧节点 1 */}
                  <g>
                    <rect
                      x="24"
                      y="48"
                      width="240"
                      height="48"
                      rx="4"
                      fill="#FCFBF8"
                      stroke="rgba(15,25,22,0.22)"
                      strokeWidth="1.2"
                    />
                    <text
                      x="36"
                      y="69"
                      fill="#0F1916"
                      fontSize="12"
                      fontWeight="600"
                      fontFamily="var(--font-noto-sans)"
                    >
                      实拍包装 / 药盒 / 餐盘
                    </text>
                    <text
                      x="36"
                      y="86"
                      fill="#4A5954"
                      fontSize="10"
                      fontFamily="var(--font-noto-sans)"
                    >
                      Canvas 压缩并支持手动涂抹姓名与病历号
                    </text>
                  </g>

                  {/* 左侧节点 2 */}
                  <g>
                    <rect
                      x="24"
                      y="126"
                      width="240"
                      height="52"
                      rx="4"
                      fill="#FCFBF8"
                      stroke="#0D7A5A"
                      strokeWidth="1.4"
                    />
                    <text
                      x="36"
                      y="148"
                      fill="#063B2C"
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="var(--font-noto-sans)"
                    >
                      IndexedDB 本机留存原图缩略图
                    </text>
                    <text
                      x="36"
                      y="166"
                      fill="#4A5954"
                      fontSize="10"
                      fontFamily="var(--font-jetbrains-mono)"
                    >
                      0 B raw image stored on server
                    </text>
                  </g>

                  {/* 右侧节点 1（核心核验焦点节点） */}
                  <g>
                    <rect
                      x="336"
                      y="48"
                      width="240"
                      height="48"
                      rx="4"
                      fill="#0B1210"
                      stroke="#0B1210"
                      strokeWidth="1.2"
                    />
                    <text
                      x="348"
                      y="69"
                      fill="#F6F5F0"
                      fontSize="12"
                      fontWeight="600"
                      fontFamily="var(--font-noto-sans)"
                    >
                      标准 MCP 工具 + 混合 RAG 裁决
                    </text>
                    <text
                      x="348"
                      y="86"
                      fill="#10B981"
                      fontSize="10"
                      fontFamily="var(--font-jetbrains-mono)"
                    >
                      GB 2760 / 药典规则硬锁防幻觉
                    </text>
                  </g>

                  {/* 右侧节点 2 */}
                  <g>
                    <rect
                      x="336"
                      y="126"
                      width="240"
                      height="52"
                      rx="4"
                      fill="#F6F5F0"
                      stroke="rgba(15,25,22,0.22)"
                      strokeWidth="1.2"
                    />
                    <text
                      x="348"
                      y="148"
                      fill="#0F1916"
                      fontSize="12"
                      fontWeight="600"
                      fontFamily="var(--font-noto-sans)"
                    >
                      SQLite 同步人群档案与常备药箱
                    </text>
                    <text
                      x="348"
                      y="166"
                      fill="#4A5954"
                      fontSize="10"
                      fontFamily="var(--font-noto-sans)"
                    >
                      scrypt 加盐凭证 + HttpOnly 会话隔离
                    </text>
                  </g>

                  {/* 底部水平图例栏 */}
                  <line
                    x1="8"
                    y1="208"
                    x2="592"
                    y2="208"
                    stroke="rgba(15,25,22,0.1)"
                    strokeWidth="1"
                  />
                  <line
                    x1="12"
                    y1="223"
                    x2="28"
                    y2="223"
                    stroke="#0D7A5A"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                  />
                  <text
                    x="34"
                    y="227"
                    fill="#4A5954"
                    fontSize="10"
                    fontFamily="var(--font-noto-sans)"
                  >
                    端云隐私隔离边界
                  </text>
                  <rect x="148" y="219" width="10" height="8" rx="1.5" fill="#0B1210" />
                  <text
                    x="164"
                    y="227"
                    fill="#4A5954"
                    fontSize="10"
                    fontFamily="var(--font-noto-sans)"
                  >
                    确定性安全硬锁引擎
                  </text>
                </svg>

                {/* 移动端 (<sm) 垂直堆叠正交边界图（375px 零裁剪、完整呈现左右双域） */}
                <svg
                  viewBox="0 0 320 356"
                  role="img"
                  aria-labelledby="privacy-svg-m-title privacy-svg-m-desc"
                  className="block sm:hidden w-full h-auto"
                >
                  <title id="privacy-svg-m-title">
                    食药明鉴端云分层隐私边界架构图（移动端）
                  </title>
                  <desc id="privacy-svg-m-desc">
                    上半区为浏览器本机端侧安全域（原图不出端），以水平隐私虚线分隔，下半区为确定性核验与云端同步域。
                  </desc>
                  <defs>
                    <marker
                      id="privacy-arrow-m"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#4A5954" />
                    </marker>
                    <marker
                      id="privacy-arrow-m-accent"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#EA6A12" />
                    </marker>
                    <linearGradient
                      id="privacy-prism-mh"
                      x1="4"
                      y1="176"
                      x2="316"
                      y2="176"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" stopColor="#0A5E45" />
                      <stop offset="42%" stopColor="#10B981" />
                      <stop offset="78%" stopColor="#F59E0B" />
                      <stop offset="100%" stopColor="#EA6A12" />
                    </linearGradient>
                    <linearGradient
                      id="privacy-prism-mv"
                      x1="160"
                      y1="146"
                      x2="160"
                      y2="224"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop offset="0%" stopColor="#0D7A5A" />
                      <stop offset="52%" stopColor="#F59E0B" />
                      <stop offset="100%" stopColor="#EA6A12" />
                    </linearGradient>
                  </defs>

                  {/* 上域：本机浏览器端侧安全域 */}
                  <rect
                    x="4"
                    y="4"
                    width="312"
                    height="152"
                    rx="4"
                    fill="#F6F5F0"
                    stroke="rgba(15,25,22,0.14)"
                  />
                  <text x="16" y="24" fill="#0F1916" fontSize="11" fontWeight="700">
                    本机浏览器端侧安全域（原图不出端）
                  </text>

                  {/* 下域：云端确定性协同域 */}
                  <rect
                    x="4"
                    y="196"
                    width="312"
                    height="154"
                    rx="4"
                    fill="#FCFBF8"
                    stroke="rgba(15,25,22,0.14)"
                  />
                  <text x="16" y="216" fill="#0F1916" fontSize="11" fontWeight="700">
                    确定性核验与云端同步域（仅摘要）
                  </text>

                  {/* 水平隐私隔离边界线 */}
                  <line
                    x1="4"
                    y1="176"
                    x2="316"
                    y2="176"
                    stroke="url(#privacy-prism-mh)"
                    strokeWidth="1.75"
                    strokeDasharray="5 4"
                  />

                  {/* 正交竖连线 */}
                  <line x1="160" y1="80" x2="160" y2="94" stroke="#4A5954" strokeWidth="1.3" markerEnd="url(#privacy-arrow-m)" />
                  <line x1="160" y1="146" x2="160" y2="224" stroke="url(#privacy-prism-mv)" strokeWidth="1.8" markerEnd="url(#privacy-arrow-m-accent)" />
                  <line x1="160" y1="276" x2="160" y2="290" stroke="#4A5954" strokeWidth="1.3" markerEnd="url(#privacy-arrow-m)" />

                  {/* 跨边界标注（置于不透明白底之上） */}
                  <rect x="170" y="167" width="84" height="18" rx="2" fill="#FCFBF8" />
                  <text x="212" y="179" textAnchor="middle" fill="#0A5E45" fontSize="10" fontWeight="600">
                    脱敏文本流转
                  </text>

                  {/* 节点 1 */}
                  <rect x="16" y="34" width="288" height="46" rx="4" fill="#FCFBF8" stroke="rgba(15,25,22,0.22)" />
                  <text x="28" y="54" fill="#0F1916" fontSize="12" fontWeight="600">实拍包装 / 药盒 / 餐盘</text>
                  <text x="28" y="70" fill="#4A5954" fontSize="10">Canvas 压缩并支持手动涂抹隐私</text>

                  {/* 节点 2 */}
                  <rect x="16" y="96" width="288" height="48" rx="4" fill="#FCFBF8" stroke="#0D7A5A" strokeWidth="1.4" />
                  <text x="28" y="116" fill="#063B2C" fontSize="12" fontWeight="700">IndexedDB 本机留存原图缩略图</text>
                  <text x="28" y="133" fill="#4A5954" fontSize="10" fontFamily="var(--font-jetbrains-mono)">0 B raw image on server</text>

                  {/* 节点 3 */}
                  <rect x="16" y="226" width="288" height="48" rx="4" fill="#0B1210" stroke="#0B1210" />
                  <text x="28" y="246" fill="#F6F5F0" fontSize="12" fontWeight="600">标准 MCP 工具 + 混合 RAG 裁决</text>
                  <text x="28" y="263" fill="#10B981" fontSize="10" fontFamily="var(--font-jetbrains-mono)">GB 2760 / 药典红灯硬锁</text>

                  {/* 节点 4 */}
                  <rect x="16" y="292" width="288" height="46" rx="4" fill="#F6F5F0" stroke="rgba(15,25,22,0.22)" />
                  <text x="28" y="312" fill="#0F1916" fontSize="12" fontWeight="600">SQLite 同步人群档案与常备药箱</text>
                  <text x="28" y="328" fill="#4A5954" fontSize="10">scrypt 加盐凭证 + HttpOnly 会话隔离</text>
                </svg>
              </div>
            </div>

            {/* 非等宽三项说明条（1.15fr / 1fr / 0.95fr，零阴影，零渐变圆图标） */}
            <div className="grid grid-cols-1 md:grid-cols-[1.15fr_1fr_0.95fr] border border-[var(--border-hairline)] rounded-[4px] bg-[var(--bg-surface)] divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
              <div className="p-5 space-y-1.5 min-w-0">
                <h3 className="text-[15px] font-bold text-[var(--ink-primary)]">
                  国标条款可点查
                </h3>
                <p className="text-[13px] text-[var(--ink-secondary)] leading-[1.6] prose-pretty">
                  每项添加剂与用药禁忌均关联原始条文编号，工作台内点击任意标注即可阅读出处摘录。
                </p>
              </div>

              <div className="p-5 space-y-1.5 min-w-0">
                <h3 className="text-[15px] font-bold text-[var(--ink-primary)]">
                  急症 120 硬拦截
                </h3>
                <p className="text-[13px] text-[var(--ink-secondary)] leading-[1.6] prose-pretty">
                  识别误服过量、喉头水肿或呼吸困难等危急描述时，跳过常规建议直接弹出 120 急救拨号。
                </p>
              </div>

              <div className="p-5 space-y-1.5 min-w-0">
                <h3 className="text-[15px] font-bold text-[var(--ink-primary)]">
                  报告分享与服药提醒
                </h3>
                <p className="text-[13px] text-[var(--ink-secondary)] leading-[1.6] prose-pretty">
                  支持一键生成高清安全提醒长图，以及标准手机服药日历（.ics）导出，便于留存与同步提醒。
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 底部整合样本直达索引带（替代俗套黑底 CTA 卡片） */}
        <div className="pt-8 border-t border-[var(--border-strong)] flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 lg:gap-6 flex-1 min-w-0">
            {DISPATCH_SPECIMENS.map((item) => (
              <Link
                key={item.sampleId}
                href={`/workbench?sample=${item.sampleId}`}
                className="group flex items-start justify-between gap-3 py-2 border-b border-[var(--border-hairline)] hover:border-emeraldLab-600 transition-colors duration-150 min-w-0"
              >
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[11px] tabular-num text-emeraldLab-700 font-semibold">
                      {item.code}
                    </span>
                    <span className="text-[14px] font-semibold text-[var(--ink-primary)] group-hover:text-emeraldLab-700 transition-colors duration-150 truncate">
                      {item.title}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)] truncate">
                    {item.note}
                  </p>
                </div>
                <ArrowUpRight
                  className="h-4 w-4 text-[var(--ink-secondary)] group-hover:text-emeraldLab-700 shrink-0 mt-0.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  strokeWidth={1.75}
                />
              </Link>
            ))}
          </div>

          <Link
            href="/workbench"
            className="relative overflow-hidden shrink-0 inline-flex items-center justify-center gap-2 h-12 px-7 rounded-[4px] bg-[#0B1210] text-[#F6F5F0] text-[15px] font-medium hover:bg-[#101C18] transition-[background-color,transform] duration-150 active:scale-[0.96]"
          >
            <span>进入检测工作台</span>
            <ArrowUpRight className="h-4 w-4 shrink-0 text-[#FB923C]" strokeWidth={1.75} />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-prism-bar-dark"
            />
          </Link>
        </div>
      </div>
    </section>
  );
}
