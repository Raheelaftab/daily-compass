import { TZDate } from "@date-fns/tz";
import {
  addMonths as dfAddMonths,
  addWeeks,
  addYears,
  endOfMonth,
  format,
  getDate,
} from "date-fns";

import { APP_TIMEZONE } from "@/lib/dates";

export const RECURRING_CYCLES = [
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
] as const;
export type RecurringCycle = (typeof RECURRING_CYCLES)[number];

export const RECURRING_TYPES = ["subscription", "bill", "income"] as const;
export type RecurringType = (typeof RECURRING_TYPES)[number];

function parseYmd(dateStr: string): TZDate {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new TZDate(year, month - 1, day, APP_TIMEZONE);
}

function shiftMonths(start: TZDate, months: number, dayOfMonth: number): string {
  const next = dfAddMonths(start, months);
  if (dayOfMonth >= 28) {
    const clamped = endOfMonth(next);
    const candidate = new TZDate(
      next.getFullYear(),
      next.getMonth(),
      Math.min(dayOfMonth, getDate(clamped)),
      APP_TIMEZONE,
    );
    return format(candidate, "yyyy-MM-dd");
  }
  return format(next, "yyyy-MM-dd");
}

function shiftRecurringDate(
  fromYmd: string,
  cycle: RecurringCycle,
  direction: 1 | -1,
): string {
  const start = parseYmd(fromYmd);
  const dayOfMonth = getDate(start);

  switch (cycle) {
    case "weekly":
      return format(addWeeks(start, direction), "yyyy-MM-dd");
    case "monthly":
      return shiftMonths(start, direction, dayOfMonth);
    case "quarterly":
      return shiftMonths(start, 3 * direction, dayOfMonth);
    case "yearly": {
      const next = addYears(start, direction);
      if (dayOfMonth >= 28) {
        const clamped = endOfMonth(next);
        const candidate = new TZDate(
          next.getFullYear(),
          next.getMonth(),
          Math.min(dayOfMonth, getDate(clamped)),
          APP_TIMEZONE,
        );
        return format(candidate, "yyyy-MM-dd");
      }
      return format(next, "yyyy-MM-dd");
    }
  }
}

/**
 * Advance a recurring nextDate by one cycle.
 * Monthly/quarterly/yearly on day 31 clamps to the last day of the target month.
 */
export function advanceRecurringDate(
  fromYmd: string,
  cycle: RecurringCycle,
): string {
  return shiftRecurringDate(fromYmd, cycle, 1);
}

/** Step a recurring date back one cycle (inverse of advance, with the same month-end clamp). */
export function retreatRecurringDate(
  fromYmd: string,
  cycle: RecurringCycle,
): string {
  return shiftRecurringDate(fromYmd, cycle, -1);
}

/** Convert a recurring amount to an approximate monthly cost in the same currency cents. */
export function monthlyEquivalentCents(
  amountCents: number,
  cycle: RecurringCycle,
): number {
  const amount = Math.round(amountCents);
  switch (cycle) {
    case "weekly":
      return Math.round((amount * 52) / 12);
    case "monthly":
      return amount;
    case "quarterly":
      return Math.round(amount / 3);
    case "yearly":
      return Math.round(amount / 12);
  }
}
