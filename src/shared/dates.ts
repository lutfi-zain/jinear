export const DAY_MS = 86_400_000;
export const DEFAULT_TIMEOFF_LOOKBACK_DAYS = 365;
export const SERVER_DATE_CUSHION_DAYS = 366;

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

const CALENDAR_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidCalendarDate(value: string): boolean {
  const match = CALENDAR_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function parseUtcDate(dateStr: string): Date {
  if (!isValidCalendarDate(dateStr)) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }
  const [year, month, day] = dateStr.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatUtcDate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function todayUtc(now: Date = new Date()): string {
  return formatUtcDate(now);
}

export function todayLocal(now: Date = new Date()): string {
  const y = String(now.getFullYear()).padStart(4, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysUtc(dateStr: string, days: number): string {
  const dt = parseUtcDate(dateStr);
  return formatUtcDate(new Date(dt.getTime() + days * DAY_MS));
}

export function diffDaysUtc(startDate: string, endDate: string): number {
  const start = parseUtcDate(startDate).getTime();
  const end = parseUtcDate(endDate).getTime();
  return Math.round((end - start) / DAY_MS);
}

export function spanDaysInclusive(startDate: string, endDate: string): number {
  return diffDaysUtc(startDate, endDate) + 1;
}

export function eachDayUtc(startDate: string, endDate: string): string[] {
  if (startDate > endDate) return [];
  const total = spanDaysInclusive(startDate, endDate);
  const result: string[] = [];
  for (let i = 0; i < total; i++) {
    result.push(addDaysUtc(startDate, i));
  }
  return result;
}

export function getWeekday(dateStr: string): Weekday {
  return WEEKDAYS[parseUtcDate(dateStr).getUTCDay()] ?? "mon";
}

export function startOfWeekUtc(
  dateStr: string,
  weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6,
): string {
  const dayIndex = parseUtcDate(dateStr).getUTCDay();
  const delta = (dayIndex - weekStartsOn + 7) % 7;
  return addDaysUtc(dateStr, -delta);
}

export function startOfMonthUtc(dateStr: string): string {
  const dt = parseUtcDate(dateStr);
  return formatUtcDate(new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), 1)));
}

export function addMonthsUtc(dateStr: string, months: number): string {
  const dt = parseUtcDate(dateStr);
  const target = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + months, 1));
  return formatUtcDate(target);
}

export function enumerateMonthPrefixes(fromDate: string, toDate: string): string[] {
  if (fromDate > toDate) return [];
  const start = parseUtcDate(startOfMonthUtc(fromDate));
  const end = parseUtcDate(startOfMonthUtc(toDate));
  const prefixes: string[] = [];
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth();
  const endY = end.getUTCFullYear();
  const endM = end.getUTCMonth();
  while (y < endY || (y === endY && m <= endM)) {
    prefixes.push(`${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}`);
    m += 1;
    if (m >= 12) {
      m = 0;
      y += 1;
    }
  }
  return prefixes;
}

export function extractCalendarDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const candidate = raw.slice(0, 10);
  return isValidCalendarDate(candidate) ? candidate : null;
}

export function normalizeTaskDates(task: {
  startDate?: string | null;
  dueDate?: string | null;
}): { startDate: string; dueDate: string } | null {
  const start = extractCalendarDate(task.startDate);
  const due = extractCalendarDate(task.dueDate);
  if (!start && !due) return null;
  if (!start && due) return { startDate: due, dueDate: due };
  if (start && !due) return { startDate: start, dueDate: start };
  if (start! > due!) return { startDate: start!, dueDate: start! };
  return { startDate: start!, dueDate: due! };
}

export function isWithinUtcWindow(
  dateStr: string,
  minOffsetDays: number,
  maxOffsetDays: number,
  refTodayUtc: string = todayUtc(),
): boolean {
  if (!isValidCalendarDate(dateStr)) return false;
  const minDate = addDaysUtc(refTodayUtc, minOffsetDays);
  const maxDate = addDaysUtc(refTodayUtc, maxOffsetDays);
  return dateStr >= minDate && dateStr <= maxDate;
}
