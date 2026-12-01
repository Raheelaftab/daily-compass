import { describe, expect, it } from "vitest";

import {
  createFinGoalContributionSchema,
  createFinGoalSchema,
  createFinLoanPaymentSchema,
  createFinLoanSchema,
  createFinRecurringSchema,
  createFinTransactionSchema,
  deleteFinTransactionSchema,
  finRecurringIdSchema,
  updateFinTransactionSchema,
} from "@/lib/validators";

/**
 * Action-boundary tests: the Server Actions reject anything these schemas reject
 * before touching the DB (requireSession + safeParse).
 */
describe("finance action input contracts", () => {
  it("create action accepts quick-add expense payloads", () => {
    const parsed = createFinTransactionSchema.safeParse({
      date: "2026-11-30",
      kind: "expense",
      amount: "42.15",
      currency: "USD",
      accountId: "1",
      categoryId: "4",
      note: "groceries",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data).toMatchObject({
      kind: "expense",
      amount: 4215,
      accountId: 1,
      categoryId: 4,
      note: "groceries",
    });
  });

  it("update action requires id plus editable fields", () => {
    const parsed = updateFinTransactionSchema.safeParse({
      id: "12",
      date: "2026-11-29",
      kind: "income",
      amount: 50,
      accountId: 2,
      categoryId: 1,
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.id).toBe(12);
    expect(parsed.data.amount).toBe(5000);
  });

  it("delete action only needs a positive id", () => {
    expect(deleteFinTransactionSchema.safeParse({ id: 0 }).success).toBe(false);
    expect(deleteFinTransactionSchema.safeParse({ id: 3 }).success).toBe(true);
  });

  it("recurring create accepts subscription payloads", () => {
    const parsed = createFinRecurringSchema.safeParse({
      name: "Netflix",
      type: "subscription",
      amount: "15.49",
      currency: "USD",
      cycle: "monthly",
      nextDate: "2026-12-03",
      categoryId: "5",
      accountId: "1",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.amount).toBe(1549);
    expect(parsed.data.cycle).toBe("monthly");
  });

  it("mark paid / skip only need a positive recurring id", () => {
    expect(finRecurringIdSchema.safeParse({ id: 0 }).success).toBe(false);
    expect(finRecurringIdSchema.safeParse({ id: 9 }).success).toBe(true);
  });

  it("loan create and payment schemas coerce amounts", () => {
    const loan = createFinLoanSchema.safeParse({
      name: "Car loan",
      principal: "12000",
      direction: "i_owe",
      plannedMonthlyPayment: "350",
    });
    expect(loan.success).toBe(true);
    if (loan.success) {
      expect(loan.data.principal).toBe(1_200_000);
      expect(loan.data.plannedMonthlyPayment).toBe(35000);
    }

    const payment = createFinLoanPaymentSchema.safeParse({
      loanId: "2",
      amount: "350",
      accountId: "1",
      date: "2026-12-01",
    });
    expect(payment.success).toBe(true);
    if (payment.success) expect(payment.data.amount).toBe(35000);
  });

  it("goal create and contribution schemas coerce amounts", () => {
    const goal = createFinGoalSchema.safeParse({
      name: "Emergency fund",
      target: "10000",
    });
    expect(goal.success).toBe(true);
    if (goal.success) expect(goal.data.target).toBe(1_000_000);

    const contrib = createFinGoalContributionSchema.safeParse({
      goalId: "1",
      amount: "100",
      accountId: "1",
      date: "2026-12-01",
    });
    expect(contrib.success).toBe(true);
    if (contrib.success) expect(contrib.data.amount).toBe(10000);
  });
});
