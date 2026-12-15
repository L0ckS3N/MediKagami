import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { RiskLevel } from '@/types/medilens';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getRiskMeta(level: RiskLevel) {
  switch (level) {
    case 'FATAL':
      return {
        label: '极危禁服',
        shortLabel: '极危',
        colorText: 'text-[#B42318]',
        colorBg: 'bg-[#FEECEB]',
        colorBorder: 'border-[#FECDCA]',
        solidBg: 'bg-[#D92D20]',
        dot: 'bg-[#D92D20]',
      };
    case 'HIGH':
      return {
        label: '高危警示',
        shortLabel: '高危',
        colorText: 'text-[#C8231B]',
        colorBg: 'bg-[#FEF0EF]',
        colorBorder: 'border-[#F9C6C2]',
        solidBg: 'bg-[#E12D20]',
        dot: 'bg-[#E12D20]',
      };
    case 'CAUTION':
      return {
        label: '谨慎适量',
        shortLabel: '留意',
        colorText: 'text-[#9A5B00]',
        colorBg: 'bg-[#FEF6E4]',
        colorBorder: 'border-[#FDE1A8]',
        solidBg: 'bg-[#D98200]',
        dot: 'bg-[#D98200]',
      };
    case 'SAFE':
    default:
      return {
        label: '安全推荐',
        shortLabel: '安全',
        colorText: 'text-[#0A6A49]',
        colorBg: 'bg-[#E7F7F0]',
        colorBorder: 'border-[#B6E9D3]',
        solidBg: 'bg-[#0E8A5F]',
        dot: 'bg-[#0E8A5F]',
      };
  }
}

const DEFAULT_ICS_TIMEZONE = 'Asia/Shanghai';

function resolveIcsTimeZone(explicitTimeZone?: string): string {
  if (explicitTimeZone && explicitTimeZone.trim().length > 0) {
    return explicitTimeZone.trim();
  }
  if (typeof window !== 'undefined') {
    try {
      const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (browserTz) return browserTz;
    } catch {
      // ignore and fall back
    }
    return DEFAULT_ICS_TIMEZONE;
  }
  const envTz =
    typeof process !== 'undefined' && process.env?.TZ?.trim()
      ? process.env.TZ.trim()
      : '';
  return envTz || DEFAULT_ICS_TIMEZONE;
}

function getDatePartsInTimeZone(
  date: Date,
  timeZone: string
): { year: number; month: number; day: number } {
  const extract = (tz: string) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const year = Number.parseInt(
      parts.find((p) => p.type === 'year')?.value ?? '',
      10
    );
    const month = Number.parseInt(
      parts.find((p) => p.type === 'month')?.value ?? '',
      10
    );
    const day = Number.parseInt(
      parts.find((p) => p.type === 'day')?.value ?? '',
      10
    );
    if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
      return { year, month, day };
    }
    return null;
  };

  try {
    const primary = extract(timeZone);
    if (primary) return primary;
  } catch {
    // fall through to default timezone
  }

  try {
    const fallback = extract(DEFAULT_ICS_TIMEZONE);
    if (fallback) return fallback;
  } catch {
    // fall through to local Date getters
  }

  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  };
}

function formatUtcWallStamp(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}`;
}

/**
 * RFC 5545 Section 3.3.11 TEXT 转义：
 * 移除非法控制字符，并严格按顺序转义反斜杠、换行、分号与逗号。
 */
export function escapeIcsText(text: string): string {
  return text
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * 确定性工具 export_med_schedule_ics：生成标准 RFC 5545 手机服药提醒日历文件
 */
export function buildMedicationIcs(params: {
  medTitle: string;
  profileName: string;
  times?: string[]; // e.g., ['083000', '123000', '193000']
  days?: number;
  note: string;
  timeZone?: string;
  now?: Date;
}): string {
  const {
    medTitle,
    profileName,
    times = ['083000', '193000'],
    days = 7,
    note,
    timeZone,
    now = new Date(),
  } = params;
  const tz = resolveIcsTimeZone(timeZone);
  const { year, month, day } = getDatePartsInTimeZone(now, tz);
  const dtStamp = `${formatUtcWallStamp(now)}Z`;
  const safeDays = Math.max(
    1,
    Math.min(365, Math.floor(Number.isFinite(days) ? days : 7))
  );
  const uidBase = now.getTime();

  const summaryText = escapeIcsText(
    `【食药明鉴提醒】${profileName} 服药核对 - ${medTitle}`
  );
  const descriptionText = escapeIcsText(note);
  const alarmDescText = escapeIcsText(
    `请核对服药剂量并避开冲突饮食：${medTitle}`
  );

  const events = times
    .map((rawTime, idx) => {
      const digits = rawTime.replace(/\D/g, '').padEnd(6, '0');
      const rawH = Number.parseInt(digits.slice(0, 2), 10);
      const rawM = Number.parseInt(digits.slice(2, 4), 10);
      const rawS = Number.parseInt(digits.slice(4, 6), 10);
      const hh = Number.isFinite(rawH) ? Math.min(23, Math.max(0, rawH)) : 8;
      const mm = Number.isFinite(rawM) ? Math.min(59, Math.max(0, rawM)) : 30;
      const ss = Number.isFinite(rawS) ? Math.min(59, Math.max(0, rawS)) : 0;

      // 使用 UTC Date 执行纯日历+15分钟进位运算（正确处理 085000 -> 090500 及 235000 -> 次日 000500）
      const startWall = new Date(Date.UTC(year, month - 1, day, hh, mm, ss));
      const endWall = new Date(startWall.getTime() + 15 * 60 * 1000);
      const startDate = formatUtcWallStamp(startWall);
      const endDate = formatUtcWallStamp(endWall);

      return [
        'BEGIN:VEVENT',
        `UID:medikagami-${uidBase}-${idx}@medikagami.ai`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${startDate}`,
        `DTEND:${endDate}`,
        `RRULE:FREQ=DAILY;COUNT=${safeDays}`,
        `SUMMARY:${summaryText}`,
        `DESCRIPTION:${descriptionText}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT5M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${alarmDescText}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n');
    })
    .join('\r\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MediKagami//Medication Safety Schedule//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    events,
    'END:VCALENDAR',
  ].join('\r\n');
}

export function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
