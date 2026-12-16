import { and, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  finAccounts,
  finCardInstallments,
  finCategories,
  finLoans,
  finRecurring,
  finTransactions,
} from "@/db/schema";
import {
  currentMonthKey,
  isMonthKey,
  monthEnd,
  monthStart,
  todayStr,
} from "@/lib/dates";
import {
  cardPaymentDueCents,
  isNothingPlanned,
  isPayInFullCard,
} from "@/lib/money/cards";
import { excludeOpeningBalance } from "@/lib/money/opening";
import { convertAmountToUsdCents } from "@/lib/money/fx";
import { getOrCreateFinSettings } from "@/lib/money/queries";
import { listCashAccountBalances } from "@/lib/money/cash-queries";
import type { CashAccountLine } from "@/lib/money/right-now";
import {
  computeIncomeStillExpectedUsdCents,
  computePlanTotals,
  computeStillDueUsdCents,
  dueDateInMonth,
  planItemStatus,
  planStatusSortKey,
  resolveBillOccurrences,
  resolveCardPlanStatus,
  sumBudgetSpendUsdCents,
  type PlanItemStatus,
} from "@/lib/money/plan";
import type { RecurringCycle } from "@/lib/money/recurring";
import { listCreditCards } from "@/lib/money/card-queries";

export type PlanBillRow = {
  kind: "bill";
  id: number;
  name: string;
  amountCents: number;
  amountUsdCents: number;
  currency: string;
  dueDate: string;
  status: PlanItemStatus;
  recurringId: number;
  paidDate: string | null;
  transactionId: number | null;
};

export type PlanCardRow = {
  kind: "card";
  id: number;
  name: string;
  amountCents: number;
  amountUsdCents: number;
  currency: string;
  dueDate: string;
  status: PlanItemStatus;
  accountId: number;
  last4: string | null;
  balanceOwedCents: number;
  /**
   * Still to pay this month (USD cents): 0 unless due/overdue. Pay-in-full
   * cards use their full remaining balance.
   */
  stillDueUsdCents: number;
  /** No planned/min payment and no installments: the full balance is due. */
  payInFull: boolean;
  /** Live balance owed, in USD cents. */
  balanceOwedUsdCents: number;
  /** Card payments logged this month (USD cents). */
  paidUsdCents: number;
  /** Monthly payment (planned/min + installments), 0 for pay-in-full cards. */
  monthlyPaymentUsdCents: number;
  nextPaymentDueDate: string | null;
  /** A payment falls due this month, or was already paid this month. */
  dueThisMonth: boolean;
};

export type PlanLoanRow = {
  kind: "loan";
  id: number;
  name: string;
  amountCents: number;
  amountUsdCents: number;
  currency: string;
  dueDate: string;
  status: PlanItemStatus;
  loanId: number;
};

export type PlanBudgetRow = {
  categoryId: number;
  name: string;
  budgetUsdCents: number;
  spentUsdCents: number;
  leftUsdCents: number;
  percent: number;
};

export type PlanTimelineItem = PlanBillRow | PlanCardRow | PlanLoanRow;

export type MonthPlanData = {
  month: string;
  today: string;
  incomeUsdCents: number;
  bills: PlanBillRow[];
  cards: PlanCardRow[];
  loans: PlanLoanRow[];
  budgets: PlanBudgetRow[];
  timeline: PlanTimelineItem[];
  /** Current balance of each cash account (checking, savings, cash). */
  cashAccounts: CashAccountLine[];
  totals: {
    expectedUsdCents: number;
    paidOrSpentUsdCents: number;
    remainingUsdCents: number;
    /** Cash right now (all cash accounts). */
    cashUsdCents: number;
    /** Recurring income still to arrive this month. */
    incomeStillExpectedUsdCents: number;
    /** Unpaid bills + card payments due + loan payments. */
    stillDueUsdCents: number;
    /** Cash right now + income still expected − still due. */
    cashLeftAfterPlanUsdCents: number;
  };
};

async function sumIncomeUsd(from: string, to: string): Promise<number> {
  const [agg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "income"),
        excludeOpeningBalance,
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    );
  return Math.round(Number(agg?.total ?? 0));
}

export async function getMonthPlan(
  monthParam?: string,
  today: string = todayStr(),
): Promise<MonthPlanData> {
  const month =
    monthParam && isMonthKey(monthParam) ? monthParam : currentMonthKey();
  const from = monthStart(month);
  const to = monthEnd(month);
  const settings = await getOrCreateFinSettings();

  const [
    incomeUsdCents,
    recurringRows,
    expenseRows,
    cardAccounts,
    cardTransfers,
    loanRows,
    loanPayments,
    budgetCategories,
  ] = await Promise.all([
    sumIncomeUsd(from, to),
    db
      .select({
        id: finRecurring.id,
        name: finRecurring.name,
        type: finRecurring.type,
        kind: finRecurring.kind,
        amountCents: finRecurring.amountCents,
        currency: finRecurring.currency,
        nextDate: finRecurring.nextDate,
        categoryId: finRecurring.categoryId,
        cycle: finRecurring.cycle,
        active: finRecurring.active,
      })
      .from(finRecurring)
      .where(
        and(eq(finRecurring.active, true), eq(finRecurring.kind, "expense")),
      ),
    db
      .select({
        id: finTransactions.id,
        date: finTransactions.date,
        categoryId: finTransactions.categoryId,
        amountCents: finTransactions.amountCents,
        amountUsdCents: finTransactions.amountUsdCents,
        recurringId: finTransactions.recurringId,
      })
      .from(finTransactions)
      .where(
        and(
          eq(finTransactions.kind, "expense"),
          excludeOpeningBalance,
          gte(finTransactions.date, from),
          lte(finTransactions.date, to),
        ),
      ),
    db
      .select()
      .from(finAccounts)
      .where(
        and(
          eq(finAccounts.type, "credit_card"),
          eq(finAccounts.archived, false),
        ),
      ),
    db
      .select({
        toAccountId: finTransactions.toAccountId,
        amountUsdCents: finTransactions.amountUsdCents,
        date: finTransactions.date,
      })
      .from(finTransactions)
      .where(
        and(
          eq(finTransactions.kind, "transfer"),
          gte(finTransactions.date, from),
          lte(finTransactions.date, to),
          sql`${finTransactions.toAccountId} is not null`,
        ),
      ),
    db
      .select()
      .from(finLoans)
      .where(eq(finLoans.active, true)),
    db
      .select({
        loanId: finTransactions.loanId,
        amountUsdCents: finTransactions.amountUsdCents,
      })
      .from(finTransactions)
      .where(
        and(
          eq(finTransactions.kind, "loan_payment"),
          gte(finTransactions.date, from),
          lte(finTransactions.date, to),
          sql`${finTransactions.loanId} is not null`,
        ),
      ),
    db
      .select({
        id: finCategories.id,
        name: finCategories.name,
        budget: finCategories.monthlyBudgetCents,
      })
      .from(finCategories)
      .where(
        and(
          eq(finCategories.kind, "expense"),
          eq(finCategories.archived, false),
          sql`${finCategories.monthlyBudgetCents} is not null`,
        ),
      ),
  ]);

  const resolvedBills = resolveBillOccurrences({
    bills: recurringRows.map((row) => ({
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
    transactions: expenseRows.map((row) => ({
      id: row.id,
      date: row.date,
      categoryId: row.categoryId,
      amountCents: row.amountCents,
      amountUsdCents: Math.round(row.amountUsdCents),
      recurringId: row.recurringId,
    })),
    monthFrom: from,
    monthTo: to,
    today,
  });

  const bills: PlanBillRow[] = resolvedBills.rows.map((row) => ({
    kind: "bill",
    id: row.recurringId,
    name: row.name,
    amountCents: row.amountCents,
    amountUsdCents: row.amountUsdCents,
    currency: row.currency,
    dueDate: row.dueDate,
    status: row.status,
    recurringId: row.recurringId,
    paidDate: row.paidDate,
    transactionId: row.transactionId,
  }));

  const transferByCard = new Map<number, number>();
  for (const row of cardTransfers) {
    if (row.toAccountId == null) continue;
    transferByCard.set(
      row.toAccountId,
      (transferByCard.get(row.toAccountId) ?? 0) +
        Math.round(row.amountUsdCents),
    );
  }

  const installmentRows = await db
    .select({
      cardId: finCardInstallments.cardId,
      monthlyCents: finCardInstallments.monthlyCents,
    })
    .from(finCardInstallments)
    .where(eq(finCardInstallments.archived, false));
  const installmentsByCard = new Map<number, number>();
  for (const row of installmentRows) {
    installmentsByCard.set(
      row.cardId,
      (installmentsByCard.get(row.cardId) ?? 0) + row.monthlyCents,
    );
  }

  const incomeRecurringRows = await db
    .select({
      nextDate: finRecurring.nextDate,
      cycle: finRecurring.cycle,
      amountCents: finRecurring.amountCents,
      currency: finRecurring.currency,
    })
    .from(finRecurring)
    .where(
      and(eq(finRecurring.active, true), eq(finRecurring.kind, "income")),
    );
  const cashAccounts = await listCashAccountBalances(settings.rates);

  const cardBalances = await listCreditCards(today);
  const balanceById = new Map(
    cardBalances.cards.map((c) => [c.id, c.balanceOwedCents]),
  );

  const cards: PlanCardRow[] = [];
  for (const account of cardAccounts) {
    const paidThisMonthCents = transferByCard.get(account.id) ?? 0;
    const paymentInputs = {
      plannedPaymentCents: account.plannedPaymentCents,
      minPaymentCents: account.minPaymentCents,
      installmentsMonthlyCents: installmentsByCard.get(account.id) ?? 0,
    };
    const payInFull = isPayInFullCard(paymentInputs);
    const balanceOwedCents = balanceById.get(account.id) ?? 0;
    // Pay-in-full cards: due = live balance + whatever was already paid this
    // month (so a paid card still shows what it cost). Transfers are USD cents;
    // cards are USD in practice.
    const amountCents = cardPaymentDueCents({
      ...paymentInputs,
      payInFullCents: balanceOwedCents + paidThisMonthCents,
    });
    const paid = payInFull
      ? paidThisMonthCents > 0 && balanceOwedCents === 0
      : paidThisMonthCents > 0;
    const resolved = resolveCardPlanStatus({
      month,
      monthEnd: to,
      today,
      dueDay: account.dueDay,
      nextPaymentDueDate: account.nextPaymentDueDate,
      paid,
      nothingPlanned:
        isNothingPlanned(account.plannedPaymentCents) &&
        paymentInputs.installmentsMonthlyCents <= 0,
    });
    // A card with no payment due this month is shown but not counted.
    const countedAmountCents = resolved.counted ? amountCents : 0;
    const amountUsdCents = convertAmountToUsdCents(
      countedAmountCents,
      account.currency,
      settings.rates,
    );
    const dueDate = resolved.dueDate;
    const isUnpaid = resolved.status === "due" || resolved.status === "overdue";
    // Pay-in-full cards: what is still due is the full remaining balance.
    const stillDueUsdCents = isUnpaid
      ? convertAmountToUsdCents(
          payInFull ? balanceOwedCents : countedAmountCents,
          account.currency,
          settings.rates,
        )
      : 0;

    cards.push({
      kind: "card",
      id: account.id,
      name: account.name,
      amountCents: countedAmountCents,
      amountUsdCents,
      currency: account.currency,
      dueDate,
      status: resolved.status,
      accountId: account.id,
      last4: account.last4,
      balanceOwedCents,
      stillDueUsdCents,
      payInFull,
      balanceOwedUsdCents: convertAmountToUsdCents(
        balanceOwedCents,
        account.currency,
        settings.rates,
      ),
      paidUsdCents: paidThisMonthCents,
      monthlyPaymentUsdCents: payInFull
        ? 0
        : convertAmountToUsdCents(
            cardPaymentDueCents(paymentInputs),
            account.currency,
            settings.rates,
          ),
      nextPaymentDueDate: account.nextPaymentDueDate,
      dueThisMonth: resolved.counted,
    });
  }

  const paidByLoan = new Map<number, number>();
  for (const row of loanPayments) {
    if (row.loanId == null) continue;
    paidByLoan.set(
      row.loanId,
      (paidByLoan.get(row.loanId) ?? 0) + Math.round(row.amountUsdCents),
    );
  }

  const loans: PlanLoanRow[] = [];
  for (const loan of loanRows) {
    const planned = loan.plannedMonthlyPaymentCents;
    if (planned == null || planned <= 0) continue;
    const dueDate =
      loan.dueDay != null ? dueDateInMonth(month, loan.dueDay) : to;
    const paidUsd = paidByLoan.get(loan.id) ?? 0;
    const paid = paidUsd > 0;
    const amountUsdCents = convertAmountToUsdCents(
      planned,
      loan.currency,
      settings.rates,
    );
    loans.push({
      kind: "loan",
      id: loan.id,
      name: loan.name,
      amountCents: planned,
      amountUsdCents,
      currency: loan.currency,
      dueDate,
      status: planItemStatus({ paid, dueDate, today }),
      loanId: loan.id,
    });
  }

  const budgetCategoryIds = new Set(
    budgetCategories
      .filter((cat) => (cat.budget ?? 0) > 0)
      .map((cat) => cat.id),
  );
  const spentByCategory = sumBudgetSpendUsdCents(
    expenseRows.map((row) => ({
      id: row.id,
      categoryId: row.categoryId,
      amountUsdCents: Math.round(row.amountUsdCents),
    })),
    budgetCategoryIds,
    new Set(resolvedBills.usedTransactionIds),
  );

  const budgets: PlanBudgetRow[] = [];
  for (const cat of budgetCategories) {
    const budget = cat.budget ?? 0;
    if (budget <= 0) continue;
    const spent = spentByCategory.get(cat.id) ?? 0;
    budgets.push({
      categoryId: cat.id,
      name: cat.name,
      budgetUsdCents: budget,
      spentUsdCents: spent,
      leftUsdCents: budget - spent,
      percent: Math.round((spent / budget) * 100),
    });
  }
  budgets.sort((a, b) => a.name.localeCompare(b.name));

  const timeline: PlanTimelineItem[] = [...bills, ...cards, ...loans].sort(
    (a, b) => {
      const statusDiff =
        planStatusSortKey(a.status) - planStatusSortKey(b.status);
      if (statusDiff !== 0) return statusDiff;
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return a.name.localeCompare(b.name);
    },
  );

  const billExpectedUsdCents = bills.reduce((s, r) => s + r.amountUsdCents, 0);
  const billPaidUsdCents = bills
    .filter((r) => r.status === "paid")
    .reduce((s, r) => s + r.amountUsdCents, 0);
  const cardExpectedUsdCents = cards.reduce((s, r) => s + r.amountUsdCents, 0);
  const cardIds = new Set(cardAccounts.map((account) => account.id));
  const cardPaidUsdCents = cardTransfers.reduce((sum, row) => {
    if (row.toAccountId == null || !cardIds.has(row.toAccountId)) return sum;
    return sum + Math.round(row.amountUsdCents);
  }, 0);
  const loanExpectedUsdCents = loans.reduce((s, r) => s + r.amountUsdCents, 0);
  const loanPaidUsdCents = loanPayments.reduce(
    (sum, row) => sum + Math.round(row.amountUsdCents),
    0,
  );
  const budgetExpectedUsdCents = budgets.reduce(
    (s, r) => s + r.budgetUsdCents,
    0,
  );
  const budgetSpentUsdCents = budgets.reduce((s, r) => s + r.spentUsdCents, 0);

  const stillDueUsdCents = computeStillDueUsdCents({ bills, cards, loans });
  const incomeStillExpectedUsdCents = computeIncomeStillExpectedUsdCents({
    items: incomeRecurringRows.map((row) => ({
      nextDate: row.nextDate,
      cycle: row.cycle as RecurringCycle,
      amountUsdCents: convertAmountToUsdCents(
        row.amountCents,
        row.currency,
        settings.rates,
      ),
    })),
    monthFrom: from,
    monthTo: to,
    today,
  });
  const cashUsdCents = cashAccounts.reduce(
    (sum, a) => sum + a.balanceUsdCents,
    0,
  );

  return {
    month,
    today,
    incomeUsdCents,
    bills,
    cards,
    loans,
    budgets,
    timeline,
    cashAccounts,
    totals: computePlanTotals({
      billExpectedUsdCents,
      billPaidUsdCents,
      cardExpectedUsdCents,
      cardPaidUsdCents,
      loanExpectedUsdCents,
      loanPaidUsdCents,
      budgetExpectedUsdCents,
      budgetSpentUsdCents,
      cashUsdCents,
      incomeStillExpectedUsdCents,
      stillDueUsdCents,
    }),
  };
}
