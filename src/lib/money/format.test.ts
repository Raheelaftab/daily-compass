import { describe, expect, it } from "vitest";

import { formatMoney } from "./format";

describe("formatMoney", () => {
  it("formats USD cents with a dollar sign and thousands separators", () => {
    expect(formatMoney(123456, "USD")).toBe("$1,234.56");
    expect(formatMoney(0, "USD")).toBe("$0.00");
    expect(formatMoney(5, "USD")).toBe("$0.05");
    expect(formatMoney(100, "USD")).toBe("$1.00");
  });

  it("formats AED and PKR with currency prefixes", () => {
    expect(formatMoney(2500, "AED")).toBe("AED 25.00");
    expect(formatMoney(500_000, "PKR")).toBe("Rs 5,000.00");
  });

  it("preserves a leading minus for negative cents", () => {
    expect(formatMoney(-999, "USD")).toBe("-$9.99");
  });

  it("falls back to USD for unknown currency codes", () => {
    expect(formatMoney(1000, "EUR")).toBe("$10.00");
  });
});
