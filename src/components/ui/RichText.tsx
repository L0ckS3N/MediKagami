'use client';

import React from 'react';
import { parseOrderedListLine } from '@/lib/rich-text-parser';
import { cn } from '@/lib/utils';

interface RichTextProps {
  text: string;
  className?: string;
}

const STANDARD_CODE_BADGE_RE =
  /^\[(?:GB(?:\s*\d+(?:-\d+)?(?:\s*·[^\]\s]{1,24})?)|WS\/T\s*\d+(?:\s*·[^\]\s]{1,24})?|中国药典(?:\s*·[^\]]{1,24})?|临床食药交互(?:\s*·[^\]]{1,24})?|药典[^\]]{0,20}\d[^\]]{0,12}|食药交互[^\]]{0,20})\]$/;

/**
 * 轻量零依赖 Markdown 富文本渲染器（支持加粗、行内代码、国标角标、标题行与项目符号列表）
 * 专为流式 AI 解读与追问回复设计，彻底消除裸露 ** / ### 符号。
 */
function renderInlineNodes(line: string, keyPrefix: string): React.ReactNode[] {
  const tokenRegex =
    /(\*\*[^*]+\*\*|`[^`]+`|\[(?:GB\s*\d+(?:-\d+)?(?:\s*·[^\]\s]{1,24})?|WS\/T\s*\d+(?:\s*·[^\]\s]{1,24})?|中国药典(?:\s*·[^\]]{1,24})?|临床食药交互(?:\s*·[^\]]{1,24})?|药典[^\]]{0,20}\d[^\]]{0,12}|食药交互[^\]]{0,20})\])/g;
  const parts = line.split(tokenRegex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded-[2px] bg-[#0F1916]/[0.07] px-1 py-0.5 font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (STANDARD_CODE_BADGE_RE.test(part)) {
      return (
        <span
          key={key}
          className="inline-block rounded-[2px] bg-emeraldLab-50 border border-emeraldLab-600/25 px-1.5 py-0.5 font-mono text-[11px] font-medium text-emeraldLab-900 mx-0.5 align-baseline"
        >
          {part}
        </span>
      );
    }
    return part.replace(/\*\*$/g, '');
  });
}

export { parseOrderedListLine };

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
    const isOrdered = current[0]?.ordered ?? false;
    const ListTag = isOrdered ? 'ol' : 'ul';
    blocks.push(
      <ListTag key={`list-${keySeed}`} className="space-y-1.5 list-none">
        {current.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2">
            <span className="shrink-0 font-mono text-[12px] font-semibold text-emeraldLab-700 mt-[1px]">
              {item.ordered ? item.marker : '—'}
            </span>
            <span className="flex-1 min-w-0">
              {renderInlineNodes(item.content, `li-${keySeed}-${idx}`)}
            </span>
          </li>
        ))}
      </ListTag>
    );
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }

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
            'text-[13px] font-bold border-l-2 border-emeraldLab-600 pl-2.5',
            blocks.length > 0 && 'mt-2.5'
          )}
        >
          {titleText}
        </p>
      );
      return;
    }

    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (listItems.length > 0 && listItems[0].ordered) {
        flushList(idx);
      }
      listItems.push({ ordered: false, marker: '—', content: ulMatch[1] });
      return;
    }

    const olMatch = parseOrderedListLine(line);
    if (olMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) {
        flushList(idx);
      }
      listItems.push({ ordered: true, marker: olMatch.marker, content: olMatch.content });
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="leading-[1.65] prose-pretty">
        {renderInlineNodes(line, `p-${idx}`)}
      </p>
    );
  });

  flushList(lines.length);

  return (
    <div
      className={cn(
        'space-y-2 text-[13px] sm:text-[14px] text-[var(--ink-primary)]',
        className
      )}
    >
      {blocks}
    </div>
  );
}
