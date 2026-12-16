import { and, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { finCategories, finTransactions } from "@/db/schema";
import { isMonthKey, monthEnd, monthStart } from "@/lib/dates";
import { excludeOpeningBalance } from "@/lib/money/opening";
import {
  computeFixedVariableSplit,
  computeMonthKpis,
} from "@/lib/money/dashboard";

export type MonthlyMoneyReport = {
  monthKey: string;
  incomeUsdCents: number;
  spentUsdCents: number;
  netUsdCents: number;
  savingsRatePercent: number | null;
  fixedUsdCents: number;
  variableUsdCents: number;
  topCategories: Array<{
    name: string;
    spentUsdCents: number;
    budgetUsdCents: number | null;
  }>;
};

export async function getMonthlyMoneyReport(
  monthKey: string,
): Promise<MonthlyMoneyReport> {
  if (!isMonthKey(monthKey)) {
    throw new Error(`Invalid month key: ${monthKey}`);
  }

  const from = monthStart(monthKey);
  const to = monthEnd(monthKey);

  const [incomeAgg] = await db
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

  const [spentAgg] = await db
    .select({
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
    );

  const incomeUsdCents = Math.round(Number(incomeAgg?.total ?? 0));
  const spentUsdCents = Math.round(Number(spentAgg?.total ?? 0));
  const kpis = computeMonthKpis(incomeUsdCents, spentUsdCents);

  const byCat = await db
    .select({
      name: finCategories.name,
      costType: finCategories.costType,
      budget: finCategories.monthlyBudgetCents,
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .innerJoin(
      finCategories,
      eq(finTransactions.categoryId, finCategories.id),
    )
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        excludeOpeningBalance,
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    )
    .groupBy(
      finCategories.id,
      finCategories.name,
      finCategories.costType,
      finCategories.monthlyBudgetCents,
    )
    .orderBy(sql`sum(${finTransactions.amountUsdCents}) desc`);

  const split = computeFixedVariableSplit(
    byCat.map((row) => ({
      costType: row.costType,
      spentUsdCents: Math.round(Number(row.total)),
    })),
  );

  return {
    monthKey,
    incomeUsdCents: kpis.incomeUsdCents,
    spentUsdCents: kpis.spentUsdCents,
    netUsdCents: kpis.netUsdCents,
    savingsRatePercent: kpis.savingsRatePercent,
    fixedUsdCents: split.fixedUsdCents,
    variableUsdCents: split.variableUsdCents,
    topCategories: byCat.slice(0, 5).map((row) => ({
      name: row.name,
      spentUsdCents: Math.round(Number(row.total)),
      budgetUsdCents: row.budget,
    })),
  };
}
