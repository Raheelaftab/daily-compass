import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_FX_RATES } from "./fx";
import type { MonthPlanData, PlanCardRow } from "./plan-queries";

const { state, expectedIncome } = vi.hoisted(() => ({
  state: { results: [] as unknown[][] },
  expectedIncome: [] as Array<{
    id: number;
    date: string;
    amountUsdCents: number;
    note: string | null;
    received: boolean;
  }>,
}));

/** Drizzle-like chain that resolves to the next queued result. */
function queryChain(result: unknown[]) {
  const proxy: object = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") {
          return (
            onFulfilled?: (value: unknown[]) => unknown,
            onRejected?: (reason: unknown) => unknown,
          ) => Promise.resolve(result).then(onFulfilled, onRejected);
        }
        return () => proxy;
      },
    },
  );
  return proxy;
}

vi.mock("@/db", () => ({
  db: { select: () => queryChain(state.results.shift() ?? []) },
}));

vi.mock("@/lib/money/queries", () => ({
  getOrCreateFinSettings: async () => ({ rates: DEFAULT_FX_RATES }),
}));

vi.mock("@/lib/money/expected-income-queries", () => ({
  listExpectedIncome: async () => expectedIncome,
}));

import { getClearCards } from "./clear-cards-queries";

function cardRow(overrides: Partial<PlanCardRow>): PlanCardRow {
  return {
    kind: "card",
    id: 1,
    name: "Card",
    amountCents: 0,
    amountUsdCents: 0,
    currency: "USD",
    dueDate: "2026-12-26",
    status: "due",
    accountId: 1,
    last4: null,
    balanceOwedCents: 0,
    stillDueUsdCents: 0,
    payInFull: true,
    balanceOwedUsdCents: 0,
    paidUsdCents: 0,
    monthlyPaymentUsdCents: 0,
    nextPaymentDueDate: null,
    dueThisMonth: true,
    ...overrides,
  };
}

/** December 16 with today's data (cash $3,975). */
function decemberPlan(): MonthPlanData {
  return {
    month: "2026-12",
    today: "2026-12-16",
    incomeUsdCents: 0,
    bills: [
      {
        kind: "bill",
        id: 4,
        name: "Internet + mobile",
        amountCents: 20_000,
        amountUsdCents: 20_000,
        currency: "USD",
        dueDate: "2026-12-21",
        status: "due",
        recurringId: 4,
        paidDate: null,
        transactionId: null,
      },
      {
        kind: "bill",
        id: 1,
        name: "Rent",
        amountCents: 118_700,
        amountUsdCents: 118_700,
        currency: "USD",
        dueDate: "2026-12-04",
        status: "paid",
        recurringId: 1,
        paidDate: "2026-12-04",
        transactionId: 10,
      },
    ],
    cards: [
      cardRow({
        id: 8,
        name: "Chase Sapphire Preferred",
        balanceOwedUsdCents: 238_278,
        dueDate: "2026-12-26",
      }),
      cardRow({
        id: 10,
        name: "Wells Fargo Active Cash Visa",
        balanceOwedUsdCents: 162_091,
        dueDate: "2026-12-27",
      }),
      cardRow({
        id: 5,
        name: "American Express Gold",
        balanceOwedUsdCents: 26_989,
        dueDate: "2027-01-10",
        status: "none",
        dueThisMonth: false,
      }),
      cardRow({
        id: 6,
        name: "Capital One Platinum",
        balanceOwedUsdCents: 25_188,
        dueDate: "2027-01-12",
        status: "none",
        dueThisMonth: false,
      }),
      cardRow({
        id: 7,
        name: "Discover",
        balanceOwedUsdCents: 1_995,
        dueDate: "2027-01-11",
        status: "none",
        dueThisMonth: false,
      }),
      cardRow({
        id: 9,
        name: "Chase Prime Visa Signature",
        payInFull: false,
        balanceOwedUsdCents: 160_199,
        monthlyPaymentUsdCents: 11_400,
        dueDate: "2026-12-26",
      }),
      cardRow({
        id: 3,
        name: "Bank of America",
        payInFull: false,
        balanceOwedUsdCents: 292_026,
        monthlyPaymentUsdCents: 10_000,
        nextPaymentDueDate: "2027-01-05",
        dueDate: "2027-01-05",
        status: "none",
        dueThisMonth: false,
      }),
    ],
    loans: [
      {
        kind: "loan",
        id: 1,
        name: "Car loan",
        amountCents: 54_541,
        amountUsdCents: 54_541,
        currency: "USD",
        dueDate: "2026-12-13",
        status: "paid",
        loanId: 1,
      },
    ],
    budgets: [
      { categoryId: 14, name: "Eating out", budgetUsdCents: 10_000, spentUsdCents: 12_813, leftUsdCents: -2_813, percent: 128 },
      { categoryId: 15, name: "Gas", budgetUsdCents: 15_000, spentUsdCents: 3_877, leftUsdCents: 11_123, percent: 26 },
      { categoryId: 13, name: "Groceries", budgetUsdCents: 50_000, spentUsdCents: 22_094, leftUsdCents: 27_906, percent: 44 },
      { categoryId: 24, name: "Pocket money", budgetUsdCents: 20_000, spentUsdCents: 15_670, leftUsdCents: 4_330, percent: 78 },
      { categoryId: 16, name: "Shopping", budgetUsdCents: 10_000, spentUsdCents: 571, leftUsdCents: 9_429, percent: 6 },
      { categoryId: 6, name: "Utilities", budgetUsdCents: 15_000, spentUsdCents: 0, leftUsdCents: 15_000, percent: 0 },
    ],
    timeline: [],
    cashAccounts: [
      { id: 2, name: "Checking", type: "checking", balanceUsdCents: 397_500 },
    ],
    totals: {
      expectedUsdCents: 0,
      paidOrSpentUsdCents: 0,
      remainingUsdCents: 0,
      cashUsdCents: 397_500,
      incomeStillExpectedUsdCents: 0,
      stillDueUsdCents: 0,
      cashLeftAfterPlanUsdCents: 0,
    },
  };
}

const RECURRING = [
  // Rent and the university fee are next due Jan 4; internet on Dec 21 (so Jan 21).
  { id: 1, name: "Rent", cycle: "monthly", nextDate: "2027-01-04", categoryId: 5, amountCents: 118_700, currency: "USD" },
  { id: 3, name: "University fee", cycle: "monthly", nextDate: "2027-01-04", categoryId: 23, amountCents: 75_000, currency: "USD" },
  { id: 4, name: "Internet + mobile", cycle: "monthly", nextDate: "2026-12-21", categoryId: 7, amountCents: 20_000, currency: "USD" },
];

describe("getClearCards with today's data", () => {
  beforeEach(() => {
    expectedIncome.length = 0;
    state.results = [
      RECURRING,
      // Car loan: the Dec 13 payment plus the Dec 16 "paid ahead" payment.
      [
        { loanId: 1, date: "2026-12-13" },
        { loanId: 1, date: "2026-12-16" },
      ],
    ];
  });

  it("gives about −$1,560 for December with no expected income", async () => {
    const data = await getClearCards(decemberPlan());

    expect(data.cardPayments.rows.map((r) => r.name)).toEqual([
      "Chase Prime Visa Signature",
      "Chase Sapphire Preferred",
      "Wells Fargo Active Cash Visa",
      "Bank of America",
      "American Express Gold",
      "Discover",
      "Capital One Platinum",
    ]);
    expect(data.cardPayments.leftUsdCents).toBe(465_941);
    expect(data.billsStillDue).toEqual([
      { name: "Internet + mobile", dueDate: "2026-12-21", amountUsdCents: 20_000 },
    ]);
    expect(data.math).toMatchObject({
      cashUsdCents: 397_500,
      cardPaymentsLeftUsdCents: 465_941,
      billsStillDueUsdCents: 20_000,
      livingMoneyLeftUsdCents: 67_788,
      incomeStillExpectedUsdCents: 0,
      resultUsdCents: -156_229,
    });
  });

  it("previews January without the loan that was paid early", async () => {
    const { nextMonthPreview: jan } = await getClearCards(decemberPlan());
    expect(jan.month).toBe("2027-01");
    expect(jan.startUsdCents).toBe(-156_229);
    expect(jan.bills.map((b) => b.name).sort()).toEqual([
      "Internet + mobile",
      "Rent",
      "University fee",
    ]);
    expect(jan.billsUsdCents).toBe(213_700);
    // Pay-in-full cards owe nothing in January (cleared in December).
    expect(jan.installments.map((l) => l.name).sort()).toEqual([
      "Bank of America",
      "Chase Prime Visa Signature",
    ]);
    expect(jan.installmentsUsdCents).toBe(21_400);
    expect(jan.loans).toEqual([
      { name: "Car loan", amountUsdCents: 0, paidEarly: true },
    ]);
    expect(jan.budgetsUsdCents).toBe(120_000);
    expect(jan.resultUsdCents).toBe(-156_229 - 355_100);
  });

  it("counts an unreceived paycheck once and a received one never", async () => {
    expectedIncome.push(
      { id: 1, date: "2026-12-24", amountUsdCents: 150_000, note: null, received: false },
      { id: 2, date: "2026-12-05", amountUsdCents: 83_000, note: null, received: true },
      { id: 3, date: "2027-01-07", amountUsdCents: 150_000, note: null, received: false },
    );
    const data = await getClearCards(decemberPlan());
    expect(data.math.incomeStillExpectedUsdCents).toBe(150_000);
    expect(data.math.resultUsdCents).toBe(-156_229 + 150_000);
    expect(data.nextMonthPreview.expectedIncomeUsdCents).toBe(150_000);
    expect(data.nextMonthPreview.startUsdCents).toBe(-156_229 + 150_000);
  });

  it("charges the loan in January when it was not paid early", async () => {
    state.results = [RECURRING, [{ loanId: 1, date: "2026-12-13" }]];
    const { nextMonthPreview: jan } = await getClearCards(decemberPlan());
    expect(jan.loans).toEqual([
      { name: "Car loan", amountUsdCents: 54_541, paidEarly: false },
    ]);
  });
});
