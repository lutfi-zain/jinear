import {
  computeDayEffectiveCapacity,
  hasApprovedFullDayLeave,
  isWorkspaceHoliday,
} from "./capacity.js";
import { addDaysUtc, eachDayUtc, getWeekday, type Weekday } from "./dates.js";
import { roundCentiDays } from "./rollup.js";
import { MAX_PLAN_DAYS, type HolidayRecord, type TimeoffRecord } from "./schemas.js";

const MAX_SKIP_SEARCH_DAYS = 365;

export function hasBlockingLeaveOrHoliday(input: {
  startDate: string;
  endDate: string;
  assigneeId: string | null;
  leaves: TimeoffRecord[];
  holidays: HolidayRecord[];
}): boolean {
  const { startDate, endDate, assigneeId, leaves, holidays } = input;
  for (const date of eachDayUtc(startDate, endDate)) {
    if (isWorkspaceHoliday(date, holidays)) return true;
    if (hasApprovedFullDayLeave(date, assigneeId, leaves)) return true;
  }
  return false;
}

export function snapWeekendDropToWorkingDay(input: {
  date: string;
  workingDays: Weekday[];
  assigneeId: string | null;
  leaves: TimeoffRecord[];
  holidays: HolidayRecord[];
}): string {
  const { date, workingDays, assigneeId, leaves, holidays } = input;
  if (workingDays.includes(getWeekday(date))) return date;
  // Do not snap if the weekend drop already touches a leave or holiday (caller handles leave-conflict)
  if (isWorkspaceHoliday(date, holidays) || hasApprovedFullDayLeave(date, assigneeId, leaves)) {
    return date;
  }
  for (let offset = 1; offset <= 7; offset++) {
    const candidate = addDaysUtc(date, offset);
    if (workingDays.includes(getWeekday(candidate))) return candidate;
  }
  return date;
}

export function skipLeaveDates(input: {
  direction: "move" | "resize-start" | "resize-end";
  candidateStart: string;
  candidateEnd: string;
  workingDays: Weekday[];
  assigneeId: string | null;
  leaves: TimeoffRecord[];
  holidays: HolidayRecord[];
}): { startDate: string; dueDate: string; exhausted: boolean } {
  const { direction, candidateStart, candidateEnd, workingDays, assigneeId, leaves, holidays } =
    input;

  const isBlocked = (d: string): boolean =>
    isWorkspaceHoliday(d, holidays) || hasApprovedFullDayLeave(d, assigneeId, leaves);

  const isAvailableWorking = (d: string): boolean =>
    workingDays.includes(getWeekday(d)) && !isBlocked(d);

  if (direction === "move") {
    const originalWorkingCount = Math.max(
      1,
      eachDayUtc(candidateStart, candidateEnd).filter((d) => workingDays.includes(getWeekday(d)))
        .length,
    );

    for (let offset = 0; offset <= MAX_SKIP_SEARCH_DAYS; offset++) {
      const start = addDaysUtc(candidateStart, offset);
      if (!isAvailableWorking(start)) continue;

      let end = start;
      let count = 0;
      let validWindow = true;
      for (let span = 0; span <= MAX_SKIP_SEARCH_DAYS; span++) {
        const cur = addDaysUtc(start, span);
        if (isBlocked(cur)) {
          validWindow = false;
          break;
        }
        if (workingDays.includes(getWeekday(cur))) {
          count += 1;
          if (count === originalWorkingCount) {
            end = cur;
            break;
          }
        }
      }
      if (validWindow && count === originalWorkingCount) {
        return { startDate: start, dueDate: end, exhausted: false };
      }
    }
    return { startDate: candidateStart, dueDate: candidateEnd, exhausted: true };
  }

  if (direction === "resize-end") {
    for (let offset = 0; offset <= MAX_SKIP_SEARCH_DAYS; offset++) {
      const end = addDaysUtc(candidateEnd, offset);
      if (isAvailableWorking(end) && !hasBlockingLeaveOrHoliday({ startDate: candidateStart, endDate: end, assigneeId, leaves, holidays })) {
        return { startDate: candidateStart, dueDate: end, exhausted: false };
      }
      // If candidateStart itself is not blocked, allow extending past trailing blocked days
      if (offset > 0 && isAvailableWorking(end) && !isBlocked(end)) {
        const days = eachDayUtc(candidateStart, end);
        const origUnblocked = eachDayUtc(candidateStart, candidateEnd).filter(isAvailableWorking).length;
        const nextUnblocked = days.filter(isAvailableWorking).length;
        if (nextUnblocked >= Math.max(1, origUnblocked)) {
          return { startDate: candidateStart, dueDate: end, exhausted: false };
        }
      }
    }
    return { startDate: candidateStart, dueDate: candidateEnd, exhausted: true };
  }

  // resize-start: step startDate backward
  for (let offset = 0; offset <= MAX_SKIP_SEARCH_DAYS; offset++) {
    const start = addDaysUtc(candidateStart, -offset);
    if (isAvailableWorking(start)) {
      if (
        !hasBlockingLeaveOrHoliday({
          startDate: start,
          endDate: candidateEnd,
          assigneeId,
          leaves,
          holidays,
        })
      ) {
        return { startDate: start, dueDate: candidateEnd, exhausted: false };
      }
      if (offset > 0) {
        const origUnblocked = eachDayUtc(candidateStart, candidateEnd).filter(isAvailableWorking).length;
        const nextUnblocked = eachDayUtc(start, candidateEnd).filter(isAvailableWorking).length;
        if (nextUnblocked >= Math.max(1, origUnblocked)) {
          return { startDate: start, dueDate: candidateEnd, exhausted: false };
        }
      }
    }
  }
  return { startDate: candidateStart, dueDate: candidateEnd, exhausted: true };
}

export function computeInitialPlanDaysForUnscheduledDrop(input: {
  startDate: string;
  dueDate: string;
  assigneeId: string | null;
  workingDays: Weekday[];
  dailyCapacityDays: number;
  leaves: TimeoffRecord[];
  holidays: HolidayRecord[];
}): number {
  const { startDate, dueDate, assigneeId, workingDays, dailyCapacityDays, leaves, holidays } =
    input;
  let sum = 0;
  for (const date of eachDayUtc(startDate, dueDate)) {
    if (!workingDays.includes(getWeekday(date))) continue;
    sum += computeDayEffectiveCapacity({
      date,
      workingDays,
      dailyCapacityDays,
      assigneeId,
      leaves,
      holidays,
    });
  }
  return Math.min(MAX_PLAN_DAYS, roundCentiDays(sum));
}
