import { describe, expect, it } from "vitest";

import {
  buildCardPaymentRows,
  computeClearCardsMath,
  computeNextMonthPreview,
  isLoanPaidEarly,
  nextMonthCardPaymentUsdCents,
  sumCardPaymentsLeft,
  sumExpectedIncomeUsdCents,
  sumLivingMoneyLeft,
  type CardPaymentInput,
} from "./clear-cards";

function card(overrides: Partial<CardPaymentInput>): CardPaymentInput {
  return {
    id: 1,
    name: "Card",
    last4: null,
    payInFull: true,
    balanceOwedUsdCents: 0,
    paidThisMonthUsdCents: 0,
    paymentUsdCents: 0,
    dueThisMonth: true,
    dueDate: "2026-12-20",
    ...overrides,
  };
}

describe("card payments table: pay-in-full vs installment cards", () => {
  const cards: CardPaymentInput[] = [
    card({
      id: 8,
      name: "Chase Sapphire",
      balanceOwedUsdCents: 238_278,
      dueDate: "2026-12-26",
    }),
    card({
      id: 10,
      name: "Wells Fargo",
      balanceOwedUsdCents: 162_091,
      dueDate: "2026-12-27",
    }),
    // Pay-in-full cards whose due date is next month still count in full.
    card({
      id: 5,
      name: "Amex Gold",
      balanceOwedUsdCents: 26_989,
      dueDate: "2027-01-10",
      dueThisMonth: false,
    }),
    card({
      id: 6,
      name: "Capital One",
      balanceOwedUsdCents: 25_188,
      dueDate: "2027-01-12",
      dueThisMonth: false,
    }),
    card({
      id: 7,
      name: "Discover",
      balanceOwedUsdCents: 1_995,
      dueDate: "2027-01-11",
      dueThisMonth: false,
    }),
    // Installment card due this month: only the monthly payment, not the balance.
    card({
      id: 9,
      name: "Chase Prime",
      payInFull: false,
      balanceOwedUsdCents: 160_199,
      paymentUsdCents: 11_400,
      dueDate: "2026-12-26",
    }),
    // Installment card paid ahead: next payment is in January, nothing now.
    card({
      id: 3,
      name: "Bank of America",
      payInFull: false,
      balanceOwedUsdCents: 292_026,
      paymentUsdCents: 10_000,
      dueThisMonth: false,
      dueDate: "2027-01-05",
    }),
  ];

  it("pay-in-full cards owe their full balance, even when due next month", () => {
    const rows = buildCardPaymentRows(cards);
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(byName["Chase Sapphire"]).toMatchObject({
      kind: "pay_in_full",
      amountUsdCents: 238_278,
      leftUsdCents: 238_278,
    });
    expect(byName["Amex Gold"]).toMatchObject({
      kind: "pay_in_full",
      amountUsdCents: 26_989,
      leftUsdCents: 26_989,
    });
    expect(byName["Discover"].leftUsdCents).toBe(1_995);
    expect(byName["Capital One"].leftUsdCents).toBe(25_188);
  });

  it("installment cards owe only this month's payment, and only when due", () => {
    const rows = buildCardPaymentRows(cards);
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(byName["Chase Prime"]).toMatchObject({
      kind: "installment",
      amountUsdCents: 11_400,
      leftUsdCents: 11_400,
    });
    expect(byName["Bank of America"]).toMatchObject({
      kind: "installment",
      amountUsdCents: 0,
      leftUsdCents: 0,
      notDueThisMonth: true,
    });
  });

  it("orders rows by due date and totals what is left", () => {
    const rows = buildCardPaymentRows(cards);
    const dates = rows.map((r) => r.dueDate);
    expect(dates).toEqual([...dates].sort());
    // 2,382.78 + 1,620.91 + 269.89 + 251.88 + 19.95 + 114.00
    expect(sumCardPaymentsLeft(rows)).toBe(465_941);
  });

  it("counts card payments already logged as paid", () => {
    const rows = buildCardPaymentRows([
      // Paid $1,000 of a $3,000 balance: $2,000 live balance left.
      card({
        id: 1,
        name: "Sapphire",
        balanceOwedUsdCents: 200_000,
        paidThisMonthUsdCents: 100_000,
      }),
      // Installment fully paid.
      card({
        id: 2,
        name: "Prime",
        payInFull: false,
        paymentUsdCents: 11_400,
        paidThisMonthUsdCents: 11_400,
        balanceOwedUsdCents: 150_000,
      }),
      // Overpaid installment never goes negative.
      card({
        id: 3,
        name: "BofA",
        payInFull: false,
        paymentUsdCents: 10_000,
        paidThisMonthUsdCents: 15_000,
      }),
    ]);
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(byName["Sapphire"]).toMatchObject({
      amountUsdCents: 300_000,
      paidUsdCents: 100_000,
      leftUsdCents: 200_000,
    });
    expect(byName["Prime"].leftUsdCents).toBe(0);
    expect(byName["BofA"].leftUsdCents).toBe(0);
    expect(sumCardPaymentsLeft(rows)).toBe(200_000);
  });
});

describe("living money left", () => {
  it("adds only the positive budget amounts left", () => {
    expect(
      sumLivingMoneyLeft([
        { leftUsdCents: 11_123 },
        { leftUsdCents: 27_906 },
        { leftUsdCents: -2_813 }, // Eating out is over budget: adds nothing
        { leftUsdCents: 4_330 },
        { leftUsdCents: 9_429 },
        { leftUsdCents: 15_000 },
      ]),
    ).toBe(67_788);
  });
});

describe("expected income is counted once", () => {
  const items = [
    { id: 1, date: "2026-12-24", amountUsdCents: 150_000, received: false },
    { id: 2, date: "2026-12-10", amountUsdCents: 83_000, received: true },
    { id: 3, date: "2027-01-07", amountUsdCents: 150_000, received: false },
  ];

  it("counts only paychecks not yet received, inside the month", () => {
    expect(sumExpectedIncomeUsdCents(items, "2026-12-01", "2026-12-31")).toBe(
      150_000,
    );
    expect(sumExpectedIncomeUsdCents(items, "2027-01-01", "2027-01-31")).toBe(
      150_000,
    );
  });

  it("drops a paycheck from the math once it is marked received", () => {
    const before = computeClearCardsMath({
      cashUsdCents: 100_000,
      cardPaymentsLeftUsdCents: 200_000,
      billsStillDueUsdCents: 0,
      livingMoneyLeftUsdCents: 0,
      incomeStillExpectedUsdCents: sumExpectedIncomeUsdCents(
        items,
        "2026-12-01",
        "2026-12-31",
      ),
    });
    expect(before.resultUsdCents).toBe(100_000 - 200_000 + 150_000);

    // The paycheck arrives: real income is now in cash (+$1,500) and the
    // expected one is marked received, so it adds nothing a second time.
    const received = items.map((i) =>
      i.id === 1 ? { ...i, received: true } : i,
    );
    const after = computeClearCardsMath({
      cashUsdCents: 100_000 + 150_000,
      cardPaymentsLeftUsdCents: 200_000,
      billsStillDueUsdCents: 0,
      livingMoneyLeftUsdCents: 0,
      incomeStillExpectedUsdCents: sumExpectedIncomeUsdCents(
        received,
        "2026-12-01",
        "2026-12-31",
      ),
    });
    expect(after.incomeStillExpectedUsdCents).toBe(0);
    expect(after.resultUsdCents).toBe(before.resultUsdCents);
  });
});

describe("month math", () => {
  it("matches today's numbers: about −$1,560 with no expected income", () => {
    const math = computeClearCardsMath({
      cashUsdCents: 397_500,
      cardPaymentsLeftUsdCents: 465_941,
      billsStillDueUsdCents: 20_000,
      livingMoneyLeftUsdCents: 67_788,
      incomeStillExpectedUsdCents: 0,
    });
    expect(math.resultUsdCents).toBe(-156_229);
  });
});

describe("January preview with a paid-early loan", () => {
  it("treats extra payments this month, or a payment dated next month, as paid early", () => {
    // Dec 13 payment + Dec 16 "paid ahead" payment.
    expect(isLoanPaidEarly({ paymentsThisMonth: 2, paymentsNextMonth: 0 })).toBe(
      true,
    );
    expect(isLoanPaidEarly({ paymentsThisMonth: 1, paymentsNextMonth: 1 })).toBe(
      true,
    );
    // One payment this month is just this month's payment.
    expect(isLoanPaidEarly({ paymentsThisMonth: 1, paymentsNextMonth: 0 })).toBe(
      false,
    );
    expect(isLoanPaidEarly({ paymentsThisMonth: 0, paymentsNextMonth: 0 })).toBe(
      false,
    );
  });

  it("skips pay-in-full cards and cards already paid past next month", () => {
    const base = { paymentUsdCents: 11_400, nextMonthEnd: "2027-01-31" };
    expect(
      nextMonthCardPaymentUsdCents({
        ...base,
        payInFull: true,
        nextPaymentDueDate: null,
      }),
    ).toBe(0);
    expect(
      nextMonthCardPaymentUsdCents({
        ...base,
        payInFull: false,
        nextPaymentDueDate: "2027-01-05",
      }),
    ).toBe(11_400);
    expect(
      nextMonthCardPaymentUsdCents({
        ...base,
        payInFull: false,
        nextPaymentDueDate: "2027-02-05",
      }),
    ).toBe(0);
  });

  it("leaves the paid-early loan out of January's outflow", () => {
    const preview = computeNextMonthPreview({
      month: "2027-01",
      startUsdCents: -156_229,
      expectedIncomeUsdCents: 300_000,
      bills: [
        { name: "Rent", amountUsdCents: 118_700 },
        { name: "University fee", amountUsdCents: 75_000 },
        { name: "Internet + mobile", amountUsdCents: 20_000 },
      ],
      installments: [
        { name: "Chase Prime", amountUsdCents: 11_400 },
        { name: "Bank of America", amountUsdCents: 10_000 },
      ],
      loans: [{ name: "Car loan", amountUsdCents: 0, paidEarly: true }],
      budgetsUsdCents: 120_000,
    });
    expect(preview.loansUsdCents).toBe(0);
    expect(preview.billsUsdCents).toBe(213_700);
    expect(preview.installmentsUsdCents).toBe(21_400);
    expect(preview.outflowUsdCents).toBe(213_700 + 21_400 + 0 + 120_000);
    expect(preview.resultUsdCents).toBe(-156_229 + 300_000 - 355_100);
  });

  it("charges the loan when it was not paid early", () => {
    const preview = computeNextMonthPreview({
      month: "2027-01",
      startUsdCents: 0,
      expectedIncomeUsdCents: 0,
      bills: [],
      installments: [],
      loans: [{ name: "Car loan", amountUsdCents: 54_541 }],
      budgetsUsdCents: 0,
    });
    expect(preview.loansUsdCents).toBe(54_541);
    expect(preview.resultUsdCents).toBe(-54_541);
  });
});
