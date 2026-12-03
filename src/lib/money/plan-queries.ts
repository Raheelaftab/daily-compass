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
import { cardPaymentDueCents, isPayInFullCard } from "@/lib/money/cards";
import { convertAmountToUsdCents } from "@/lib/money/fx";
import { getOrCreateFinSettings } from "@/lib/money/queries";
import {
  computePlanTotals,
  dueDateInMonth,
  planItemStatus,
  planStatusSortKey,
  type PlanItemStatus,
} from "@/lib/money/plan";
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
  totals: {
    expectedUsdCents: number;
    paidOrSpentUsdCents: number;
    remainingUsdCents: number;
    leftToSaveUsdCents: number | null;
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
    paidRecurring,
    cardAccounts,
    cardTransfers,
    loanRows,
    loanPayments,
    budgetCategories,
    categorySpend,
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
        active: finRecurring.active,
      })
      .from(finRecurring)
      .where(
        and(eq(finRecurring.active, true), eq(finRecurring.kind, "expense")),
      ),
    db
      .select({
        recurringId: finTransactions.recurringId,
        date: finTransactions.date,
        amountUsdCents: finTransactions.amountUsdCents,
      })
      .from(finTransactions)
      .where(
        and(
          gte(finTransactions.date, from),
          lte(finTransactions.date, to),
          sql`${finTransactions.recurringId} is not null`,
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
    db
      .select({
        categoryId: finTransactions.categoryId,
        total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
      })
      .from(finTransactions)
      .where(
        and(
          eq(finTransactions.kind, "expense"),
          gte(finTransactions.date, from),
          lte(finTransactions.date, to),
        ),
      )
      .groupBy(finTransactions.categoryId),
  ]);

  const paidByRecurring = new Map<
    number,
    { date: string; amountUsdCents: number }
  >();
  for (const row of paidRecurring) {
    if (row.recurringId == null) continue;
    if (!paidByRecurring.has(row.recurringId)) {
      paidByRecurring.set(row.recurringId, {
        date: row.date,
        amountUsdCents: Math.round(row.amountUsdCents),
      });
    }
  }

  const bills: PlanBillRow[] = [];
  for (const row of recurringRows) {
    const paid = paidByRecurring.get(row.id);
    const nextInMonth = row.nextDate >= from && row.nextDate <= to;
    if (!paid && !nextInMonth) continue;

    const displayDue = nextInMonth
      ? row.nextDate
      : paid
        ? paid.date
        : row.nextDate;
    const amountUsdCents = convertAmountToUsdCents(
      row.amountCents,
      row.currency,
      settings.rates,
    );
    bills.push({
      kind: "bill",
      id: row.id,
      name: row.name,
      amountCents: row.amountCents,
      amountUsdCents,
      currency: row.currency,
      dueDate: displayDue,
      status: planItemStatus({
        paid: !!paid,
        dueDate: displayDue,
        today,
      }),
      recurringId: row.id,
    });
  }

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

  const cardBalances = await listCreditCards(today);
  const balanceById = new Map(
    cardBalances.cards.map((c) => [c.id, c.balanceOwedCents]),
  );

  const cards: PlanCardRow[] = [];
  for (const account of cardAccounts) {
    const dueDate =
      account.dueDay != null ? dueDateInMonth(month, account.dueDay) : to;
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
    const amountUsdCents = convertAmountToUsdCents(
      amountCents,
      account.currency,
      settings.rates,
    );

    cards.push({
      kind: "card",
      id: account.id,
      name: account.name,
      amountCents,
      amountUsdCents,
      currency: account.currency,
      dueDate,
      status: planItemStatus({ paid, dueDate, today }),
      accountId: account.id,
      last4: account.last4,
      balanceOwedCents,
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

  const spentByCategory = new Map<number, number>();
  for (const row of categorySpend) {
    if (row.categoryId == null) continue;
    spentByCategory.set(row.categoryId, Math.round(Number(row.total)));
  }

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
  const cardPaidUsdCents = cards
    .filter((r) => r.status === "paid")
    .reduce((s, r) => s + r.amountUsdCents, 0);
  const loanExpectedUsdCents = loans.reduce((s, r) => s + r.amountUsdCents, 0);
  const loanPaidUsdCents = loans
    .filter((r) => r.status === "paid")
    .reduce((s, r) => s + r.amountUsdCents, 0);
  const budgetExpectedUsdCents = budgets.reduce(
    (s, r) => s + r.budgetUsdCents,
    0,
  );
  const budgetSpentUsdCents = budgets.reduce((s, r) => s + r.spentUsdCents, 0);

  return {
    month,
    today,
    incomeUsdCents,
    bills,
    cards,
    loans,
    budgets,
    timeline,
    totals: computePlanTotals({
      billExpectedUsdCents,
      billPaidUsdCents,
      cardExpectedUsdCents,
      cardPaidUsdCents,
      loanExpectedUsdCents,
      loanPaidUsdCents,
      budgetExpectedUsdCents,
      budgetSpentUsdCents,
      incomeUsdCents,
    }),
  };
}
