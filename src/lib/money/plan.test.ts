import { describe, expect, it } from "vitest";

import {
  computePlanTotals,
  dueDateInMonth,
  nextDateAfterUndo,
  planItemStatus,
  planStatusSortKey,
  priorOccurrencesInMonth,
  resolveBillOccurrences,
  scheduledOccurrencesInMonth,
  sumBudgetSpendUsdCents,
  type BillSchedule,
} from "./plan";

describe("planItemStatus", () => {
  it("marks paid, due, and overdue", () => {
    expect(
      planItemStatus({ paid: true, dueDate: "2026-03-01", today: "2026-03-10" }),
    ).toBe("paid");
    expect(
      planItemStatus({
        paid: false,
        dueDate: "2026-03-15",
        today: "2026-03-10",
      }),
    ).toBe("due");
    expect(
      planItemStatus({
        paid: false,
        dueDate: "2026-03-05",
        today: "2026-03-10",
      }),
    ).toBe("overdue");
  });
});

describe("dueDateInMonth + sort", () => {
  it("clamps day 31 in February", () => {
    expect(dueDateInMonth("2026-02", 31)).toBe("2026-02-28");
  });

  it("sorts overdue first", () => {
    expect(planStatusSortKey("overdue")).toBeLessThan(planStatusSortKey("due"));
    expect(planStatusSortKey("due")).toBeLessThan(planStatusSortKey("paid"));
  });
});

describe("computePlanTotals", () => {
  it("sums expected, paid/spent, remaining, and cash left after plan", () => {
    const totals = computePlanTotals({
      billExpectedUsdCents: 100_00,
      billPaidUsdCents: 50_00,
      cardExpectedUsdCents: 30_00,
      cardPaidUsdCents: 30_00,
      loanExpectedUsdCents: 200_00,
      loanPaidUsdCents: 0,
      budgetExpectedUsdCents: 400_00,
      budgetSpentUsdCents: 100_00,
      cashUsdCents: 1_000_00,
      incomeStillExpectedUsdCents: 300_00,
      stillDueUsdCents: 250_00,
    });
    expect(totals.expectedUsdCents).toBe(730_00);
    expect(totals.paidOrSpentUsdCents).toBe(180_00);
    expect(totals.remainingUsdCents).toBe(550_00);
    // cash + income still expected − still due
    expect(totals.cashLeftAfterPlanUsdCents).toBe(1_050_00);
  });

  it("goes negative when dues exceed cash plus expected income", () => {
    const totals = computePlanTotals({
      billExpectedUsdCents: 10_00,
      billPaidUsdCents: 0,
      cardExpectedUsdCents: 0,
      cardPaidUsdCents: 0,
      loanExpectedUsdCents: 0,
      loanPaidUsdCents: 0,
      budgetExpectedUsdCents: 0,
      budgetSpentUsdCents: 0,
      cashUsdCents: 5_00,
      incomeStillExpectedUsdCents: 0,
      stillDueUsdCents: 10_00,
    });
    expect(totals.cashLeftAfterPlanUsdCents).toBe(-5_00);
  });
});

const DEC_FROM = "2026-12-01";
const DEC_TO = "2026-12-31";

function bill(partial: Partial<BillSchedule> & Pick<BillSchedule, "id" | "name" | "nextDate">): BillSchedule {
  return {
    cycle: "monthly",
    categoryId: partial.id,
    amountCents: 100_00,
    amountUsdCents: 100_00,
    currency: "USD",
    ...partial,
  };
}

describe("occurrences across month boundaries", () => {
  it("keeps the date inside the month and steps back only as a prior", () => {
    expect(
      scheduledOccurrencesInMonth("2026-12-01", "monthly", DEC_FROM, DEC_TO),
    ).toEqual(["2026-12-01"]);
    expect(
      scheduledOccurrencesInMonth("2027-01-01", "monthly", DEC_FROM, DEC_TO),
    ).toEqual([]);
    expect(
      priorOccurrencesInMonth("2027-01-01", "monthly", DEC_FROM, DEC_TO),
    ).toEqual(["2026-12-01"]);
    expect(
      priorOccurrencesInMonth("2026-12-04", "monthly", DEC_FROM, DEC_TO),
    ).toEqual([]);
    expect(
      scheduledOccurrencesInMonth("2026-12-31", "monthly", DEC_FROM, DEC_TO),
    ).toEqual(["2026-12-31"]);
    expect(
      scheduledOccurrencesInMonth(
        "2026-01-31",
        "monthly",
        "2026-02-01",
        "2026-02-28",
      ),
    ).toEqual(["2026-02-28"]);
    expect(
      priorOccurrencesInMonth("2026-03-01", "monthly", "2026-02-01", "2026-02-28"),
    ).toEqual(["2026-02-01"]);
  });

  it("splits a weekly cycle on the month boundary", () => {
    expect(
      priorOccurrencesInMonth("2027-01-05", "weekly", DEC_FROM, DEC_TO),
    ).toEqual([
      "2026-12-01",
      "2026-12-08",
      "2026-12-15",
      "2026-12-22",
      "2026-12-29",
    ]);
    expect(
      scheduledOccurrencesInMonth("2026-12-29", "weekly", "2027-01-01", "2027-01-31"),
    ).toEqual(["2027-01-05", "2027-01-12", "2027-01-19", "2027-01-26"]);
    expect(
      scheduledOccurrencesInMonth("2026-12-01", "weekly", DEC_FROM, DEC_TO),
    ).toEqual([
      "2026-12-01",
      "2026-12-08",
      "2026-12-15",
      "2026-12-22",
      "2026-12-29",
    ]);
  });
});

describe("paid bills", () => {
  const rent = bill({
    id: 1,
    name: "Rent",
    nextDate: "2027-01-04",
    categoryId: 5,
    amountCents: 118_700,
    amountUsdCents: 118_700,
  });
  const university = bill({
    id: 3,
    name: "University fee",
    nextDate: "2027-01-04",
    categoryId: 23,
    amountCents: 75_000,
    amountUsdCents: 75_000,
  });
  const internet = bill({
    id: 4,
    name: "Internet + mobile",
    nextDate: "2026-12-04",
    categoryId: 7,
    amountCents: 20_000,
    amountUsdCents: 20_000,
  });

  it("marks a prior occurrence paid via recurringId and leaves an unpaid one out", () => {
    const resolved = resolveBillOccurrences({
      bills: [rent, university],
      transactions: [
        {
          id: 50,
          date: "2026-12-04",
          categoryId: 99,
          amountCents: 1,
          amountUsdCents: 1,
          recurringId: 1,
        },
      ],
      monthFrom: DEC_FROM,
      monthTo: DEC_TO,
      today: "2026-12-05",
    });
    expect(resolved.rows.map((row) => row.name)).toEqual(["Rent"]);
    expect(resolved.rows[0]).toMatchObject({
      status: "paid",
      paidDate: "2026-12-04",
      transactionId: 50,
      dueDate: "2026-12-04",
    });
    expect(resolved.usedTransactionIds).toEqual([50]);
  });

  it("marks December rent paid via category and amount, and omits university", () => {
    const resolved = resolveBillOccurrences({
      bills: [rent, university, internet],
      transactions: [
        {
          id: 12,
          date: "2026-12-04",
          categoryId: 5,
          amountCents: 118_700,
          amountUsdCents: 118_700,
          recurringId: null,
        },
      ],
      monthFrom: DEC_FROM,
      monthTo: DEC_TO,
      today: "2026-12-05",
    });
    const names = resolved.rows.map((row) => row.name).sort();
    expect(names).toEqual(["Internet + mobile", "Rent"]);
    expect(resolved.rows.find((row) => row.name === "Rent")).toMatchObject({
      status: "paid",
      paidDate: "2026-12-04",
      transactionId: 12,
    });
    expect(resolved.rows.find((row) => row.name === "University fee")).toBeUndefined();
    expect(resolved.rows.find((row) => row.name === "Internet + mobile")?.status).toBe(
      "overdue",
    );
  });

  it("does not let one payment cover two occurrences", () => {
    const weekly = bill({
      id: 8,
      name: "Weekly",
      cycle: "weekly",
      nextDate: "2026-12-15",
      categoryId: 5,
      amountCents: 10_00,
      amountUsdCents: 10_00,
    });
    const resolved = resolveBillOccurrences({
      bills: [weekly],
      transactions: [
        {
          id: 3,
          date: "2026-12-01",
          categoryId: 5,
          amountCents: 10_00,
          amountUsdCents: 10_00,
          recurringId: 8,
        },
      ],
      monthFrom: DEC_FROM,
      monthTo: DEC_TO,
      today: "2026-12-05",
    });
    const paid = resolved.rows.filter((row) => row.status === "paid");
    expect(paid).toHaveLength(1);
    expect(paid[0]?.dueDate).toBe("2026-12-01");
    expect(resolved.rows.map((row) => row.dueDate)).toEqual([
      "2026-12-01",
      "2026-12-15",
      "2026-12-22",
      "2026-12-29",
    ]);
  });

  it("does not count a bill payment again as budget spending", () => {
    const groceries = bill({
      id: 2,
      name: "Groceries box",
      nextDate: "2026-12-10",
      categoryId: 13,
      amountCents: 50_00,
      amountUsdCents: 50_00,
    });
    const transactions = [
      {
        id: 1,
        date: "2026-12-10",
        categoryId: 13,
        amountCents: 50_00,
        amountUsdCents: 50_00,
        recurringId: null,
      },
      {
        id: 2,
        date: "2026-12-11",
        categoryId: 13,
        amountCents: 20_00,
        amountUsdCents: 20_00,
        recurringId: null,
      },
    ];
    const resolved = resolveBillOccurrences({
      bills: [groceries],
      transactions,
      monthFrom: DEC_FROM,
      monthTo: DEC_TO,
      today: "2026-12-05",
    });
    expect(resolved.rows[0]?.status).toBe("paid");
    const spent = sumBudgetSpendUsdCents(
      transactions,
      new Set([13]),
      new Set(resolved.usedTransactionIds),
    );
    expect(spent.get(13)).toBe(20_00);
    const totals = computePlanTotals({
      billExpectedUsdCents: 50_00,
      billPaidUsdCents: 50_00,
      cardExpectedUsdCents: 30_00,
      cardPaidUsdCents: 15_00,
      loanExpectedUsdCents: 40_00,
      loanPaidUsdCents: 10_00,
      budgetExpectedUsdCents: 100_00,
      budgetSpentUsdCents: spent.get(13) ?? 0,
      cashUsdCents: 500_00,
      incomeStillExpectedUsdCents: 0,
      stillDueUsdCents: 0,
    });
    expect(totals.paidOrSpentUsdCents).toBe(50_00 + 15_00 + 10_00 + 20_00);
    expect(totals.expectedUsdCents).toBe(50_00 + 30_00 + 40_00 + 100_00);
    expect(totals.remainingUsdCents).toBe(
      totals.expectedUsdCents - totals.paidOrSpentUsdCents,
    );
  });
});

describe("undo", () => {
  it("restores nextDate and drops the paid occurrence once the payment is gone", () => {
    expect(nextDateAfterUndo("2027-01-04", "2026-12-04")).toBe("2026-12-04");
    expect(nextDateAfterUndo("2026-12-04", "2026-12-04")).toBe("2026-12-04");
    expect(nextDateAfterUndo("2026-12-01", "2026-12-08")).toBe("2026-12-01");

    const rent = bill({
      id: 1,
      name: "Rent",
      nextDate: "2026-12-04",
      categoryId: 5,
      amountCents: 118_700,
      amountUsdCents: 118_700,
    });
    const after = resolveBillOccurrences({
      bills: [rent],
      transactions: [],
      monthFrom: DEC_FROM,
      monthTo: DEC_TO,
      today: "2026-12-05",
    });
    expect(after.rows).toEqual([
      expect.objectContaining({
        name: "Rent",
        dueDate: "2026-12-04",
        status: "overdue",
        transactionId: null,
        paidDate: null,
      }),
    ]);
    expect(after.usedTransactionIds).toEqual([]);
  });
});
