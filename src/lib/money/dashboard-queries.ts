import { and, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { finCategories, finTransactions } from "@/db/schema";
import {
  excludeOpeningBalance,
  summaryTransactions,
} from "@/lib/money/opening";
import {
  currentMonthKey,
  formatMonthLabel,
  isMonthKey,
  monthEnd,
  monthStart,
} from "@/lib/dates";
import {
  computeCategoryBudgetPercent,
  computeFixedVariableSplit,
  computeMonthKpis,
  lastNMonthKeys,
  type CategorySpendRow,
  type FixedVariableSplit,
  type MonthKpis,
  type TrendPoint,
} from "@/lib/money/dashboard";
import {
  listLeftToSpend,
  type LeftToSpendRow,
} from "@/lib/money/budget-alerts";
import { convertAmountToUsdCents } from "@/lib/money/fx";
import { listFinGoals } from "@/lib/money/goal-queries";
import { sumLoanPaymentsUsdCents } from "@/lib/money/loan-spending";
import { getOrCreateFinSettings } from "@/lib/money/queries";
import {
  computeMoneyRightNow,
  type MoneyRightNow,
} from "@/lib/money/right-now";
import { listFinLoans } from "@/lib/money/loan-queries";
import {
  listUpcomingRecurring,
  type FinRecurringRow,
} from "@/lib/money/recurring-queries";
import type { FinGoalRow } from "@/lib/money/goal-queries";
import type { FinLoanRow } from "@/lib/money/loan-queries";
import {
  listCreditCards,
  type CreditCardsDashboard,
} from "@/lib/money/card-queries";
import {
  getMonthPlan,
  type MonthPlanData,
} from "@/lib/money/plan-queries";
import {
  listCategoriesRecentFirst,
  listFinAccounts,
  type FinAccountOption,
  type FinCategoryOption,
} from "@/lib/money/transaction-queries";

export type MoneyDashboardData = {
  month: string;
  kpis: MonthKpis;
  categories: CategorySpendRow[];
  fixedVariable: FixedVariableSplit;
  /** Cash, cards owed, and real money right now. */
  rightNow: MoneyRightNow;
  leftToSpend: {
    rows: LeftToSpendRow[];
    nonFixedLeftUsdCents: number;
    daysLeft: number;
  };
  cards: CreditCardsDashboard;
  plan: MonthPlanData;
  upcoming: FinRecurringRow[];
  loans: FinLoanRow[];
  goals: FinGoalRow[];
  trend: TrendPoint[];
  accounts: FinAccountOption[];
  expenseCategories: FinCategoryOption[];
  incomeCategories: FinCategoryOption[];
};

async function sumKindUsd(
  kind: "income" | "expense",
  from: string,
  to: string,
): Promise<number> {
  const [agg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        summaryTransactions(kind),
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    );
  return Math.round(Number(agg?.total ?? 0));
}

async function categorySpendingForMonth(
  month: string,
): Promise<CategorySpendRow[]> {
  const from = monthStart(month);
  const to = monthEnd(month);

  const categories = await db
    .select({
      id: finCategories.id,
      name: finCategories.name,
      costType: finCategories.costType,
      monthlyBudgetCents: finCategories.monthlyBudgetCents,
    })
    .from(finCategories)
    .where(
      and(
        eq(finCategories.kind, "expense"),
        eq(finCategories.archived, false),
      ),
    );

  const spentRows = await db
    .select({
      categoryId: finTransactions.categoryId,
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        excludeOpeningBalance,
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    )
    .groupBy(finTransactions.categoryId);

  const spentById = new Map<number, number>();
  for (const row of spentRows) {
    if (row.categoryId == null) continue;
    spentById.set(row.categoryId, Math.round(Number(row.total)));
  }

  const result: CategorySpendRow[] = [];
  for (const cat of categories) {
    const spentUsdCents = spentById.get(cat.id) ?? 0;
    const budgetUsdCents = cat.monthlyBudgetCents;
    if (spentUsdCents === 0 && (budgetUsdCents == null || budgetUsdCents <= 0)) {
      continue;
    }
    result.push({
      categoryId: cat.id,
      name: cat.name,
      costType:
        cat.costType === "fixed" || cat.costType === "variable"
          ? cat.costType
          : null,
      spentUsdCents,
      budgetUsdCents: budgetUsdCents ?? null,
      budgetPercent: computeCategoryBudgetPercent(
        spentUsdCents,
        budgetUsdCents,
      ),
    });
  }

  result.sort((a, b) => b.spentUsdCents - a.spentUsdCents);
  return result;
}

async function sixMonthTrend(endMonth: string): Promise<TrendPoint[]> {
  const keys = lastNMonthKeys(endMonth, 6);
  const points: TrendPoint[] = [];
  for (const month of keys) {
    const from = monthStart(month);
    const to = monthEnd(month);
    const [incomeUsdCents, spentUsdCents] = await Promise.all([
      sumKindUsd("income", from, to),
      sumKindUsd("expense", from, to),
    ]);
    points.push({
      month,
      label: formatMonthLabel(month).replace(/ \d{4}$/, ""),
      incomeUsdCents,
      spentUsdCents,
    });
  }
  return points;
}

export async function getMoneyDashboard(
  monthParam?: string,
): Promise<MoneyDashboardData> {
  const month =
    monthParam && isMonthKey(monthParam) ? monthParam : currentMonthKey();

  const from = monthStart(month);
  const to = monthEnd(month);

  const [
    incomeUsdCents,
    spentUsdCents,
    categories,
    leftToSpend,
    cards,
    plan,
    upcoming,
    loans,
    goals,
    trend,
    accounts,
    expenseCategories,
    incomeCategories,
    loanPaymentsUsdCents,
    settings,
  ] = await Promise.all([
    sumKindUsd("income", from, to),
    sumKindUsd("expense", from, to),
    categorySpendingForMonth(month),
    listLeftToSpend(month),
    listCreditCards(),
    getMonthPlan(month),
    listUpcomingRecurring(14),
    listFinLoans({ activeOnly: true }),
    listFinGoals({ activeOnly: true }),
    sixMonthTrend(month),
    listFinAccounts(),
    listCategoriesRecentFirst("expense"),
    listCategoriesRecentFirst("income"),
    sumLoanPaymentsUsdCents(from, to),
    getOrCreateFinSettings(),
  ]);

  const rightNow = computeMoneyRightNow({
    cashAccounts: plan.cashAccounts,
    cards: cards.cards.map((card) => ({
      id: card.id,
      name: card.name,
      owedUsdCents: convertAmountToUsdCents(
        card.balanceOwedCents,
        card.currency,
        settings.rates,
      ),
    })),
    stillDueUsdCents: plan.totals.stillDueUsdCents,
  });

  return {
    month,
    kpis: computeMonthKpis(incomeUsdCents, spentUsdCents),
    categories,
    // Loan payments are spending with no category: a fixed cost.
    fixedVariable: computeFixedVariableSplit([
      ...categories,
      { costType: "fixed", spentUsdCents: loanPaymentsUsdCents },
    ]),
    rightNow,
    leftToSpend,
    cards,
    plan,
    upcoming,
    loans,
    goals,
    trend,
    accounts,
    expenseCategories,
    incomeCategories,
  };
}
