import { eachDayUtc, getWeekday, type Weekday } from "./dates.js";
import { roundCentiDays } from "./rollup.js";
import type { HolidayRecord, TimeoffRecord } from "./schemas.js";

export function isDateInRange(date: string, startDate: string, endDate: string): boolean {
  return date >= startDate && date <= endDate;
}

export function isWorkspaceHoliday(date: string, holidays: HolidayRecord[]): boolean {
  return holidays.some((h) => isDateInRange(date, h.startDate, h.endDate));
}

export function hasApprovedFullDayLeave(
  date: string,
  assigneeId: string | null,
  leaves: TimeoffRecord[],
): boolean {
  if (!assigneeId) return false;
  return leaves.some(
    (l) =>
      l.status === "approved" &&
      l.kind === "full_day" &&
      l.userId === assigneeId &&
      isDateInRange(date, l.startDate, l.endDate),
  );
}

export function computeDayEffectiveCapacity(input: {
  date: string;
  workingDays: Weekday[];
  dailyCapacityDays: number;
  assigneeId: string | null;
  leaves: TimeoffRecord[];
  holidays: HolidayRecord[];
}): number {
  const { date, workingDays, dailyCapacityDays, assigneeId, leaves, holidays } = input;
  if (!workingDays.includes(getWeekday(date))) return 0;
  if (isWorkspaceHoliday(date, holidays)) return 0;

  let maxApprovedDeduction = 0;
  if (assigneeId) {
    for (const leave of leaves) {
      if (
        leave.status === "approved" &&
        leave.userId === assigneeId &&
        isDateInRange(date, leave.startDate, leave.endDate)
      ) {
        const deduction = leave.kind === "full_day" ? dailyCapacityDays : 0.5 * dailyCapacityDays;
        if (deduction > maxApprovedDeduction) {
          maxApprovedDeduction = deduction;
        }
      }
    }
  }

  return roundCentiDays(Math.max(0, dailyCapacityDays - maxApprovedDeduction));
}

export function distributePlanDaysOverSpan(input: {
  planDays: number;
  startDate: string;
  dueDate: string;
  assigneeId: string | null;
  workingDays: Weekday[];
  dailyCapacityDays: number;
  leaves: TimeoffRecord[];
  holidays: HolidayRecord[];
}): Record<string, number> {
  const {
    planDays,
    startDate,
    dueDate,
    assigneeId,
    workingDays,
    dailyCapacityDays,
    leaves,
    holidays,
  } = input;

  const totalCenti = Math.round(planDays * 100);
  if (totalCenti <= 0 || startDate > dueDate) return {};

  const allDays = eachDayUtc(startDate, dueDate);
  if (allDays.length === 0) return {};

  // Tier 1: available working days (matches workingDays, no holiday, no approved full_day leave)
  const tier1 = allDays.filter(
    (date) =>
      workingDays.includes(getWeekday(date)) &&
      !isWorkspaceHoliday(date, holidays) &&
      !hasApprovedFullDayLeave(date, assigneeId, leaves),
  );

  // Tier 2: span working days
  const tier2 =
    tier1.length > 0 ? tier1 : allDays.filter((date) => workingDays.includes(getWeekday(date)));

  // Tier 3: all calendar days
  const eligible = tier2.length > 0 ? tier2 : allDays;

  const weights = eligible.map((date) =>
    Math.round(
      computeDayEffectiveCapacity({
        date,
        workingDays,
        dailyCapacityDays,
        assigneeId,
        leaves,
        holidays,
      }) * 100,
    ),
  );
  const sumWeights = weights.reduce((acc, w) => acc + w, 0);

  const allocCenti = new Array<number>(eligible.length).fill(0);
  if (sumWeights > 0) {
    let allocated = 0;
    for (let i = 0; i < eligible.length; i++) {
      const share = Math.floor((totalCenti * weights[i]!) / sumWeights);
      allocCenti[i] = share;
      allocated += share;
    }
    let rem = totalCenti - allocated;
    for (let i = 0; i < eligible.length && rem > 0; i++) {
      if (weights[i]! > 0) {
        allocCenti[i] = allocCenti[i]! + 1;
        rem -= 1;
      }
    }
  } else {
    const base = Math.floor(totalCenti / eligible.length);
    let rem = totalCenti - base * eligible.length;
    for (let i = 0; i < eligible.length; i++) {
      allocCenti[i] = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
    }
  }

  const result: Record<string, number> = {};
  for (let i = 0; i < eligible.length; i++) {
    const val = allocCenti[i]!;
    if (val > 0) {
      result[eligible[i]!] = roundCentiDays(val / 100);
    }
  }
  return result;
}
