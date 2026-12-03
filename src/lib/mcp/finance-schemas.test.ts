import { describe, expect, it } from "vitest";

import {
  finAddCategorySchema,
  finAddLoanPaymentSchema,
  finAddLoanSchema,
  finAddRecurringSchema,
  finAddTransactionSchema,
  finListCategoriesSchema,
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

describe("fin_list/add category, recurring, loan schemas", () => {
  it("lists categories with defaults", () => {
    expect(finListCategoriesSchema.parse({}).kind).toBe("all");
  });

  it("adds category and recurring payloads", () => {
    expect(
      finAddCategorySchema.safeParse({
        name: "Mobile",
        kind: "expense",
        costType: "fixed",
      }).success,
    ).toBe(true);

    const recurring = finAddRecurringSchema.safeParse({
      name: "Netflix",
      type: "subscription",
      amount: "15.49",
      cycle: "monthly",
      nextDate: "2026-12-03",
      categoryName: "Subscriptions",
    });
    expect(recurring.success).toBe(true);
    if (recurring.success) expect(recurring.data.amount).toBe(1549);
  });

  it("adds loan payloads", () => {
    const loan = finAddLoanSchema.safeParse({
      name: "Car loan",
      lender: "Bank",
      principal: "12000",
      plannedMonthlyPayment: "350",
    });
    expect(loan.success).toBe(true);
    if (loan.success) {
      expect(loan.data.principal).toBe(1_200_000);
      expect(loan.data.plannedMonthlyPayment).toBe(35000);
    }
  });
});

describe("fin_month_plan schema", () => {
  it("accepts optional month", async () => {
    const { finMonthPlanSchema } = await import("./finance-schemas");
    expect(finMonthPlanSchema.parse({}).month).toBeUndefined();
    expect(finMonthPlanSchema.parse({ month: "2026-03" }).month).toBe(
      "2026-03",
    );
    expect(finMonthPlanSchema.safeParse({ month: "2026-3" }).success).toBe(
      false,
    );
  });
});

describe("fin card schemas", () => {
  it("adds and updates cards with last4 only", async () => {
    const {
      finAddCardSchema,
      finAddCardInstallmentSchema,
      finUpdateCardSchema,
    } = await import("./finance-schemas");
    const add = finAddCardSchema.safeParse({
      name: "Amex",
      creditLimit: "5000",
      dueDay: 15,
      last4: "1234",
      plannedPayment: "250",
    });
    expect(add.success).toBe(true);
    if (add.success) {
      expect(add.data.creditLimit).toBe(500_000);
      expect(add.data.last4).toBe("1234");
      expect(add.data.plannedPayment).toBe(25_000);
    }

    expect(
      finAddCardSchema.safeParse({ name: "Bad", last4: "12345" }).success,
    ).toBe(false);

    const update = finUpdateCardSchema.safeParse({
      name: "Amex",
      creditLimit: "6000",
      dueDay: 20,
      plannedPayment: "300",
    });
    expect(update.success).toBe(true);

    const installment = finAddCardInstallmentSchema.safeParse({
      cardName: "Amex",
      name: "Laptop",
      monthlyAmount: "100",
      monthsLeft: 12,
    });
    expect(installment.success).toBe(true);
    if (installment.success) {
      expect(installment.data.monthlyAmount).toBe(10_000);
      expect(installment.data.monthsLeft).toBe(12);
    }
  });
});
