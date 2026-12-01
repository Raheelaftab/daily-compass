import { describe, expect, it } from "vitest";

import {
  averageMonthlyLoanPaymentCents,
  computeAccountBalanceCents,
  computeGoalProgress,
  computeGoalProgressPercent,
  computeLoanRemainingCents,
  projectLoanPayoffMonth,
} from "./derived";

describe("computeAccountBalanceCents", () => {
  it("applies income, expense, transfers, loan and goal movements", () => {
    const balance = computeAccountBalanceCents(
      10_000,
      [
        { kind: "income", amountCents: 5_000, accountId: 1, toAccountId: null },
        { kind: "expense", amountCents: 2_000, accountId: 1, toAccountId: null },
        {
          kind: "transfer",
          amountCents: 1_000,
          accountId: 1,
          toAccountId: 2,
        },
        {
          kind: "transfer",
          amountCents: 500,
          accountId: 3,
          toAccountId: 1,
        },
        {
          kind: "loan_payment",
          amountCents: 300,
          accountId: 1,
          toAccountId: null,
        },
        {
          kind: "goal_contribution",
          amountCents: 200,
          accountId: 1,
          toAccountId: null,
        },
      ],
      1,
    );
    // 10000 + 5000 - 2000 - 1000 + 500 - 300 - 200 = 12000
    expect(balance).toBe(12_000);
  });
});

describe("loan remaining + payoff projection", () => {
  it("computes remaining principal after payments", () => {
    expect(computeLoanRemainingCents(100_000, [10_000, 15_000])).toBe(75_000);
    expect(computeLoanRemainingCents(1000, [2000])).toBe(0);
  });

  it("averages the last 3 months and falls back to planned payment", () => {
    expect(
      averageMonthlyLoanPaymentCents({
        asOfMonth: "2026-11",
        paymentsByMonth: [
          { month: "2026-09", totalCents: 30_000 },
          { month: "2026-10", totalCents: 30_000 },
          { month: "2026-11", totalCents: 30_000 },
        ],
        plannedMonthlyPaymentCents: 10_000,
      }),
    ).toBe(30_000);

    expect(
      averageMonthlyLoanPaymentCents({
        asOfMonth: "2026-11",
        paymentsByMonth: [],
        plannedMonthlyPaymentCents: 25_000,
      }),
    ).toBe(25_000);

    expect(
      averageMonthlyLoanPaymentCents({
        asOfMonth: "2026-11",
        paymentsByMonth: [],
        plannedMonthlyPaymentCents: null,
      }),
    ).toBeNull();
  });

  it("projects the payoff month from remaining ÷ monthly payment", () => {
    expect(
      projectLoanPayoffMonth({
        remainingCents: 0,
        paymentsByMonth: [],
        plannedMonthlyPaymentCents: 10_000,
        asOfDate: "2026-11-30",
      }),
    ).toBe("2026-11");

    expect(
      projectLoanPayoffMonth({
        remainingCents: 90_000,
        paymentsByMonth: [
          { month: "2026-09", totalCents: 30_000 },
          { month: "2026-10", totalCents: 30_000 },
          { month: "2026-11", totalCents: 30_000 },
        ],
        plannedMonthlyPaymentCents: null,
        asOfDate: "2026-11-30",
      }),
    ).toBe("2027-02");

    expect(
      projectLoanPayoffMonth({
        remainingCents: 50_000,
        paymentsByMonth: [],
        plannedMonthlyPaymentCents: null,
        asOfDate: "2026-11-30",
      }),
    ).toBeNull();
  });
});

describe("goal progress", () => {
  it("returns a 0..1 ratio and percent", () => {
    expect(computeGoalProgress(25000, 100000)).toBe(0.25);
    expect(computeGoalProgressPercent(25000, 100000)).toBe(25);
    expect(computeGoalProgress(150000, 100000)).toBe(1);
    expect(computeGoalProgress(10, 0)).toBe(0);
  });
});
