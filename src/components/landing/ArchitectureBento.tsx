'use client';

import React from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Cpu,
  Database,
  Globe,
  HardDrive,
  Layers,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { MediKagamiMark } from '@/components/brand/MediKagamiMark';

const ABLATION_DATA = [
  {
    label: '高危药物/食药冲突召回率',
    baseline: 71,
    medilens: 100,
    unit: '%',
    note: '确定性 MCP 碰撞零漏报',
  },
  {
    label: '国标/药典引用核验准确率',
    baseline: 63,
    medilens: 98.5,
    unit: '%',
    note: '别名归一化 + RRF 阈值拒引',
  },
  {
    label: '高危场景幻觉误放行率（越低越好）',
    baseline: 24,
    medilens: 0,
    unit: '%',
    note: 'FATAL/HIGH 红灯硬锁定覆盖',
    invert: true,
  },
];

const MCP_TOOLS = [
  {
    name: 'check_drug_interaction',
    desc: '多药活性成分拆解、重复叠加与配伍禁忌碰撞',
  },
  {
    name: 'check_food_drug_interaction',
    desc: '食品成分 × 家庭小药箱在服药物跨界预警',
  },
  {
    name: 'calc_nutrition_nrv',
    desc: '按慢病/减脂/儿童画像毫秒级核算糖钠脂占比',
  },
  {
    name: 'query_gb2760_additive',
    desc: 'GB 2760-2024 新国标添加剂红黄绿分级溯源',
  },
  {
    name: 'export_med_schedule_ics',
    desc: '一键生成 RFC 5545 标准手机服药提醒日历',
  },
];

export function ArchitectureBento() {
  return (
    <section
      id="architecture"
      className="relative py-24 sm:py-28 bg-alabaster overflow-hidden"
    >
      <div className="pointer-events-none absolute inset-0 bg-lab-grid opacity-55" />

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <div className="max-w-2xl mb-12">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-emeraldLab-700 font-semibold">
            CHAPTER 03 · ENGINEERING &amp; VERIFIABLE AI
          </p>
          <h2 className="mt-3 text-3xl sm:text-4xl font-bold tracking-tight text-[#0F1916]">
            为什么医疗健康 AI 绝不能只靠“裸调大模型”？
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#4D5D57] leading-relaxed">
            食药明鉴将大模型擅长的「非结构化视觉理解」与工程擅长的「确定性计算、标准 MCP 协议、混合 RAG 与本地隐私隔离」解耦协同，打造评审可核验的硬核架构。
          </p>
        </div>

        {/* Bento Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Card 1: Animated System Flow (7 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55 }}
            className="lg:col-span-7 rounded-[28px] bg-ivory border border-black/10 p-6 sm:p-7 shadow-specimen flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emeraldLab-50 px-3 py-1 text-xs font-semibold text-emeraldLab-700 border border-emeraldLab-500/20">
                  <Layers className="h-3.5 w-3.5" />
                  端侧隐私计算 × 确定性引擎 × 云端多模态
                </span>
                <span className="font-mono text-[11px] text-[#667771]">
                  Provider-Agnostic
                </span>
              </div>
              <h3 className="mt-4 text-xl font-bold text-[#0F1916]">
                全链路可追溯数据流 · 每一步都清晰可见
              </h3>
            </div>

            {/* 4-Node Animated Pipeline */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-4 gap-3 relative">
              {[
                {
                  icon: HardDrive,
                  step: '01 端侧网关',
                  title: 'Canvas 压缩打码',
                  sub: '图片仅存 IndexedDB',
                  accent: 'text-emeraldLab-700 bg-emeraldLab-50',
                },
                {
                  icon: ShieldCheck,
                  step: '02 安全门控',
                  title: '防刷 + 120 急症拦截',
                  sub: '模糊/非食药图拒答',
                  accent: 'text-amber-700 bg-amber-50',
                },
                {
                  icon: Cpu,
                  step: '03 MCP + RAG',
                  title: '5 工具 + RRF 检索',
                  sub: 'InMemory & /api/mcp',
                  accent: 'text-indigo-700 bg-indigo-50',
                },
                {
                  icon: CheckCircle2,
                  step: '04 规则终审',
                  title: 'Generative UI',
                  sub: '高危红灯硬锁定覆盖',
                  accent: 'text-rose-700 bg-rose-50',
                },
              ].map((node) => {
                const Icon = node.icon;
                return (
                  <div
                    key={node.step}
                    className="rounded-2xl bg-alabaster/90 border border-black/[0.07] p-3.5 flex flex-col justify-between"
                  >
                    <div
                      className={`h-9 w-9 rounded-xl flex items-center justify-center ${node.accent}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="mt-3">
                      <p className="font-mono text-[10px] text-[#667771]">
                        {node.step}
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-[#0F1916]">
                        {node.title}
                      </p>
                      <p className="mt-1 text-[11px] text-[#5B6B65]">{node.sub}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 rounded-2xl bg-[#0F1916] text-white/90 px-4 py-3 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                MCP Streamable HTTP Endpoint: <strong className="text-emerald-300">/api/mcp</strong>
              </span>
              <span className="text-white/55">支持 MCP Inspector / Cursor 标准直连核验</span>
            </div>
          </motion.div>

          {/* Card 2: Ablation Benchmark Chart (5 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="lg:col-span-5 rounded-[28px] bg-[#0F1916] text-white border border-white/10 p-6 sm:p-7 shadow-specimen-dark"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-emerald-300 font-semibold">
                ABLATION BENCHMARK · 消融评测目标
              </span>
              <Database className="h-4 w-4 text-emerald-400" />
            </div>
            <h3 className="mt-2 text-xl font-bold">
              纯大模型 vs. 食药明鉴确定性增强
            </h3>

            <div className="mt-6 space-y-5">
              {ABLATION_DATA.map((row) => (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/85 font-medium">{row.label}</span>
                    <span className="font-mono text-[11px] text-white/50">
                      {row.note}
                    </span>
                  </div>

                  {/* Baseline */}
                  <div className="flex items-center gap-2.5 text-[11px] font-mono">
                    <span className="w-24 text-white/50 shrink-0">纯 LLM</span>
                    <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        whileInView={{ width: `${row.baseline}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.7 }}
                        className="h-full rounded-full bg-white/35"
                      />
                    </div>
                    <span className="w-11 text-right text-white/60">
                      {row.baseline}
                      {row.unit}
                    </span>
                  </div>

                  {/* MediKagami */}
                  <div className="flex items-center gap-2.5 text-[11px] font-mono">
                    <span className="w-24 shrink-0">
                      <MediKagamiMark size="sm" tone="dark" />
                    </span>
                    <div className="flex-1 h-2.5 rounded-full bg-white/10 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        whileInView={{
                          width: `${row.invert ? Math.max(4, row.medilens) : row.medilens}%`,
                        }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.85, delay: 0.12 }}
                        className={
                          row.invert
                            ? 'h-full rounded-full bg-emerald-400'
                            : 'h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300'
                        }
                      />
                    </div>
                    <span className="w-11 text-right text-emerald-300 font-bold">
                      {row.medilens}
                      {row.unit}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Card 3: 5 MCP Tools (7 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: 0.1 }}
            className="lg:col-span-7 rounded-[28px] bg-ivory border border-black/10 p-6 sm:p-7 shadow-sm"
          >
            <div className="flex items-center gap-2 text-xs font-mono text-emeraldLab-700 font-semibold">
              <Terminal className="h-4 w-4" />
              <span>@modelcontextprotocol/sdk · 5 大标准确定性工具</span>
            </div>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MCP_TOOLS.map((tool, i) => (
                <div
                  key={tool.name}
                  className={`rounded-2xl bg-alabaster border border-black/[0.06] p-3.5 ${
                    i === 4 ? 'sm:col-span-2' : ''
                  }`}
                >
                  <p className="font-mono text-xs font-semibold text-emeraldLab-700">
                    {tool.name}()
                  </p>
                  <p className="mt-1 text-xs text-[#52625C] leading-relaxed">
                    {tool.desc}
                  </p>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Card 4: EdgeOne Makers & Security Hardening (5 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: 0.14 }}
            className="lg:col-span-5 rounded-[28px] bg-gradient-to-br from-emeraldLab-50/90 via-ivory to-amber-50/50 border border-emeraldLab-600/15 p-6 sm:p-7 shadow-sm flex flex-col justify-between"
          >
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-emeraldLab-700 border border-emeraldLab-500/20">
                <Globe className="h-3.5 w-3.5" />
                EdgeOne Makers · 防刷保活架构
              </div>
              <h3 className="mt-3 text-xl font-bold text-[#0F1916]">
                公开展示图边缘秒开，用户图零云端留存
              </h3>
              <ul className="mt-4 space-y-2.5 text-xs sm:text-sm text-[#3E4F49]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emeraldLab-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>EdgeOne Makers 托管公开展示图</strong>，杜绝按量对象存储被恶意刷流量扣费。
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emeraldLab-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>个人实拍图仅留本地 IndexedDB</strong>，支持画笔涂抹遮蔽药盒姓名隐私。
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emeraldLab-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>四层 AI 接口护城河</strong>：IP 限流 + 日额度硬熔断 + 6 组样本兜底 + BYOK 应急。
                  </span>
                </li>
              </ul>
            </div>
            <p className="mt-5 font-mono text-[11px] text-emeraldLab-900/70">
              COMPLIANCE · 非执业医师诊断，所有结果附国标/药典可追溯编号
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
