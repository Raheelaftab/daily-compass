import { TZDate } from "@date-fns/tz";
import { addDays, format, getDaysInMonth } from "date-fns";

import { APP_TIMEZONE } from "@/lib/dates";

/** Amount owed on a card from ledger balance (expenses drive balance negative). */
export function creditCardBalanceOwedCents(ledgerBalanceCents: number): number {
  return Math.max(0, -Math.round(ledgerBalanceCents));
}

export function creditCardAvailableCents(
  creditLimitCents: number | null | undefined,
  balanceOwedCents: number,
): number | null {
  if (creditLimitCents == null || creditLimitCents <= 0) return null;
  return Math.max(0, Math.round(creditLimitCents) - Math.round(balanceOwedCents));
}

/** Utilization 0–100+; null when no positive limit. */
export function creditCardUtilizationPercent(
  creditLimitCents: number | null | undefined,
  balanceOwedCents: number,
): number | null {
  if (creditLimitCents == null || creditLimitCents <= 0) return null;
  return Math.round(
    (Math.round(balanceOwedCents) / Math.round(creditLimitCents)) * 100,
  );
}

/** Aggregate utilization across cards with limits. */
export function totalCreditUtilizationPercent(
  cards: Array<{
    creditLimitCents: number | null;
    balanceOwedCents: number;
  }>,
): number | null {
  let limit = 0;
  let owed = 0;
  for (const card of cards) {
    if (card.creditLimitCents == null || card.creditLimitCents <= 0) continue;
    limit += Math.round(card.creditLimitCents);
    owed += Math.round(card.balanceOwedCents);
  }
  if (limit <= 0) return null;
  return Math.round((owed / limit) * 100);
}

/** Clamp day-of-month into a real calendar date in America/New_York. */
export function dateOnDayOfMonth(
  year: number,
  monthIndex0: number,
  dayOfMonth: number,
): string {
  const dim = getDaysInMonth(new TZDate(year, monthIndex0, 1, APP_TIMEZONE));
  const day = Math.min(Math.max(1, Math.round(dayOfMonth)), dim);
  return format(new TZDate(year, monthIndex0, day, APP_TIMEZONE), "yyyy-MM-dd");
}

/**
 * Next due date (YYYY-MM-DD) on or after `today` for a monthly dueDay.
 * If today is the due day, returns today.
 */
export function nextCardDueDate(
  dueDay: number,
  today: string,
): string | null {
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) return null;
  const [y, m] = today.split("-").map(Number);
  const thisMonthDue = dateOnDayOfMonth(y, m - 1, dueDay);
  if (thisMonthDue >= today) return thisMonthDue;
  const next = m === 12 ? { y: y + 1, m: 0 } : { y, m };
  return dateOnDayOfMonth(next.y, next.m, dueDay);
}

/** True when today is exactly `daysBefore` days before the next due date. */
export function isCardDueReminderDay(
  dueDay: number,
  today: string,
  daysBefore = 3,
): boolean {
  const due = nextCardDueDate(dueDay, today);
  if (!due) return false;
  return isDueReminderDay(due, today, daysBefore);
}

export type UtilizationTone = "green" | "amber" | "red";

export function utilizationTone(percent: number): UtilizationTone {
  if (percent > 50) return "red";
  if (percent >= 30) return "amber";
  return "green";
}

/**
 * True when plannedPayment is explicitly 0: nothing is planned. Unlike null
 * (not set), 0 skips the minimum-payment and pay-in-full fallbacks.
 */
export function isNothingPlanned(
  plannedPaymentCents: number | null | undefined,
): boolean {
  return plannedPaymentCents != null && plannedPaymentCents === 0;
}

/**
 * Payment due this month for a card:
 * - planned payment (falls back to the card minimum) + active installments;
 * - a planned payment of exactly 0 means nothing is planned (only installments
 *   remain, no minimum or pay-in-full fallback);
 * - if none of those are set, the card is treated as "pay in full" and the
 *   live balance owed is due (pass `payInFullCents`, e.g. balance owed plus
 *   anything already paid toward it this month).
 */
export function cardPaymentDueCents(input: {
  plannedPaymentCents: number | null | undefined;
  minPaymentCents: number | null | undefined;
  installmentsMonthlyCents: number;
  payInFullCents?: number;
}): number {
  const installments = Math.max(0, Math.round(input.installmentsMonthlyCents));
  if (isNothingPlanned(input.plannedPaymentCents)) {
    return installments;
  }
  const planned =
    input.plannedPaymentCents != null && input.plannedPaymentCents > 0
      ? Math.round(input.plannedPaymentCents)
      : input.minPaymentCents != null && input.minPaymentCents > 0
        ? Math.round(input.minPaymentCents)
        : 0;
  if (planned === 0 && installments === 0) {
    return Math.max(0, Math.round(input.payInFullCents ?? 0));
  }
  return planned + installments;
}

/** True when the card has no planned/min payment and no installments. */
export function isPayInFullCard(input: {
  plannedPaymentCents: number | null | undefined;
  minPaymentCents: number | null | undefined;
  installmentsMonthlyCents: number;
}): boolean {
  if (isNothingPlanned(input.plannedPaymentCents)) return false;
  return (
    !(input.plannedPaymentCents != null && input.plannedPaymentCents > 0) &&
    !(input.minPaymentCents != null && input.minPaymentCents > 0) &&
    Math.round(input.installmentsMonthlyCents) <= 0
  );
}

/**
 * Next payment due date for a card: the stored "next payment due" date when
 * set, otherwise the next occurrence of the due day on/after today.
 */
export function cardNextDueDate(input: {
  dueDay: number | null | undefined;
  nextPaymentDueDate: string | null | undefined;
  today: string;
}): string | null {
  if (input.nextPaymentDueDate) return input.nextPaymentDueDate;
  if (input.dueDay == null) return null;
  return nextCardDueDate(input.dueDay, input.today);
}

/**
 * Move the next payment due date forward one month after a payment is logged.
 * Keeps the card's due day when the date follows it (clamped to the month
 * length); otherwise keeps the date's own day. Returns null when no date is stored.
 */
export function advanceCardNextPaymentDue(input: {
  nextPaymentDueDate: string | null | undefined;
  dueDay: number | null | undefined;
}): string | null {
  const current = input.nextPaymentDueDate;
  if (!current) return null;
  const [y, m, d] = current.split("-").map(Number);
  // Follow the due day when the date is the plain due-day date (avoids drift
  // after short months); a hand-picked date keeps its own day of month.
  const followsDueDay =
    input.dueDay != null && dateOnDayOfMonth(y, m - 1, input.dueDay) === current;
  const day = followsDueDay && input.dueDay != null ? input.dueDay : d;
  const nextMonth0 = m % 12; // m is 1–12, so m (as 0-based) is the following month
  const nextYear = m === 12 ? y + 1 : y;
  return dateOnDayOfMonth(nextYear, nextMonth0, day);
}

/** True when `dueDate` is exactly `daysBefore` days after `today`. */
export function isDueReminderDay(
  dueDate: string,
  today: string,
  daysBefore = 3,
): boolean {
  const [dy, dm, dd] = dueDate.split("-").map(Number);
  const remindOn = format(
    addDays(new TZDate(dy, dm - 1, dd, APP_TIMEZONE), -daysBefore),
    "yyyy-MM-dd",
  );
  return remindOn === today;
}
