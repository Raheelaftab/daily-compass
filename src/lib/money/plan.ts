import { dateOnDayOfMonth } from "@/lib/money/cards";
import { computeCashLeftAfterPlan } from "@/lib/money/right-now";
import {
  advanceRecurringDate,
  retreatRecurringDate,
  type RecurringCycle,
} from "@/lib/money/recurring";

/** "none" = nothing to pay this month (cards only). */
export type PlanItemStatus = "paid" | "due" | "overdue" | "none";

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
  if (status === "paid") return 2;
  return 3;
}

/**
 * Plan status for a credit card in a month.
 * - Paid (a payment this month covers it) always wins.
 * - A next payment due date in a later month, or an explicit planned payment
 *   of 0 with nothing else due, means no payment this month ("none"): the card
 *   is not counted in the month's planned payments.
 * - Otherwise due/overdue from the due date: the next payment due date when it
 *   falls in the month, else the due day in that month (today's behavior).
 */
export function resolveCardPlanStatus(input: {
  month: string; // YYYY-MM
  monthEnd: string; // YYYY-MM-DD
  today: string;
  dueDay: number | null;
  nextPaymentDueDate: string | null;
  paid: boolean;
  /** Planned payment is 0 and nothing else is due (no installments). */
  nothingPlanned: boolean;
}): { status: PlanItemStatus; dueDate: string; counted: boolean } {
  const next = input.nextPaymentDueDate;
  const nextInMonth = next != null && next.slice(0, 7) === input.month;
  const nextLater = next != null && next.slice(0, 7) > input.month;

  const dueDateThisMonth =
    nextInMonth && next != null
      ? next
      : input.dueDay != null
        ? dueDateInMonth(input.month, input.dueDay)
        : input.monthEnd;

  if (input.paid) {
    return { status: "paid", dueDate: dueDateThisMonth, counted: true };
  }
  if (nextLater || input.nothingPlanned) {
    return {
      status: "none",
      dueDate: nextLater && next != null ? next : dueDateThisMonth,
      counted: false,
    };
  }
  return {
    status: planItemStatus({
      paid: false,
      dueDate: dueDateThisMonth,
      today: input.today,
    }),
    dueDate: dueDateThisMonth,
    counted: true,
  };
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
  /** Cash right now (all cash accounts). */
  cashUsdCents: number;
  /** Recurring income still to arrive this month. */
  incomeStillExpectedUsdCents: number;
  /** Unpaid bills + card payments due + loan payments this month. */
  stillDueUsdCents: number;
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
  const cashLeftAfterPlanUsdCents = computeCashLeftAfterPlan({
    cashUsdCents: input.cashUsdCents,
    incomeStillExpectedUsdCents: input.incomeStillExpectedUsdCents,
    stillDueUsdCents: input.stillDueUsdCents,
  });

  return {
    expectedUsdCents,
    paidOrSpentUsdCents,
    remainingUsdCents,
    cashUsdCents: input.cashUsdCents,
    incomeStillExpectedUsdCents: input.incomeStillExpectedUsdCents,
    stillDueUsdCents: input.stillDueUsdCents,
    cashLeftAfterPlanUsdCents,
  };
}

/**
 * Still due this month: unpaid (due or overdue) bills, card payments and loan
 * payments. Pay-in-full cards use their remaining balance (`stillDueUsdCents`
 * on the card row) so the goal stays every card at $0.
 */
export function computeStillDueUsdCents(input: {
  bills: Array<{ status: PlanItemStatus; amountUsdCents: number }>;
  cards: Array<{ status: PlanItemStatus; stillDueUsdCents: number }>;
  loans: Array<{ status: PlanItemStatus; amountUsdCents: number }>;
}): number {
  const unpaid = (status: PlanItemStatus) =>
    status === "due" || status === "overdue";
  let total = 0;
  for (const row of input.bills) {
    if (unpaid(row.status)) total += Math.round(row.amountUsdCents);
  }
  for (const row of input.cards) {
    if (unpaid(row.status)) total += Math.round(row.stillDueUsdCents);
  }
  for (const row of input.loans) {
    if (unpaid(row.status)) total += Math.round(row.amountUsdCents);
  }
  return total;
}

/**
 * Recurring income still to arrive in the month: scheduled occurrences from
 * today (or the month start, for a future month) through the month end.
 * Occurrences before today are treated as already received or skipped.
 */
export function computeIncomeStillExpectedUsdCents(input: {
  items: Array<{
    nextDate: string;
    cycle: RecurringCycle;
    amountUsdCents: number;
  }>;
  monthFrom: string;
  monthTo: string;
  today: string;
}): number {
  const from = input.today > input.monthFrom ? input.today : input.monthFrom;
  if (from > input.monthTo) return 0;
  let total = 0;
  for (const item of input.items) {
    const occurrences = scheduledOccurrencesInMonth(
      item.nextDate,
      item.cycle,
      from,
      input.monthTo,
    );
    total += occurrences.length * Math.round(item.amountUsdCents);
  }
  return total;
}

const OCCURRENCE_GUARD = 600;

function parseYmdUtc(ymd: string): number {
  const [year, month, day] = ymd.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/**
 * Cycle dates in [monthFrom, monthTo] that are on or after nextDate.
 * Dates before nextDate are not included.
 */
export function scheduledOccurrencesInMonth(
  nextDate: string,
  cycle: RecurringCycle,
  monthFrom: string,
  monthTo: string,
): string[] {
  if (nextDate > monthTo) return [];
  const dates: string[] = [];
  let cursor = nextDate;
  let guard = 0;
  while (cursor < monthFrom && guard < OCCURRENCE_GUARD) {
    const next = advanceRecurringDate(cursor, cycle);
    if (next <= cursor) return dates;
    cursor = next;
    guard += 1;
  }
  while (cursor <= monthTo && guard < OCCURRENCE_GUARD) {
    if (cursor >= monthFrom) dates.push(cursor);
    const next = advanceRecurringDate(cursor, cycle);
    if (next <= cursor) break;
    cursor = next;
    guard += 1;
  }
  return dates;
}

/**
 * Cycle dates in the month that fall strictly before nextDate.
 * Callers may show one of these only when a payment in that month matches it.
 */
export function priorOccurrencesInMonth(
  nextDate: string,
  cycle: RecurringCycle,
  monthFrom: string,
  monthTo: string,
): string[] {
  const dates: string[] = [];
  let cursor = retreatRecurringDate(nextDate, cycle);
  let guard = 0;
  while (cursor >= monthFrom && guard < OCCURRENCE_GUARD) {
    if (cursor <= monthTo && cursor < nextDate) dates.push(cursor);
    const prev = retreatRecurringDate(cursor, cycle);
    if (prev >= cursor) break;
    cursor = prev;
    guard += 1;
  }
  return dates.sort();
}

export type BillSchedule = {
  id: number;
  name: string;
  cycle: RecurringCycle;
  nextDate: string;
  categoryId: number | null;
  amountCents: number;
  amountUsdCents: number;
  currency: string;
};

export type BillPaymentTx = {
  id: number;
  date: string;
  categoryId: number | null;
  amountCents: number;
  amountUsdCents: number;
  recurringId: number | null;
};

export type ResolvedBillOccurrence = {
  recurringId: number;
  name: string;
  dueDate: string;
  amountCents: number;
  amountUsdCents: number;
  currency: string;
  status: PlanItemStatus;
  paidDate: string | null;
  transactionId: number | null;
};

type OccurrenceSlot = {
  bill: BillSchedule;
  dueDate: string;
  beforeNext: boolean;
  transactionId: number | null;
  paidDate: string | null;
};

function amountsMatch(bill: BillSchedule, tx: BillPaymentTx): boolean {
  return (
    tx.amountCents === bill.amountCents ||
    tx.amountUsdCents === bill.amountUsdCents
  );
}

function closestSlot(
  slots: OccurrenceSlot[],
  txDate: string,
): OccurrenceSlot | undefined {
  if (slots.length === 0) return undefined;
  const txUtc = parseYmdUtc(txDate);
  return [...slots].sort((a, b) => {
    const distance =
      Math.abs(parseYmdUtc(a.dueDate) - txUtc) -
      Math.abs(parseYmdUtc(b.dueDate) - txUtc);
    if (distance !== 0) return distance;
    return a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0;
  })[0];
}

/**
 * Occurrences to show for the month.
 * Scheduled dates (on or after nextDate) always stay.
 * An earlier date is kept only when a transaction in the month pays it:
 * recurringId first, then same category and same amount.
 * Each transaction pays at most one occurrence.
 */
export function resolveBillOccurrences(input: {
  bills: BillSchedule[];
  transactions: BillPaymentTx[];
  monthFrom: string;
  monthTo: string;
  today: string;
}): {
  rows: ResolvedBillOccurrence[];
  usedTransactionIds: number[];
} {
  const slots: OccurrenceSlot[] = [];
  for (const bill of input.bills) {
    for (const dueDate of scheduledOccurrencesInMonth(
      bill.nextDate,
      bill.cycle,
      input.monthFrom,
      input.monthTo,
    )) {
      slots.push({
        bill,
        dueDate,
        beforeNext: false,
        transactionId: null,
        paidDate: null,
      });
    }
    for (const dueDate of priorOccurrencesInMonth(
      bill.nextDate,
      bill.cycle,
      input.monthFrom,
      input.monthTo,
    )) {
      slots.push({
        bill,
        dueDate,
        beforeNext: true,
        transactionId: null,
        paidDate: null,
      });
    }
  }

  const billIds = new Set(input.bills.map((bill) => bill.id));
  const used = new Set<number>();
  for (const tx of input.transactions) {
    if (tx.recurringId != null && billIds.has(tx.recurringId)) {
      used.add(tx.id);
    }
  }

  const linked = input.transactions
    .filter((tx) => tx.recurringId != null && billIds.has(tx.recurringId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const tx of linked) {
    const open = slots.filter(
      (slot) =>
        slot.bill.id === tx.recurringId && slot.transactionId == null,
    );
    const slot = closestSlot(open, tx.date);
    if (!slot) continue;
    slot.transactionId = tx.id;
    slot.paidDate = tx.date;
  }

  const fallbacks = input.transactions
    .filter((tx) => tx.recurringId == null && !used.has(tx.id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const tx of fallbacks) {
    const open = slots.filter(
      (slot) =>
        slot.transactionId == null &&
        slot.bill.categoryId != null &&
        slot.bill.categoryId === tx.categoryId &&
        amountsMatch(slot.bill, tx),
    );
    const slot = closestSlot(open, tx.date);
    if (!slot) continue;
    slot.transactionId = tx.id;
    slot.paidDate = tx.date;
    used.add(tx.id);
  }

  const rows: ResolvedBillOccurrence[] = [];
  for (const slot of slots) {
    if (slot.beforeNext && slot.transactionId == null) continue;
    const paid = slot.transactionId != null;
    rows.push({
      recurringId: slot.bill.id,
      name: slot.bill.name,
      dueDate: slot.dueDate,
      amountCents: slot.bill.amountCents,
      amountUsdCents: slot.bill.amountUsdCents,
      currency: slot.bill.currency,
      status: planItemStatus({
        paid,
        dueDate: slot.dueDate,
        today: input.today,
      }),
      paidDate: slot.paidDate,
      transactionId: slot.transactionId,
    });
  }
  rows.sort(
    (a, b) =>
      a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name),
  );

  return {
    rows,
    usedTransactionIds: [...used].sort((a, b) => a - b),
  };
}

/** Move nextDate back to the undone occurrence when the pointer has already advanced past it. */
export function nextDateAfterUndo(
  currentNextDate: string,
  occurrenceDueDate: string,
): string {
  if (currentNextDate > occurrenceDueDate) return occurrenceDueDate;
  return currentNextDate;
}

/** Budget-category spend, skipping transactions already counted as bill payments. */
export function sumBudgetSpendUsdCents(
  expenses: ReadonlyArray<{
    id: number;
    categoryId: number | null;
    amountUsdCents: number;
  }>,
  budgetCategoryIds: ReadonlySet<number>,
  excludedTransactionIds: ReadonlySet<number>,
): Map<number, number> {
  const spent = new Map<number, number>();
  for (const tx of expenses) {
    if (tx.categoryId == null) continue;
    if (!budgetCategoryIds.has(tx.categoryId)) continue;
    if (excludedTransactionIds.has(tx.id)) continue;
    spent.set(
      tx.categoryId,
      (spent.get(tx.categoryId) ?? 0) + Math.round(tx.amountUsdCents),
    );
  }
  return spent;
}
