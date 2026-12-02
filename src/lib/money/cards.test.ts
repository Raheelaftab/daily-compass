import { describe, expect, it } from "vitest";

import {
  creditCardAvailableCents,
  creditCardBalanceOwedCents,
  creditCardUtilizationPercent,
  isCardDueReminderDay,
  nextCardDueDate,
  totalCreditUtilizationPercent,
  utilizationTone,
} from "./cards";

describe("credit card balance helpers", () => {
  it("treats negative ledger as amount owed", () => {
    expect(creditCardBalanceOwedCents(-45_000)).toBe(45_000);
    expect(creditCardBalanceOwedCents(500)).toBe(0);
  });

  it("computes available and utilization", () => {
    expect(creditCardAvailableCents(100_000, 40_000)).toBe(60_000);
    expect(creditCardUtilizationPercent(100_000, 40_000)).toBe(40);
    expect(creditCardUtilizationPercent(null, 40_000)).toBeNull();
  });

  it("aggregates total utilization", () => {
    expect(
      totalCreditUtilizationPercent([
        { creditLimitCents: 100_000, balanceOwedCents: 20_000 },
        { creditLimitCents: 100_000, balanceOwedCents: 40_000 },
      ]),
    ).toBe(30);
  });

  it("maps utilization tones", () => {
    expect(utilizationTone(10)).toBe("green");
    expect(utilizationTone(30)).toBe("amber");
    expect(utilizationTone(51)).toBe("red");
  });
});

describe("card due dates", () => {
  it("picks this month when due day is still ahead", () => {
    expect(nextCardDueDate(15, "2026-03-10")).toBe("2026-03-15");
  });

  it("rolls to next month after the due day", () => {
    expect(nextCardDueDate(15, "2026-03-16")).toBe("2026-04-15");
  });

  it("clamps due day in short months", () => {
    expect(nextCardDueDate(31, "2026-02-01")).toBe("2026-02-28");
  });

  it("fires reminder three days before due", () => {
    expect(isCardDueReminderDay(15, "2026-03-12")).toBe(true);
    expect(isCardDueReminderDay(15, "2026-03-11")).toBe(false);
    expect(isCardDueReminderDay(15, "2026-03-15")).toBe(false);
  });
});
