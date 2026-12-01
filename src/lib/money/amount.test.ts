import { describe, expect, it } from "vitest";

import { centsToDollarInput, parseDollarsToCents } from "./amount";

describe("parseDollarsToCents", () => {
  it("parses common dollar inputs", () => {
    expect(parseDollarsToCents("25")).toBe(2500);
    expect(parseDollarsToCents("25.5")).toBe(2550);
    expect(parseDollarsToCents("25.50")).toBe(2550);
    expect(parseDollarsToCents("$1,234.56")).toBe(123456);
    expect(parseDollarsToCents(10.99)).toBe(1099);
  });

  it("rejects invalid amounts", () => {
    expect(parseDollarsToCents("")).toBeNull();
    expect(parseDollarsToCents("0")).toBeNull();
    expect(parseDollarsToCents("-5")).toBeNull();
    expect(parseDollarsToCents("12.345")).toBeNull();
    expect(parseDollarsToCents("abc")).toBeNull();
  });
});

describe("centsToDollarInput", () => {
  it("formats cents for form fields", () => {
    expect(centsToDollarInput(2550)).toBe("25.50");
    expect(centsToDollarInput(5)).toBe("0.05");
  });
});
