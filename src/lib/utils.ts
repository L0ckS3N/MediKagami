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

/**
 * 确定性工具 export_med_schedule_ics：生成标准 RFC 5545 手机服药提醒日历文件
 */
export function buildMedicationIcs(params: {
  medTitle: string;
  profileName: string;
  times?: string[]; // e.g., ['083000', '123000', '193000']
  days?: number;
  note: string;
}): string {
  const { medTitle, profileName, times = ['083000', '193000'], days = 7, note } = params;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const dtStamp = `${y}${m}${d}T000000Z`;

  const events = times
    .map((t, idx) => {
      const startDate = `${y}${m}${d}T${t}`;
      const endHour = String(Number(t.slice(0, 2))).padStart(2, '0');
      const endMin = String(Number(t.slice(2, 4)) + 15).padStart(2, '0');
      const endDate = `${y}${m}${d}T${endHour}${endMin}00`;
      return [
        'BEGIN:VEVENT',
        `UID:medikagami-${Date.now()}-${idx}@medikagami.ai`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${startDate}`,
        `DTEND:${endDate}`,
        `RRULE:FREQ=DAILY;COUNT=${days}`,
        `SUMMARY:【食药明鉴提醒】${profileName} 服药核对 - ${medTitle}`,
        `DESCRIPTION:${note.replace(/\n/g, '\\n')}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT5M',
        'ACTION:DISPLAY',
        `DESCRIPTION:请核对服药剂量并避开冲突饮食：${medTitle}`,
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
