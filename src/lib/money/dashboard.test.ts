import { describe, expect, it } from "vitest";

import {
  computeCategoryBudgetPercent,
  computeFixedVariableSplit,
  computeMonthKpis,
  lastNMonthKeys,
} from "./dashboard";

describe("computeMonthKpis", () => {
  it("computes net and savings rate", () => {
    expect(computeMonthKpis(100_000, 40_000)).toEqual({
      incomeUsdCents: 100_000,
      spentUsdCents: 40_000,
      netUsdCents: 60_000,
      savingsRatePercent: 60,
    });
  });

  it("returns null savings rate when income is 0", () => {
    expect(computeMonthKpis(0, 500).savingsRatePercent).toBeNull();
  });
});

describe("computeCategoryBudgetPercent", () => {
  it("returns null without a budget", () => {
    expect(computeCategoryBudgetPercent(100, null)).toBeNull();
    expect(computeCategoryBudgetPercent(100, 0)).toBeNull();
  });

  it("rounds spent vs budget", () => {
    expect(computeCategoryBudgetPercent(80, 100)).toBe(80);
    expect(computeCategoryBudgetPercent(120, 100)).toBe(120);
  });
});

describe("computeFixedVariableSplit", () => {
  it("buckets by cost type", () => {
    expect(
      computeFixedVariableSplit([
        { costType: "fixed", spentUsdCents: 100 },
        { costType: "variable", spentUsdCents: 50 },
        { costType: null, spentUsdCents: 25 },
      ]),
    ).toEqual({
      fixedUsdCents: 100,
      variableUsdCents: 50,
      uncategorizedUsdCents: 25,
    });
  });
});

describe("lastNMonthKeys", () => {
  it("returns inclusive trailing months", () => {
    expect(lastNMonthKeys("2026-03", 6)).toEqual([
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
  });
});
