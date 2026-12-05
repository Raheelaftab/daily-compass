import { describe, expect, it } from "vitest";

import {
  advanceRecurringDate,
  monthlyEquivalentCents,
  retreatRecurringDate,
} from "./recurring";

describe("advanceRecurringDate", () => {
  it("advances weekly by seven days", () => {
    expect(advanceRecurringDate("2026-11-30", "weekly")).toBe("2026-12-07");
  });

  it("advances monthly and clamps month-end", () => {
    expect(advanceRecurringDate("2026-01-15", "monthly")).toBe("2026-02-15");
    expect(advanceRecurringDate("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(advanceRecurringDate("2026-02-28", "monthly")).toBe("2026-03-28");
    expect(advanceRecurringDate("2024-01-31", "monthly")).toBe("2024-02-29");
  });

  it("advances quarterly with month-end clamp", () => {
    expect(advanceRecurringDate("2026-01-31", "quarterly")).toBe("2026-04-30");
    expect(advanceRecurringDate("2026-03-15", "quarterly")).toBe("2026-06-15");
  });

  it("advances yearly", () => {
    expect(advanceRecurringDate("2026-03-01", "yearly")).toBe("2027-03-01");
    expect(advanceRecurringDate("2024-02-29", "yearly")).toBe("2025-02-28");
  });
});

describe("retreatRecurringDate", () => {
  it("steps back across a month boundary and clamps month-end", () => {
    expect(retreatRecurringDate("2027-01-04", "monthly")).toBe("2026-12-04");
    expect(retreatRecurringDate("2026-03-01", "monthly")).toBe("2026-02-01");
    expect(retreatRecurringDate("2026-03-31", "monthly")).toBe("2026-02-28");
    expect(retreatRecurringDate("2026-01-05", "weekly")).toBe("2025-12-29");
  });
});

describe("monthlyEquivalentCents", () => {
  it("converts cycles to monthly cost", () => {
    expect(monthlyEquivalentCents(1200, "weekly")).toBe(5200);
    expect(monthlyEquivalentCents(1500, "monthly")).toBe(1500);
    expect(monthlyEquivalentCents(9000, "quarterly")).toBe(3000);
    expect(monthlyEquivalentCents(12000, "yearly")).toBe(1000);
  });
});
