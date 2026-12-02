import { describe, expect, it } from "vitest";

import {
  computePlanTotals,
  dueDateInMonth,
  planItemStatus,
  planStatusSortKey,
} from "./plan";

describe("planItemStatus", () => {
  it("marks paid, due, and overdue", () => {
    expect(
      planItemStatus({ paid: true, dueDate: "2026-03-01", today: "2026-03-10" }),
    ).toBe("paid");
    expect(
      planItemStatus({
        paid: false,
        dueDate: "2026-03-15",
        today: "2026-03-10",
      }),
    ).toBe("due");
    expect(
      planItemStatus({
        paid: false,
        dueDate: "2026-03-05",
        today: "2026-03-10",
      }),
    ).toBe("overdue");
  });
});

describe("dueDateInMonth + sort", () => {
  it("clamps day 31 in February", () => {
    expect(dueDateInMonth("2026-02", 31)).toBe("2026-02-28");
  });

  it("sorts overdue first", () => {
    expect(planStatusSortKey("overdue")).toBeLessThan(planStatusSortKey("due"));
    expect(planStatusSortKey("due")).toBeLessThan(planStatusSortKey("paid"));
  });
});

describe("computePlanTotals", () => {
  it("sums expected, paid/spent, remaining, and left to save", () => {
    const totals = computePlanTotals({
      billExpectedUsdCents: 100_00,
      billPaidUsdCents: 50_00,
      cardExpectedUsdCents: 30_00,
      cardPaidUsdCents: 30_00,
      loanExpectedUsdCents: 200_00,
      loanPaidUsdCents: 0,
      budgetExpectedUsdCents: 400_00,
      budgetSpentUsdCents: 100_00,
      incomeUsdCents: 1_000_00,
    });
    expect(totals.expectedUsdCents).toBe(730_00);
    expect(totals.paidOrSpentUsdCents).toBe(180_00);
    expect(totals.remainingUsdCents).toBe(550_00);
    expect(totals.leftToSaveUsdCents).toBe(270_00);
  });

  it("omits left to save when no income", () => {
    const totals = computePlanTotals({
      billExpectedUsdCents: 10_00,
      billPaidUsdCents: 0,
      cardExpectedUsdCents: 0,
      cardPaidUsdCents: 0,
      loanExpectedUsdCents: 0,
      loanPaidUsdCents: 0,
      budgetExpectedUsdCents: 0,
      budgetSpentUsdCents: 0,
      incomeUsdCents: 0,
    });
    expect(totals.leftToSaveUsdCents).toBeNull();
  });
});
