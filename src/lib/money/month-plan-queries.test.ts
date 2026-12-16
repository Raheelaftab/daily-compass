import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_FX_RATES } from "./fx";

const { selectMock, state } = vi.hoisted(() => ({
  selectMock: vi.fn(),
  state: {
    results: [] as unknown[][],
    wheres: [] as unknown[],
  },
}));

/** Drizzle-like chain; resolves to the next queued result and records where(). */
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
        if (prop === "where") {
          return (condition: unknown) => {
            state.wheres.push(condition);
            return proxy;
          };
        }
        return () => proxy;
      },
    },
  );
  return proxy;
}

vi.mock("@/db", () => ({
  db: {
    select: (...args: unknown[]) => {
      selectMock(...args);
      return queryChain(state.results.shift() ?? []);
    },
  },
}));

vi.mock("@/lib/money/queries", () => ({
  getOrCreateFinSettings: async () => ({ rates: DEFAULT_FX_RATES }),
}));

const { cardRows } = vi.hoisted(() => ({
  cardRows: [] as Array<{ id: number; balanceOwedCents: number }>,
}));

vi.mock("@/lib/money/card-queries", () => ({
  listCreditCards: async () => ({ cards: cardRows }),
}));

const { cashLines } = vi.hoisted(() => ({
  cashLines: [] as Array<{
    id: number;
    name: string;
    type: string;
    balanceUsdCents: number;
  }>,
}));

vi.mock("@/lib/money/cash-queries", () => ({
  listCashAccountBalances: async () => cashLines,
}));

import { getMonthlyMoneyReport } from "./monthly-money";
import { getMonthPlan } from "./plan-queries";

const dialect = new PgDialect();
function renderWhere(condition: unknown): string {
  return dialect.sqlToQuery(condition as never).sql;
}

function account(overrides: Record<string, unknown>) {
  return {
    id: 1,
    name: "Card",
    type: "credit_card",
    currency: "USD",
    archived: false,
    dueDay: null,
    plannedPaymentCents: null,
    minPaymentCents: null,
    nextPaymentDueDate: null,
    last4: null,
    ...overrides,
  };
}

/**
 * getMonthPlan queries run in this order (all started inside Promise.all):
 * income, recurring, expenses, card accounts, card transfers, loans,
 * loan payments, budget categories; then card installments and recurring
 * income.
 */
function queuePlan(input: {
  cards: Array<ReturnType<typeof account>>;
  transfers?: Array<{
    toAccountId: number;
    amountUsdCents: number;
    date: string;
  }>;
}) {
  state.results = [
    [{ total: 0 }],
    [],
    [],
    input.cards,
    input.transfers ?? [],
    [],
    [],
    [],
    [],
    [],
  ];
}

describe("getMonthPlan: card next payment due date", () => {
  beforeEach(() => {
    state.results = [];
    state.wheres = [];
    selectMock.mockClear();
    cardRows.length = 0;
    cashLines.length = 0;
  });

  it("does not show cards as overdue or count them when the next payment is in a later month", async () => {
    cardRows.push(
      { id: 3, balanceOwedCents: 292_026 },
      { id: 5, balanceOwedCents: 20_016 },
      { id: 8, balanceOwedCents: 50_000 },
    );
    queuePlan({
      cards: [
        // Paid early in the month before tracking; next payment is January.
        account({
          id: 3,
          name: "Bank of America",
          dueDay: 5,
          plannedPaymentCents: 10_000,
          minPaymentCents: 10_000,
          nextPaymentDueDate: "2027-01-05",
        }),
        // Pay-in-full card, same situation.
        account({
          id: 5,
          name: "Amex Gold",
          dueDay: 10,
          nextPaymentDueDate: "2027-01-10",
        }),
        // No next payment date: keeps due-day behavior (Dec 26, still ahead).
        account({
          id: 8,
          name: "Chase Sapphire",
          dueDay: 26,
          minPaymentCents: 5_000,
        }),
      ],
    });

    const plan = await getMonthPlan("2026-12", "2026-12-16");
    const byName = new Map(plan.cards.map((c) => [c.name, c]));

    expect(byName.get("Bank of America")?.status).toBe("none");
    expect(byName.get("Bank of America")?.amountUsdCents).toBe(0);
    expect(byName.get("Amex Gold")?.status).toBe("none");
    expect(byName.get("Chase Sapphire")?.status).toBe("due");
    expect(plan.timeline.some((i) => i.status === "overdue")).toBe(false);

    // Only the card that is actually due counts toward planned payments.
    expect(plan.totals.expectedUsdCents).toBe(5_000);
  });

  it("keeps today's behavior (overdue) when the next payment date is empty", async () => {
    cardRows.push({ id: 3, balanceOwedCents: 292_026 });
    queuePlan({
      cards: [
        account({
          id: 3,
          name: "Bank of America",
          dueDay: 5,
          plannedPaymentCents: 10_000,
        }),
      ],
    });

    const plan = await getMonthPlan("2026-12", "2026-12-16");
    expect(plan.cards[0]?.status).toBe("overdue");
    expect(plan.totals.expectedUsdCents).toBe(10_000);
  });

  it("is overdue when the next payment date is this month and passed", async () => {
    cardRows.push({ id: 3, balanceOwedCents: 292_026 });
    queuePlan({
      cards: [
        account({
          id: 3,
          name: "Bank of America",
          dueDay: 5,
          plannedPaymentCents: 10_000,
          nextPaymentDueDate: "2026-12-08",
        }),
      ],
    });

    const plan = await getMonthPlan("2026-12", "2026-12-16");
    expect(plan.cards[0]?.status).toBe("overdue");
    expect(plan.cards[0]?.dueDate).toBe("2026-12-08");
  });

  it("shows a card paid this month as paid even with a future next payment date", async () => {
    cardRows.push({ id: 3, balanceOwedCents: 282_026 });
    queuePlan({
      cards: [
        account({
          id: 3,
          name: "Bank of America",
          dueDay: 5,
          plannedPaymentCents: 10_000,
          nextPaymentDueDate: "2027-01-05",
        }),
      ],
      transfers: [{ toAccountId: 3, amountUsdCents: 10_000, date: "2026-12-04" }],
    });

    const plan = await getMonthPlan("2026-12", "2026-12-16");
    expect(plan.cards[0]?.status).toBe("paid");
    expect(plan.totals.expectedUsdCents).toBe(10_000);
    expect(plan.totals.paidOrSpentUsdCents).toBe(10_000);
  });

  it("treats plannedPayment = 0 as nothing planned (not a minimum or pay-in-full)", async () => {
    cardRows.push({ id: 3, balanceOwedCents: 292_026 });
    queuePlan({
      cards: [
        account({
          id: 3,
          name: "Bank of America",
          dueDay: 5,
          plannedPaymentCents: 0,
          minPaymentCents: 10_000,
        }),
      ],
    });

    const plan = await getMonthPlan("2026-12", "2026-12-16");
    expect(plan.cards[0]?.status).toBe("none");
    expect(plan.cards[0]?.amountCents).toBe(0);
    expect(plan.totals.expectedUsdCents).toBe(0);
  });
});

describe("getMonthPlan: still due and cash left after plan", () => {
  beforeEach(() => {
    state.results = [];
    state.wheres = [];
    cardRows.length = 0;
    cashLines.length = 0;
  });

  it("uses the full balance for pay-in-full cards and ignores cards with no payment due", async () => {
    cashLines.push(
      { id: 1, name: "Cash", type: "cash", balanceUsdCents: 0 },
      { id: 2, name: "Checking", type: "checking", balanceUsdCents: 460_659 },
    );
    cardRows.push(
      { id: 10, balanceOwedCents: 162_091 },
      { id: 3, balanceOwedCents: 292_026 },
    );
    queuePlan({
      cards: [
        // Pay-in-full card due Dec 27: the whole balance is still due.
        account({ id: 10, name: "Wells Fargo", dueDay: 27 }),
        // Paid early, next payment in January: nothing due this month.
        account({
          id: 3,
          name: "Bank of America",
          dueDay: 5,
          plannedPaymentCents: 10_000,
          nextPaymentDueDate: "2027-01-05",
        }),
      ],
    });

    const plan = await getMonthPlan("2026-12", "2026-12-16");
    expect(plan.totals.cashUsdCents).toBe(460_659);
    expect(plan.totals.stillDueUsdCents).toBe(162_091);
    expect(plan.totals.incomeStillExpectedUsdCents).toBe(0);
    expect(plan.totals.cashLeftAfterPlanUsdCents).toBe(460_659 - 162_091);
    expect(plan.cashAccounts).toHaveLength(2);
  });
});

describe("opening balances are left out of summaries", () => {
  beforeEach(() => {
    state.results = [];
    state.wheres = [];
    cardRows.length = 0;
  });

  it("excludes opening-balance entries from the month plan's income and spending queries", async () => {
    queuePlan({ cards: [] });
    await getMonthPlan("2026-12", "2026-12-16");

    const incomeWhere = renderWhere(state.wheres[0]);
    expect(incomeWhere).toContain('"fin_transactions"."kind" = $');
    expect(incomeWhere).toContain('"is_opening_balance" = $');

    // Expense rows feed bills + budget spending.
    const expenseWhere = state.wheres.find((w) => {
      const sqlText = renderWhere(w);
      return sqlText.includes('"kind" = $') && sqlText.includes('"date" >= $');
    });
    expect(expenseWhere).toBeDefined();
    // Every income/expense aggregation in the plan carries the exclusion.
    const aggregations = state.wheres
      .map(renderWhere)
      .filter(
        (sqlText) =>
          sqlText.includes('"date" >= $') &&
          !sqlText.includes('"loan_id"') &&
          !sqlText.includes('"to_account_id"'),
      );
    expect(aggregations.length).toBeGreaterThanOrEqual(2);
    for (const sqlText of aggregations) {
      expect(sqlText).toContain('"is_opening_balance" = $');
    }
  });

  it("excludes opening-balance entries from the month summary report", async () => {
    state.results = [[{ total: 0 }], [{ total: 0 }], [{ total: 0 }], []];
    await getMonthlyMoneyReport("2026-12");

    // income, spending, loan payments, spending by category
    expect(state.wheres).toHaveLength(4);
    for (const condition of state.wheres) {
      expect(renderWhere(condition)).toContain('"is_opening_balance" = $');
    }
  });
});
