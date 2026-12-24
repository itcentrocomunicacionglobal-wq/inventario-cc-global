import type { Language } from '../types';

export const NICARAGUA_TIMEZONE = 'America/Managua' as const;

const LANGUAGE_LOCALES: Record<Language, string> = {
  ES: 'es-NI',
  EN: 'en-US',
  ZH: 'zh-CN',
  'ZH-TW': 'zh-TW',
};

const dateTimeFormatters = new Map<Language, Intl.DateTimeFormat>();
const dateFormatters = new Map<Language, Intl.DateTimeFormat>();
const timeFormatters = new Map<Language, Intl.DateTimeFormat>();

function getStoredLanguage(): Language {
  if (typeof window === 'undefined') return 'ES';
  const saved = window.localStorage.getItem('ccglobal_language');
  if (saved === 'ES' || saved === 'EN' || saved === 'ZH' || saved === 'ZH-TW') return saved;
  return 'ES';
}

function getDateTimeFormatter(lang: Language): Intl.DateTimeFormat {
  let fmt = dateTimeFormatters.get(lang);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(LANGUAGE_LOCALES[lang], {
      timeZone: NICARAGUA_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: lang !== 'ZH' && lang !== 'ZH-TW',
    });
    dateTimeFormatters.set(lang, fmt);
  }
  return fmt;
}

function getDateFormatter(lang: Language): Intl.DateTimeFormat {
  let fmt = dateFormatters.get(lang);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(LANGUAGE_LOCALES[lang], {
      timeZone: NICARAGUA_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dateFormatters.set(lang, fmt);
  }
  return fmt;
}

function getTimeFormatter(lang: Language): Intl.DateTimeFormat {
  let fmt = timeFormatters.get(lang);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(LANGUAGE_LOCALES[lang], {
      timeZone: NICARAGUA_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: lang !== 'ZH' && lang !== 'ZH-TW',
    });
    timeFormatters.set(lang, fmt);
  }
  return fmt;
}

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: NICARAGUA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function getNicaraguaNow(): Date {
  return new Date();
}

export function getNicaraguaTimestamp(): string {
  return new Date().toISOString();
}

export function getNicaraguaDateParts(date: Date = new Date()): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
} {
  const parts = partsFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return {
    year: map.year || '2026',
    month: map.month || '01',
    day: map.day || '01',
    hour: map.hour || '00',
    minute: map.minute || '00',
    second: map.second || '00',
  };
}

export function getNicaraguaISODate(date: Date = new Date()): string {
  const { year, month, day } = getNicaraguaDateParts(date);
  return `${year}-${month}-${day}`;
}

export function getNicaraguaDateStamp(date: Date = new Date()): string {
  const { year, month, day } = getNicaraguaDateParts(date);
  return `${year}${month}${day}`;
}

export function formatNicaraguaDateTime(
  input: string | Date | undefined | null,
  lang?: Language
): string {
  if (!input) return '—';
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return String(input);
  return getDateTimeFormatter(lang ?? getStoredLanguage()).format(date);
}

export function formatNicaraguaDate(
  input: string | Date | undefined | null,
  lang?: Language
): string {
  if (!input) return '—';
  const activeLang = lang ?? getStoredLanguage();
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [y, m, d] = input.split('-');
    if (activeLang === 'ZH' || activeLang === 'ZH-TW') return `${y}/${m}/${d}`;
    if (activeLang === 'EN') return `${m}/${d}/${y}`;
    return `${d}/${m}/${y}`;
  }
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return String(input);
  return getDateFormatter(activeLang).format(date);
}

export function formatNicaraguaTime(
  input: string | Date = new Date(),
  lang?: Language
): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return '—';
  return getTimeFormatter(lang ?? getStoredLanguage()).format(date);
}

export function daysBetweenDates(fromISO: string, toISO: string): number {
  const a = new Date(fromISO);
  const b = new Date(toISO);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  const aDay = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const bDay = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  return Math.floor((bDay - aDay) / (1000 * 60 * 60 * 24));
}

export function getDaysFromTodayNicaragua(targetDateISO: string): number {
  const todayStr = getNicaraguaISODate();
  return daysBetweenDates(todayStr, targetDateISO.slice(0, 10));
}

export function getDaysElapsedSince(startISO: string): number {
  const todayStr = getNicaraguaISODate();
  return Math.max(0, daysBetweenDates(startISO.slice(0, 10), todayStr));
}

/**
 * Nicaragua observes CST (UTC-06:00) permanently with no DST.
 * Converts an HTML datetime-local string ("YYYY-MM-DDTHH:mm") or date ("YYYY-MM-DD")
 * interpreted in America/Managua into a UTC ISO string.
 */
export function fromManaguaInputToISO(value: string, endOfDayFallback = false): string {
  const v = value.trim();
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const time = endOfDayFallback ? '23:59:59' : '00:00:00';
    return new Date(`${v}T${time}-06:00`).toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) {
    const base = v.slice(0, 16);
    const seconds = v.length >= 19 ? v.slice(16, 19) : ':00';
    return new Date(`${base}${seconds}-06:00`).toISOString();
  }
  const parsed = new Date(v);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

/**
 * Formats an ISO or YYYY-MM-DD string into HTML datetime-local ("YYYY-MM-DDTHH:mm") in America/Managua.
 */
export function toManaguaDateTimeLocal(input?: string | null): string {
  if (!input) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(input) && !input.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(input)) {
    return input.slice(0, 16);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return `${input}T08:00`;
  }
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const p = getNicaraguaDateParts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export function getCurrentManaguaDateTimeLocal(): string {
  return toManaguaDateTimeLocal(new Date().toISOString());
}

/**
 * Returns minutes remaining from `now` until `target` (interpreted in America/Managua if date-only).
 * Negative means expired.
 */
export function getMinutesUntilManagua(target?: string | null, now: Date = new Date()): number | null {
  if (!target) return null;
  const iso =
    target.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(target)
      ? target
      : fromManaguaInputToISO(target, /^\d{4}-\d{2}-\d{2}$/.test(target.trim()));
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now.getTime();
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 60000);
}

/**
 * Classifies an ISO timestamp into HOY, AYER, or ANTERIORES using America/Managua calendar day.
 */
export function getManaguaDayBucket(iso: string): 'HOY' | 'AYER' | 'ANTERIORES' {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'ANTERIORES';
  const targetDay = getNicaraguaISODate(date);
  const todayStr = getNicaraguaISODate(new Date());
  const diff = daysBetweenDates(targetDay, todayStr);
  if (diff <= 0) return 'HOY';
  if (diff === 1) return 'AYER';
  return 'ANTERIORES';
}
