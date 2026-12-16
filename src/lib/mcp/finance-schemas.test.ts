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

describe("fin_mark_bill_paid schema", () => {
  it("requires id or name and accepts optional date and account", async () => {
    const { finMarkBillPaidSchema } = await import("./finance-schemas");
    expect(finMarkBillPaidSchema.safeParse({}).success).toBe(false);
    const byId = finMarkBillPaidSchema.parse({
      id: "1",
      date: "2026-12-04",
      accountName: "Checking",
    });
    expect(byId.id).toBe(1);
    expect(byId.date).toBe("2026-12-04");
    expect(byId.accountName).toBe("Checking");
    const byName = finMarkBillPaidSchema.parse({ name: "Rent" });
    expect(byName.name).toBe("Rent");
    expect(byName.date).toBeUndefined();
    expect(
      finMarkBillPaidSchema.safeParse({ name: "Rent", date: "12/04/2026" })
        .success,
    ).toBe(false);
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

describe("fin card next payment due date + plannedPayment 0", () => {
  it("accepts plannedPayment 0 and a next payment due date", async () => {
    const { finAddCardSchema, finUpdateCardSchema } = await import(
      "./finance-schemas"
    );
    const update = finUpdateCardSchema.parse({
      name: "Bank of America",
      plannedPayment: 0,
      nextPaymentDueDate: "2027-01-05",
    });
    expect(update.plannedPayment).toBe(0);
    expect(update.nextPaymentDueDate).toBe("2027-01-05");

    const fromString = finUpdateCardSchema.parse({
      name: "Bank of America",
      plannedPayment: "0",
    });
    expect(fromString.plannedPayment).toBe(0);

    const untouched = finUpdateCardSchema.parse({ name: "Bank of America" });
    expect(untouched.plannedPayment).toBeUndefined();
    expect(untouched.nextPaymentDueDate).toBeUndefined();

    const cleared = finUpdateCardSchema.parse({
      name: "Bank of America",
      nextPaymentDueDate: null,
    });
    expect(cleared.nextPaymentDueDate).toBeNull();

    expect(
      finAddCardSchema.safeParse({ name: "X", minPayment: "0" }).success,
    ).toBe(false);
    expect(
      finUpdateCardSchema.safeParse({ name: "X", nextPaymentDueDate: "Jan 5" })
        .success,
    ).toBe(false);
  });

  it("accepts the opening balance flag on transactions", async () => {
    const { finAddTransactionSchema } = await import("./finance-schemas");
    const parsed = finAddTransactionSchema.parse({
      kind: "income",
      amount: "3622",
      categoryName: "Salary",
      isOpeningBalance: true,
    });
    expect(parsed.isOpeningBalance).toBe(true);
  });
});

describe("fin_update_card patch semantics", () => {
  it("leaves omitted fields undefined (unchanged) and null clears", async () => {
    const { finUpdateCardSchema } = await import("./finance-schemas");
    const parsed = finUpdateCardSchema.parse({ name: "Discover", dueDay: 11 });
    expect(parsed.dueDay).toBe(11);
    expect(parsed.creditLimit).toBeUndefined();
    expect(parsed.minPayment).toBeUndefined();
    expect(parsed.plannedPayment).toBeUndefined();
    expect(parsed.aprPct).toBeUndefined();
    expect(parsed.last4).toBeUndefined();
    expect(parsed.statementDay).toBeUndefined();
    expect(parsed.openingBalance).toBeUndefined();

    const cleared = finUpdateCardSchema.parse({
      name: "Discover",
      minPayment: null,
      last4: "",
    });
    expect(cleared.minPayment).toBeNull();
    expect(cleared.last4).toBeNull();
  });

  it("accepts APR 0 and an opening balance owed (including 0)", async () => {
    const { finUpdateCardSchema } = await import("./finance-schemas");
    const parsed = finUpdateCardSchema.parse({
      name: "Chase",
      aprPct: 0,
      openingBalance: "2178.37",
    });
    expect(parsed.aprPct).toBe(0);
    expect(parsed.openingBalance).toBe(217_837);
    expect(
      finUpdateCardSchema.parse({ name: "Chase", openingBalance: 0 })
        .openingBalance,
    ).toBe(0);
    expect(
      finUpdateCardSchema.safeParse({ name: "Chase", openingBalance: "-5" })
        .success,
    ).toBe(false);
  });
});

describe("fin_update_loan / fin_update_recurring / saved plan schemas", () => {
  it("patches loans with due day and keeps omitted fields undefined", async () => {
    const { finUpdateLoanSchema, finAddLoanSchema } = await import(
      "./finance-schemas"
    );
    const parsed = finUpdateLoanSchema.parse({ name: "Car loan", dueDay: 13 });
    expect(parsed.dueDay).toBe(13);
    expect(parsed.plannedMonthlyPayment).toBeUndefined();
    expect(parsed.lender).toBeUndefined();
    expect(finUpdateLoanSchema.safeParse({ name: "x", dueDay: 32 }).success).toBe(
      false,
    );
    const add = finAddLoanSchema.parse({
      name: "Car loan",
      principal: "20372.67",
      plannedMonthlyPayment: "545.41",
      dueDay: 13,
      interestRatePct: 6.99,
    });
    expect(add.dueDay).toBe(13);
    expect(add.interestRatePct).toBe(6.99);
  });

  it("validates recurring patches", async () => {
    const { finUpdateRecurringSchema } = await import("./finance-schemas");
    const parsed = finUpdateRecurringSchema.parse({
      id: 2,
      active: false,
      nextDate: "2026-12-13",
    });
    expect(parsed.active).toBe(false);
    expect(parsed.amount).toBeUndefined();
    expect(
      finUpdateRecurringSchema.safeParse({ id: 2, nextDate: "12/13/2026" })
        .success,
    ).toBe(false);
  });

  it("requires YYYY-MM and non-empty bounded content for saved plans", async () => {
    const { finSaveMonthPlanSchema, finGetSavedMonthPlanSchema } = await import(
      "./finance-schemas"
    );
    expect(
      finSaveMonthPlanSchema.safeParse({ month: "2026-12", content: "# Plan" })
        .success,
    ).toBe(true);
    expect(
      finSaveMonthPlanSchema.safeParse({ month: "2026-12", content: "  " })
        .success,
    ).toBe(false);
    expect(
      finSaveMonthPlanSchema.safeParse({
        month: "2026-12",
        content: "x".repeat(20_001),
      }).success,
    ).toBe(false);
    expect(
      finSaveMonthPlanSchema.safeParse({ month: "Dec", content: "x" }).success,
    ).toBe(false);
    expect(finGetSavedMonthPlanSchema.safeParse({}).success).toBe(true);
  });
});
