import { dateOnDayOfMonth } from "@/lib/money/cards";

export type PlanItemStatus = "paid" | "due" | "overdue";

export function planItemStatus(input: {
  paid: boolean;
  dueDate: string;
  today: string;
}): PlanItemStatus {
  if (input.paid) return "paid";
  if (input.dueDate < input.today) return "overdue";
  return "due";
}

export function planStatusSortKey(status: PlanItemStatus): number {
  if (status === "overdue") return 0;
  if (status === "due") return 1;
  return 2;
}

/** Due date in a YYYY-MM month for a day-of-month (1–31), clamped. */
export function dueDateInMonth(monthKey: string, dayOfMonth: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  return dateOnDayOfMonth(y, m - 1, dayOfMonth);
}

export function computePlanTotals(input: {
  billExpectedUsdCents: number;
  billPaidUsdCents: number;
  cardExpectedUsdCents: number;
  cardPaidUsdCents: number;
  loanExpectedUsdCents: number;
  loanPaidUsdCents: number;
  budgetExpectedUsdCents: number;
  budgetSpentUsdCents: number;
  incomeUsdCents: number;
}) {
  const expectedUsdCents =
    input.billExpectedUsdCents +
    input.cardExpectedUsdCents +
    input.loanExpectedUsdCents +
    input.budgetExpectedUsdCents;
  const paidOrSpentUsdCents =
    input.billPaidUsdCents +
    input.cardPaidUsdCents +
    input.loanPaidUsdCents +
    input.budgetSpentUsdCents;
  const remainingUsdCents = Math.max(0, expectedUsdCents - paidOrSpentUsdCents);
  const leftToSaveUsdCents =
    input.incomeUsdCents > 0
      ? input.incomeUsdCents - expectedUsdCents
      : null;

  return {
    expectedUsdCents,
    paidOrSpentUsdCents,
    remainingUsdCents,
    leftToSaveUsdCents,
  };
}
