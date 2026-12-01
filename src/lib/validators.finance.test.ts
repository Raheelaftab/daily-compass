import { describe, expect, it } from "vitest";

import {
  createFinTransactionSchema,
  deleteFinTransactionSchema,
  updateFinTransactionSchema,
} from "./validators";

describe("createFinTransactionSchema", () => {
  it("accepts a valid expense and converts amount to cents", () => {
    const parsed = createFinTransactionSchema.safeParse({
      date: "2026-11-30",
      kind: "expense",
      amount: "25.50",
      accountId: 1,
      categoryId: 2,
      note: "Costco",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.amount).toBe(2550);
    expect(parsed.data.currency).toBe("USD");
    expect(parsed.data.note).toBe("Costco");
  });

  it("rejects invalid amount and mismatched shape", () => {
    expect(
      createFinTransactionSchema.safeParse({
        date: "2026-11-30",
        kind: "expense",
        amount: "0",
        accountId: 1,
        categoryId: 2,
      }).success,
    ).toBe(false);

    expect(
      createFinTransactionSchema.safeParse({
        date: "bad",
        kind: "transfer",
        amount: "10",
        accountId: 1,
        categoryId: 2,
      }).success,
    ).toBe(false);
  });

  it("clears empty notes to null", () => {
    const parsed = createFinTransactionSchema.safeParse({
      date: "2026-11-30",
      kind: "income",
      amount: 100,
      currency: "AED",
      accountId: 1,
      categoryId: 3,
      note: "",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.amount).toBe(10000);
    expect(parsed.data.currency).toBe("AED");
    expect(parsed.data.note).toBeNull();
  });
});

describe("update/delete fin transaction schemas", () => {
  it("requires an id for update and delete", () => {
    expect(
      updateFinTransactionSchema.safeParse({
        id: 9,
        date: "2026-11-30",
        kind: "expense",
        amount: "12",
        accountId: 1,
        categoryId: 2,
      }).success,
    ).toBe(true);

    expect(deleteFinTransactionSchema.safeParse({ id: 9 }).success).toBe(true);
    expect(deleteFinTransactionSchema.safeParse({}).success).toBe(false);
  });
});
