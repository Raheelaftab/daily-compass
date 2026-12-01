import { TZDate } from "@date-fns/tz";
import { addMonths as dfAddMonths, format } from "date-fns";

import { APP_TIMEZONE } from "@/lib/dates";
import type { FinTxKind } from "@/lib/money/types";

export type BalanceMovement = {
  kind: FinTxKind;
  amountCents: number;
  accountId: number | null;
  toAccountId: number | null;
};

/**
 * Account balance in the account's currency cents:
 * opening + income − expense ± transfers − loan_payment − goal_contribution.
 * Transfers: money leaving `accountId` decreases; arriving via `toAccountId` increases.
 */
export function computeAccountBalanceCents(
  openingBalanceCents: number,
  movements: BalanceMovement[],
  accountId: number,
): number {
  let balance = Math.round(openingBalanceCents);

  for (const tx of movements) {
    const amount = Math.round(tx.amountCents);
    switch (tx.kind) {
      case "income":
        if (tx.accountId === accountId) balance += amount;
        break;
      case "expense":
      case "loan_payment":
      case "goal_contribution":
        if (tx.accountId === accountId) balance -= amount;
        break;
      case "transfer":
        if (tx.accountId === accountId) balance -= amount;
        if (tx.toAccountId === accountId) balance += amount;
        break;
    }
  }

  return balance;
}

/** Remaining principal (loan currency cents) after payments. Never below 0. */
export function computeLoanRemainingCents(
  principalCents: number,
  paymentAmountCents: number[],
): number {
  const paid = paymentAmountCents.reduce(
    (sum, cents) => sum + Math.round(cents),
    0,
  );
  return Math.max(0, Math.round(principalCents) - paid);
}

export type LoanPaymentMonthBucket = {
  /** YYYY-MM */
  month: string;
  totalCents: number;
};

/**
 * Average monthly payment over the last 3 calendar months (sum ÷ 3).
 * Falls back to plannedMonthlyPaymentCents when that average is 0.
 * Returns null when there is no usable payment rate.
 */
export function averageMonthlyLoanPaymentCents(input: {
  paymentsByMonth: LoanPaymentMonthBucket[];
  plannedMonthlyPaymentCents: number | null | undefined;
  /** Inclusive end month YYYY-MM (usually current month). */
  asOfMonth: string;
}): number | null {
  const months = lastThreeMonths(input.asOfMonth);
  const byMonth = new Map(
    input.paymentsByMonth.map((row) => [row.month, row.totalCents]),
  );
  let sum = 0;
  for (const month of months) {
    sum += Math.round(byMonth.get(month) ?? 0);
  }
  const average = Math.round(sum / 3);
  if (average > 0) return average;

  const planned = input.plannedMonthlyPaymentCents;
  if (planned != null && planned > 0) return Math.round(planned);
  return null;
}

/**
 * Projected payoff calendar month (YYYY-MM), or null when unknown.
 * Uses ceil(remaining / monthlyPayment) months from asOfDate's month.
 */
export function projectLoanPayoffMonth(input: {
  remainingCents: number;
  paymentsByMonth: LoanPaymentMonthBucket[];
  plannedMonthlyPaymentCents: number | null | undefined;
  asOfDate: string; // YYYY-MM-DD
}): string | null {
  const remaining = Math.max(0, Math.round(input.remainingCents));
  if (remaining === 0) {
    return input.asOfDate.slice(0, 7);
  }

  const asOfMonth = input.asOfDate.slice(0, 7);
  const monthly = averageMonthlyLoanPaymentCents({
    paymentsByMonth: input.paymentsByMonth,
    plannedMonthlyPaymentCents: input.plannedMonthlyPaymentCents,
    asOfMonth,
  });
  if (monthly == null || monthly <= 0) return null;

  const monthsNeeded = Math.ceil(remaining / monthly);
  const [year, month, day] = input.asOfDate.split("-").map(Number);
  const start = new TZDate(year, month - 1, day, APP_TIMEZONE);
  return format(dfAddMonths(start, monthsNeeded), "yyyy-MM");
}

/** Goal progress ratio 0..1 (capped). */
export function computeGoalProgress(
  contributedCents: number,
  targetCents: number,
): number {
  const target = Math.round(targetCents);
  if (target <= 0) return 0;
  const contributed = Math.max(0, Math.round(contributedCents));
  return Math.min(1, contributed / target);
}

export function computeGoalProgressPercent(
  contributedCents: number,
  targetCents: number,
): number {
  return Math.round(
    computeGoalProgress(contributedCents, targetCents) * 100,
  );
}

function lastThreeMonths(asOfMonth: string): string[] {
  const [y, m] = asOfMonth.split("-").map(Number);
  const cursor = new TZDate(y, m - 1, 1, APP_TIMEZONE);
  const months: string[] = [];
  for (let i = 2; i >= 0; i -= 1) {
    months.push(format(dfAddMonths(cursor, -i), "yyyy-MM"));
  }
  return months;
}
