import { describe, expect, it } from "vitest";

import {
  daysLeftInMonth,
  formatBudgetAlert100,
  formatBudgetAlert80,
} from "./budget-alerts";

describe("formatBudgetAlert80", () => {
  it("formats spent, left, and daily allowance", () => {
    expect(
      formatBudgetAlert80({
        categoryName: "Eating out",
        spentUsdCents: 16_000,
        budgetUsdCents: 20_000,
        daysLeft: 12,
      }),
    ).toBe(
      "⚠️ Eating out: $160.00 of $200.00 — $40.00 left for 12 days ($3.00/day)",
    );
  });
});

describe("formatBudgetAlert100", () => {
  it("formats over-budget amount", () => {
    expect(
      formatBudgetAlert100({
        categoryName: "Eating out",
        spentUsdCents: 22_000,
        budgetUsdCents: 20_000,
      }),
    ).toBe(
      "🛑 Eating out is over budget by $20.00 — stop spending here this month.",
    );
  });
});

describe("daysLeftInMonth", () => {
  it("counts inclusive days through month end", () => {
    expect(daysLeftInMonth("2026-11-19", "2026-11")).toBe(12);
    expect(daysLeftInMonth("2026-11-30", "2026-11")).toBe(1);
  });
});
