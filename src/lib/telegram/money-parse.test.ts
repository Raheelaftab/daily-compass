import { describe, expect, it } from "vitest";

import {
  fuzzyMatchCategory,
  parseMoneyAmountToken,
  splitMoneyCommandArgs,
} from "./money-parse";

describe("parseMoneyAmountToken", () => {
  it("parses plain dollars and cents", () => {
    expect(parseMoneyAmountToken("25")).toEqual({
      amountCents: 2500,
      currency: "USD",
    });
    expect(parseMoneyAmountToken("25.50")).toEqual({
      amountCents: 2550,
      currency: "USD",
    });
    expect(parseMoneyAmountToken("$25")).toEqual({
      amountCents: 2500,
      currency: "USD",
    });
  });

  it("parses currency suffixes", () => {
    expect(parseMoneyAmountToken("25aed")).toEqual({
      amountCents: 2500,
      currency: "AED",
    });
    expect(parseMoneyAmountToken("5000pkr")).toEqual({
      amountCents: 500_000,
      currency: "PKR",
    });
    expect(parseMoneyAmountToken("15.49USD")).toEqual({
      amountCents: 1549,
      currency: "USD",
    });
  });

  it("rejects invalid amounts", () => {
    expect(parseMoneyAmountToken("")).toBeNull();
    expect(parseMoneyAmountToken("abc")).toBeNull();
    expect(parseMoneyAmountToken("25xyz")).toBeNull();
    expect(parseMoneyAmountToken("-5")).toBeNull();
  });
});

describe("splitMoneyCommandArgs", () => {
  it("splits amount token from the rest", () => {
    expect(splitMoneyCommandArgs("25 groceries costco")).toEqual({
      amountToken: "25",
      rest: "groceries costco",
    });
    expect(splitMoneyCommandArgs("25aed")).toEqual({
      amountToken: "25aed",
      rest: "",
    });
  });
});

describe("fuzzyMatchCategory", () => {
  const cats = [
    { id: 1, name: "Groceries" },
    { id: 2, name: "Gas" },
    { id: 3, name: "Eating out" },
    { id: 4, name: "Subscriptions" },
  ];

  it("matches exact and prefix case-insensitively", () => {
    expect(fuzzyMatchCategory(["groceries"], cats)?.id).toBe(1);
    expect(fuzzyMatchCategory(["groc"], cats)?.id).toBe(1);
    expect(fuzzyMatchCategory(["GAS"], cats)?.id).toBe(2);
  });

  it("matches first word when trailing note words present", () => {
    expect(fuzzyMatchCategory(["groceries", "costco"], cats)?.id).toBe(1);
  });

  it("matches contains", () => {
    expect(fuzzyMatchCategory(["eating"], cats)?.id).toBe(3);
  });

  it("returns null when no match", () => {
    expect(fuzzyMatchCategory(["xyz"], cats)).toBeNull();
    expect(fuzzyMatchCategory([], cats)).toBeNull();
  });
});
