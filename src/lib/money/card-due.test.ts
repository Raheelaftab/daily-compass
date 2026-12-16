import { describe, expect, it } from "vitest";

import {
  advanceCardNextPaymentDue,
  cardNextDueDate,
  cardPaymentDueCents,
  isDueReminderDay,
  isNothingPlanned,
  isPayInFullCard,
} from "./cards";
import { parseDollarsToCentsAllowZero } from "./amount";
import { resolveCardPlanStatus } from "./plan";
import {
  createFinCardSchema,
  createFinTransactionSchema,
  updateFinCardSchema,
} from "../validators";

const DEC = {
  month: "2026-12",
  monthEnd: "2026-12-31",
  today: "2026-12-16",
};

describe("resolveCardPlanStatus: next payment due date", () => {
  it("is not due or overdue when the next payment date is in a later month", () => {
    // BofA: due day 5 would be overdue on Dec 16, but the next payment is Jan 5.
    const result = resolveCardPlanStatus({
      ...DEC,
      dueDay: 5,
      nextPaymentDueDate: "2027-01-05",
      paid: false,
      nothingPlanned: false,
    });
    expect(result.status).toBe("none");
    expect(result.counted).toBe(false);
    expect(result.dueDate).toBe("2027-01-05");
  });

  it("is overdue when the next payment date is in this month and has passed", () => {
    const result = resolveCardPlanStatus({
      ...DEC,
      dueDay: 5,
      nextPaymentDueDate: "2026-12-08",
      paid: false,
      nothingPlanned: false,
    });
    expect(result.status).toBe("overdue");
    expect(result.dueDate).toBe("2026-12-08");
    expect(result.counted).toBe(true);
  });

  it("is due when the next payment date is later this month", () => {
    const result = resolveCardPlanStatus({
      ...DEC,
      dueDay: 5,
      nextPaymentDueDate: "2026-12-26",
      paid: false,
      nothingPlanned: false,
    });
    expect(result.status).toBe("due");
    expect(result.dueDate).toBe("2026-12-26");
  });

  it("keeps the due-day behavior when the next payment date is empty", () => {
    expect(
      resolveCardPlanStatus({
        ...DEC,
        dueDay: 5,
        nextPaymentDueDate: null,
        paid: false,
        nothingPlanned: false,
      }),
    ).toEqual({ status: "overdue", dueDate: "2026-12-05", counted: true });
    expect(
      resolveCardPlanStatus({
        ...DEC,
        dueDay: 26,
        nextPaymentDueDate: null,
        paid: false,
        nothingPlanned: false,
      }),
    ).toEqual({ status: "due", dueDate: "2026-12-26", counted: true });
  });

  it("falls back to the due day when the date is in an earlier month", () => {
    const result = resolveCardPlanStatus({
      ...DEC,
      dueDay: 26,
      nextPaymentDueDate: "2026-11-26",
      paid: false,
      nothingPlanned: false,
    });
    expect(result.status).toBe("due");
    expect(result.dueDate).toBe("2026-12-26");
  });

  it("shows paid when a payment was made, even with a future date", () => {
    const result = resolveCardPlanStatus({
      ...DEC,
      dueDay: 5,
      nextPaymentDueDate: "2027-01-05",
      paid: true,
      nothingPlanned: false,
    });
    expect(result.status).toBe("paid");
    expect(result.counted).toBe(true);
  });
});

describe("advanceCardNextPaymentDue", () => {
  it("moves the date forward one month, keeping the due day", () => {
    expect(
      advanceCardNextPaymentDue({
        nextPaymentDueDate: "2027-01-05",
        dueDay: 5,
      }),
    ).toBe("2027-02-05");
  });

  it("rolls over the year", () => {
    expect(
      advanceCardNextPaymentDue({
        nextPaymentDueDate: "2026-12-10",
        dueDay: 10,
      }),
    ).toBe("2027-01-10");
  });

  it("does not drift after a short month", () => {
    const feb = advanceCardNextPaymentDue({
      nextPaymentDueDate: "2027-01-31",
      dueDay: 31,
    });
    expect(feb).toBe("2027-02-28");
    expect(
      advanceCardNextPaymentDue({ nextPaymentDueDate: feb, dueDay: 31 }),
    ).toBe("2027-03-31");
  });

  it("keeps a hand-picked day of month", () => {
    expect(
      advanceCardNextPaymentDue({
        nextPaymentDueDate: "2027-01-08",
        dueDay: 5,
      }),
    ).toBe("2027-02-08");
    expect(
      advanceCardNextPaymentDue({
        nextPaymentDueDate: "2027-01-08",
        dueDay: null,
      }),
    ).toBe("2027-02-08");
  });

  it("returns null when no date is set", () => {
    expect(
      advanceCardNextPaymentDue({ nextPaymentDueDate: null, dueDay: 5 }),
    ).toBeNull();
  });
});

describe("cardNextDueDate + reminders", () => {
  it("prefers the stored next payment due date", () => {
    expect(
      cardNextDueDate({
        dueDay: 5,
        nextPaymentDueDate: "2027-01-05",
        today: "2026-12-16",
      }),
    ).toBe("2027-01-05");
  });

  it("falls back to the next due-day date", () => {
    expect(
      cardNextDueDate({
        dueDay: 20,
        nextPaymentDueDate: null,
        today: "2026-12-16",
      }),
    ).toBe("2026-12-20");
    expect(
      cardNextDueDate({
        dueDay: null,
        nextPaymentDueDate: null,
        today: "2026-12-16",
      }),
    ).toBeNull();
  });

  it("reminds three days before the due date", () => {
    expect(isDueReminderDay("2027-01-05", "2027-01-02")).toBe(true);
    expect(isDueReminderDay("2027-01-05", "2027-01-03")).toBe(false);
  });
});

describe("plannedPayment = 0 means nothing planned", () => {
  it("does not fall back to the minimum or pay-in-full", () => {
    expect(isNothingPlanned(0)).toBe(true);
    expect(isNothingPlanned(null)).toBe(false);
    expect(
      cardPaymentDueCents({
        plannedPaymentCents: 0,
        minPaymentCents: 10_000,
        installmentsMonthlyCents: 0,
        payInFullCents: 50_000,
      }),
    ).toBe(0);
    expect(
      isPayInFullCard({
        plannedPaymentCents: 0,
        minPaymentCents: null,
        installmentsMonthlyCents: 0,
      }),
    ).toBe(false);
  });

  it("still includes installments", () => {
    expect(
      cardPaymentDueCents({
        plannedPaymentCents: 0,
        minPaymentCents: 10_000,
        installmentsMonthlyCents: 2_500,
      }),
    ).toBe(2_500);
  });

  it("keeps null behaving as before (min fallback, then pay in full)", () => {
    expect(
      cardPaymentDueCents({
        plannedPaymentCents: null,
        minPaymentCents: 10_000,
        installmentsMonthlyCents: 0,
      }),
    ).toBe(10_000);
    expect(
      cardPaymentDueCents({
        plannedPaymentCents: null,
        minPaymentCents: null,
        installmentsMonthlyCents: 0,
        payInFullCents: 9_999,
      }),
    ).toBe(9_999);
  });

  it("is none in the plan when nothing is planned and not paid", () => {
    const result = resolveCardPlanStatus({
      ...DEC,
      dueDay: 5,
      nextPaymentDueDate: null,
      paid: false,
      nothingPlanned: true,
    });
    expect(result.status).toBe("none");
    expect(result.counted).toBe(false);
  });

  it("parses 0 as a valid amount in the card forms", () => {
    expect(parseDollarsToCentsAllowZero("0")).toBe(0);
    expect(parseDollarsToCentsAllowZero("$0.00")).toBe(0);
    expect(parseDollarsToCentsAllowZero(0)).toBe(0);
    expect(parseDollarsToCentsAllowZero("12.5")).toBe(1_250);
    expect(parseDollarsToCentsAllowZero("abc")).toBeNull();

    const created = createFinCardSchema.parse({
      name: "BofA",
      plannedPayment: "0",
      nextPaymentDueDate: "2027-01-05",
    });
    expect(created.plannedPayment).toBe(0);
    expect(created.nextPaymentDueDate).toBe("2027-01-05");

    const cleared = createFinCardSchema.parse({
      name: "BofA",
      plannedPayment: "",
      nextPaymentDueDate: "",
    });
    expect(cleared.plannedPayment).toBeNull();
    expect(cleared.nextPaymentDueDate).toBeNull();

    const updated = updateFinCardSchema.parse({
      id: 3,
      name: "BofA",
      plannedPayment: 0,
    });
    expect(updated.plannedPayment).toBe(0);

    // Other amounts (minimum payment) still reject 0.
    expect(
      createFinCardSchema.safeParse({ name: "BofA", minPayment: "0" }).success,
    ).toBe(false);
  });
});

describe("opening balance flag", () => {
  it("is accepted on transactions and optional", () => {
    const base = {
      date: "2026-11-30",
      kind: "expense",
      amount: "2920.26",
      accountId: 3,
      categoryId: 21,
    };
    expect(createFinTransactionSchema.parse(base).isOpeningBalance).toBe(
      undefined,
    );
    expect(
      createFinTransactionSchema.parse({ ...base, isOpeningBalance: true })
        .isOpeningBalance,
    ).toBe(true);
  });
});
