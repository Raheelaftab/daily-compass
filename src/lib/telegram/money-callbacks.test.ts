import { describe, expect, it } from "vitest";

import { parseMoneyCallbackData } from "./money-ops";

describe("parseMoneyCallbackData", () => {
  it("parses paid / skip / later with recurring id", () => {
    expect(parseMoneyCallbackData("f:paid:12")).toEqual({
      type: "paid",
      recurringId: 12,
    });
    expect(parseMoneyCallbackData("f:skip:3")).toEqual({
      type: "skip",
      recurringId: 3,
    });
    expect(parseMoneyCallbackData("f:later:9")).toEqual({
      type: "later",
      recurringId: 9,
    });
  });

  it("parses category pick payloads", () => {
    expect(parseMoneyCallbackData("f:xp:4:2500:USD")).toEqual({
      type: "pick",
      kind: "expense",
      categoryId: 4,
      amountCents: 2500,
      currency: "USD",
    });
    expect(parseMoneyCallbackData("f:in:1:10000:AED")).toEqual({
      type: "pick",
      kind: "income",
      categoryId: 1,
      amountCents: 10000,
      currency: "AED",
    });
  });

  it("rejects invalid payloads", () => {
    expect(parseMoneyCallbackData("p:prayed:2026-01-01:fajr")).toBeNull();
    expect(parseMoneyCallbackData("f:paid:0")).toBeNull();
    expect(parseMoneyCallbackData("f:xp:1:0:USD")).toBeNull();
    expect(parseMoneyCallbackData("f:xp:1:100:XYZ")).toBeNull();
  });
});
