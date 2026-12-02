import { describe, expect, it } from "vitest";

import {
  finAddLoanPaymentSchema,
  finAddTransactionSchema,
  finListRecurringSchema,
  finListTransactionsSchema,
  finMonthSummarySchema,
  finSetBudgetSchema,
} from "./finance-schemas";

describe("fin_month_summary schema", () => {
  it("accepts empty and YYYY-MM", () => {
    expect(finMonthSummarySchema.safeParse({}).success).toBe(true);
    expect(finMonthSummarySchema.safeParse({ month: "2026-11" }).success).toBe(
      true,
    );
    expect(finMonthSummarySchema.safeParse({ month: "2026-11-01" }).success).toBe(
      false,
    );
  });
});

describe("fin_list_transactions schema", () => {
  it("defaults kind and limit", () => {
    const parsed = finListTransactionsSchema.parse({});
    expect(parsed.kind).toBe("all");
    expect(parsed.limit).toBe(50);
  });

  it("rejects limit over 200", () => {
    expect(
      finListTransactionsSchema.safeParse({ limit: 201 }).success,
    ).toBe(false);
  });
});

describe("fin_add_transaction schema", () => {
  it("coerces amount and requires categoryName", () => {
    const parsed = finAddTransactionSchema.safeParse({
      kind: "expense",
      amount: "25.50",
      categoryName: "Groceries",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.amount).toBe(2550);
    expect(parsed.data.currency).toBe("USD");
  });

  it("rejects missing category", () => {
    expect(
      finAddTransactionSchema.safeParse({
        kind: "expense",
        amount: 10,
      }).success,
    ).toBe(false);
  });
});

describe("fin_list_recurring / loan payment / budget schemas", () => {
  it("defaults activeOnly", () => {
    expect(finListRecurringSchema.parse({}).activeOnly).toBe(true);
  });

  it("requires loanName and amount", () => {
    expect(
      finAddLoanPaymentSchema.safeParse({
        loanName: "Car",
        amount: "100",
      }).success,
    ).toBe(true);
    expect(finAddLoanPaymentSchema.safeParse({ amount: "100" }).success).toBe(
      false,
    );
  });

  it("requires categoryName and monthlyBudget", () => {
    const parsed = finSetBudgetSchema.safeParse({
      categoryName: "Groceries",
      monthlyBudget: "400",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.monthlyBudget).toBe(40000);
  });
});
