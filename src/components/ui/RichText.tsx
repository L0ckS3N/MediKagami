'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface RichTextProps {
  text: string;
  className?: string;
}

/**
 * 轻量零依赖 Markdown 富文本渲染器（支持加粗、行内代码、国标角标、标题行与项目符号列表）
 * 专为流式 AI 解读与追问回复设计，彻底消除裸露 ** / ### 符号。
 */
function renderInlineNodes(line: string, keyPrefix: string): React.ReactNode[] {
  // 匹配 **加粗**、`代码`、[GB 2760-2024 / 药典角标]
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[(?:GB|中国药典|药典|食药)[^\]]+\])/g;
  const parts = line.split(tokenRegex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-bold text-[#0F1916]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded bg-black/[0.06] px-1 py-0.5 font-mono text-[11px] text-[#0F1916]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('[') && part.endsWith(']')) {
      return (
        <span
          key={key}
          className="inline-block rounded-md bg-emeraldLab-50 border border-emeraldLab-500/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emeraldLab-800 mx-0.5 align-baseline"
        >
          {part}
        </span>
      );
    }
    // 流式输出中间态：若尾部出现尚未闭合的孤立 **，临时隐藏避免闪烁
    return part.replace(/\*\*$/g, '');
  });
}

export function RichText({ text, className }: RichTextProps) {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return null;

  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; marker: string; content: string }> = [];

  const flushList = (keySeed: number) => {
    if (listItems.length === 0) return;
    const current = listItems;
    listItems = [];
    blocks.push(
      <ul key={`list-${keySeed}`} className="space-y-1.5 pl-0.5">
        {current.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2">
            <span className="shrink-0 font-bold text-emeraldLab-700 mt-[1px]">
              {item.ordered ? item.marker : '•'}
            </span>
            <span className="flex-1 min-w-0">
              {renderInlineNodes(item.content, `li-${keySeed}-${idx}`)}
            </span>
          </li>
        ))}
      </ul>
    );
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }

    // 1. Markdown 标题行（### 标题）或 整行纯加粗小标题（**核心提醒** / **给该成员的实操建议**：）
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    const boldTitleMatch = line.match(/^\*\*([^*]{2,24})\*\*[：:]?$/);
    if (headingMatch || boldTitleMatch) {
      flushList(idx);
      const titleText = (headingMatch ? headingMatch[1] : boldTitleMatch![1]).replace(
        /\*\*/g,
        ''
      );
      blocks.push(
        <p
          key={`h-${idx}`}
          className={cn(
            'text-xs sm:text-[13px] font-bold text-[#0F1916] flex items-center gap-1.5',
            blocks.length > 0 && 'pt-1.5'
          )}
        >
          <span className="h-3 w-1 rounded-full bg-emeraldLab-600 shrink-0" />
          <span>{titleText}</span>
        </p>
      );
      return;
    }

    // 2. 无序列表行（- / * / •）
    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      listItems.push({ ordered: false, marker: '•', content: ulMatch[1] });
      return;
    }

    // 3. 有序列表行（1. / 2、）
    const olMatch = line.match(/^(\d+[.、])\s*(.+)$/);
    if (olMatch) {
      listItems.push({ ordered: true, marker: olMatch[1], content: olMatch[2] });
      return;
    }

    // 4. 普通段落
    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInlineNodes(line, `p-${idx}`)}
      </p>
    );
  });

  flushList(lines.length);

  return (
    <div className={cn('space-y-1.5 text-xs sm:text-[13px] text-[#22322D]', className)}>
      {blocks}
    </div>
  );
}
