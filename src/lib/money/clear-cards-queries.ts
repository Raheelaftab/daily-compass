import { and, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { finRecurring, finTransactions } from "@/db/schema";
import { addMonths, monthEnd, monthStart } from "@/lib/dates";
import {
  buildCardPaymentRows,
  computeClearCardsMath,
  computeNextMonthPreview,
  isLoanPaidEarly,
  nextMonthCardPaymentUsdCents,
  sumCardPaymentsLeft,
  sumExpectedIncomeUsdCents,
  sumLivingMoneyLeft,
  type CardPaymentRow,
  type ClearCardsMath,
  type NextMonthLine,
  type NextMonthPreview,
} from "@/lib/money/clear-cards";
import {
  listExpectedIncome,
  type ExpectedIncomeRow,
} from "@/lib/money/expected-income-queries";
import { convertAmountToUsdCents } from "@/lib/money/fx";
import type { MonthPlanData } from "@/lib/money/plan-queries";
import { resolveBillOccurrences } from "@/lib/money/plan";
import { getOrCreateFinSettings } from "@/lib/money/queries";
import type { RecurringCycle } from "@/lib/money/recurring";

export type ClearCardsData = {
  month: string;
  nextMonth: string;
  cardPayments: {
    rows: CardPaymentRow[];
    amountUsdCents: number;
    paidUsdCents: number;
    leftUsdCents: number;
  };
  math: ClearCardsMath;
  /** Unpaid bills and loan payments this month (the "bills still due" line). */
  billsStillDue: Array<{ name: string; dueDate: string; amountUsdCents: number }>;
  /** Expected paychecks dated this month or next month. */
  expectedIncome: ExpectedIncomeRow[];
  nextMonthPreview: NextMonthPreview;
};

/**
 * Everything the "Clear the cards" box needs, built from the month plan plus
 * expected paychecks, next month's bills and loan payments already made.
 */
export async function getClearCards(plan: MonthPlanData): Promise<ClearCardsData> {
  const month = plan.month;
  const nextMonth = addMonths(month, 1);
  const from = monthStart(month);
  const to = monthEnd(month);
  const nextFrom = monthStart(nextMonth);
  const nextTo = monthEnd(nextMonth);

  const [settings, expectedIncome, billRows, loanPaymentRows] =
    await Promise.all([
      getOrCreateFinSettings(),
      listExpectedIncome(from, nextTo),
      db
        .select({
          id: finRecurring.id,
          name: finRecurring.name,
          cycle: finRecurring.cycle,
          nextDate: finRecurring.nextDate,
          categoryId: finRecurring.categoryId,
          amountCents: finRecurring.amountCents,
          currency: finRecurring.currency,
        })
        .from(finRecurring)
        .where(
          and(eq(finRecurring.active, true), eq(finRecurring.kind, "expense")),
        ),
      db
        .select({
          loanId: finTransactions.loanId,
          date: finTransactions.date,
        })
        .from(finTransactions)
        .where(
          and(
            eq(finTransactions.kind, "loan_payment"),
            gte(finTransactions.date, from),
            lte(finTransactions.date, nextTo),
            sql`${finTransactions.loanId} is not null`,
          ),
        ),
    ]);

  // 1. Card payments this month.
  const rows = buildCardPaymentRows(
    plan.cards.map((card) => ({
      id: card.id,
      name: card.name,
      last4: card.last4,
      payInFull: card.payInFull,
      balanceOwedUsdCents: card.balanceOwedUsdCents,
      paidThisMonthUsdCents: card.paidUsdCents,
      paymentUsdCents: card.monthlyPaymentUsdCents,
      dueThisMonth: card.dueThisMonth,
      dueDate: card.dueDate,
    })),
  );
  const cardPaymentsLeftUsdCents = sumCardPaymentsLeft(rows);

  // 2. The money math.
  const isUnpaid = (status: string) => status === "due" || status === "overdue";
  const billsStillDue = [...plan.bills, ...plan.loans]
    .filter((item) => isUnpaid(item.status))
    .map((item) => ({
      name: item.name,
      dueDate: item.dueDate,
      amountUsdCents: item.amountUsdCents,
    }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const billsStillDueUsdCents = billsStillDue.reduce(
    (sum, item) => sum + item.amountUsdCents,
    0,
  );
  // Expected pay for the whole month still counts until marked received.
  const incomeStillExpectedUsdCents = sumExpectedIncomeUsdCents(
    expectedIncome,
    from,
    to,
  );
  const math = computeClearCardsMath({
    cashUsdCents: plan.totals.cashUsdCents,
    cardPaymentsLeftUsdCents,
    billsStillDueUsdCents,
    livingMoneyLeftUsdCents: sumLivingMoneyLeft(plan.budgets),
    incomeStillExpectedUsdCents,
  });

  // 4. Next month preview.
  const bills: NextMonthLine[] = resolveBillOccurrences({
    bills: billRows.map((row) => ({
      id: row.id,
      name: row.name,
      cycle: row.cycle as RecurringCycle,
      nextDate: row.nextDate,
      categoryId: row.categoryId,
      amountCents: row.amountCents,
      amountUsdCents: convertAmountToUsdCents(
        row.amountCents,
        row.currency,
        settings.rates,
      ),
      currency: row.currency,
    })),
    transactions: [],
    monthFrom: nextFrom,
    monthTo: nextTo,
    today: plan.today,
  }).rows.map((row) => ({
    name: row.name,
    amountUsdCents: row.amountUsdCents,
  }));

  const installments: NextMonthLine[] = plan.cards
    .map((card) => ({
      name: card.name,
      amountUsdCents: nextMonthCardPaymentUsdCents({
        payInFull: card.payInFull,
        paymentUsdCents: card.monthlyPaymentUsdCents,
        nextPaymentDueDate: card.nextPaymentDueDate,
        nextMonthEnd: nextTo,
      }),
    }))
    .filter((line) => line.amountUsdCents > 0);

  const paymentsByLoan = new Map<number, { current: number; next: number }>();
  for (const row of loanPaymentRows) {
    if (row.loanId == null) continue;
    const counts = paymentsByLoan.get(row.loanId) ?? { current: 0, next: 0 };
    if (row.date >= nextFrom) counts.next += 1;
    else counts.current += 1;
    paymentsByLoan.set(row.loanId, counts);
  }
  const loans: NextMonthLine[] = plan.loans.map((loan) => {
    const counts = paymentsByLoan.get(loan.loanId) ?? { current: 0, next: 0 };
    const paidEarly = isLoanPaidEarly({
      paymentsThisMonth: counts.current,
      paymentsNextMonth: counts.next,
    });
    return {
      name: loan.name,
      amountUsdCents: paidEarly ? 0 : loan.amountUsdCents,
      paidEarly,
    };
  });

  // Category budgets are monthly and not stored per month, so next month uses
  // the same budgets as this month.
  const budgetsUsdCents = plan.budgets.reduce(
    (sum, row) => sum + row.budgetUsdCents,
    0,
  );

  const nextMonthPreview = computeNextMonthPreview({
    month: nextMonth,
    startUsdCents: math.resultUsdCents,
    expectedIncomeUsdCents: sumExpectedIncomeUsdCents(
      expectedIncome,
      nextFrom,
      nextTo,
    ),
    bills,
    installments,
    loans,
    budgetsUsdCents,
  });

  return {
    month,
    nextMonth,
    cardPayments: {
      rows,
      amountUsdCents: rows.reduce((sum, row) => sum + row.amountUsdCents, 0),
      paidUsdCents: rows.reduce((sum, row) => sum + row.paidUsdCents, 0),
      leftUsdCents: cardPaymentsLeftUsdCents,
    },
    math,
    billsStillDue,
    expectedIncome,
    nextMonthPreview,
  };
}
