/** Pure helpers for the money dashboard (unit-tested). */

export type MonthKpis = {
  incomeUsdCents: number;
  spentUsdCents: number;
  netUsdCents: number;
  savingsRatePercent: number | null;
};

export function computeMonthKpis(
  incomeUsdCents: number,
  spentUsdCents: number,
): MonthKpis {
  const income = Math.round(incomeUsdCents);
  const spent = Math.round(spentUsdCents);
  const net = income - spent;
  const savingsRatePercent =
    income > 0 ? Math.round((net / income) * 100) : null;
  return {
    incomeUsdCents: income,
    spentUsdCents: spent,
    netUsdCents: net,
    savingsRatePercent,
  };
}

export type CategorySpendRow = {
  categoryId: number;
  name: string;
  costType: "fixed" | "variable" | null;
  spentUsdCents: number;
  budgetUsdCents: number | null;
  /** Spent / budget * 100; null when no budget. */
  budgetPercent: number | null;
};

export function computeCategoryBudgetPercent(
  spentUsdCents: number,
  budgetUsdCents: number | null | undefined,
): number | null {
  if (budgetUsdCents == null || budgetUsdCents <= 0) return null;
  return Math.round((spentUsdCents / budgetUsdCents) * 100);
}

export type FixedVariableSplit = {
  fixedUsdCents: number;
  variableUsdCents: number;
  uncategorizedUsdCents: number;
};

export function computeFixedVariableSplit(
  rows: Array<{ costType: string | null; spentUsdCents: number }>,
): FixedVariableSplit {
  let fixedUsdCents = 0;
  let variableUsdCents = 0;
  let uncategorizedUsdCents = 0;
  for (const row of rows) {
    const amount = Math.round(row.spentUsdCents);
    if (row.costType === "fixed") fixedUsdCents += amount;
    else if (row.costType === "variable") variableUsdCents += amount;
    else uncategorizedUsdCents += amount;
  }
  return { fixedUsdCents, variableUsdCents, uncategorizedUsdCents };
}

export type TrendPoint = {
  month: string;
  label: string;
  incomeUsdCents: number;
  spentUsdCents: number;
};

/** Build the last `count` month keys ending at `endMonth` (inclusive). */
export function lastNMonthKeys(endMonth: string, count: number): string[] {
  const [y, m] = endMonth.split("-").map(Number);
  const keys: string[] = [];
  let year = y;
  let month = m;
  for (let i = 0; i < count; i++) {
    keys.unshift(`${year}-${String(month).padStart(2, "0")}`);
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return keys;
}
