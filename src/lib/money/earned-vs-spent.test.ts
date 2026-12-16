import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { creditCardBalanceOwedCents } from "./cards";
import { computeAccountBalanceCents } from "./derived";
import {
  countsTowardSummary,
  summaryTransactions,
} from "./opening";
import {
  computeCashLeftAfterPlan,
  computeMoneyRightNow,
} from "./right-now";
import {
  computeIncomeStillExpectedUsdCents,
  computeStillDueUsdCents,
} from "./plan";
import { computeTransactionTotals } from "./transaction-queries";
import type { FinTxKind } from "./types";

type Tx = {
  id: number;
  kind: FinTxKind;
  amountCents: number;
  accountId: number | null;
  toAccountId: number | null;
  isOpeningBalance: boolean;
};

const CHECKING = 2;
const AMEX = 5;

let nextId = 1;
function tx(partial: Partial<Tx> & Pick<Tx, "kind" | "amountCents">): Tx {
  return {
    id: nextId++,
    accountId: null,
    toAccountId: null,
    isOpeningBalance: false,
    ...partial,
  };
}

function balance(opening: number, txs: Tx[], accountId: number): number {
  return computeAccountBalanceCents(opening, txs, accountId);
}

function totals(txs: Tx[]) {
  return computeTransactionTotals(
    txs.map((t) => ({
      kind: t.kind,
      amountUsdCents: t.amountCents,
      isOpeningBalance: t.isOpeningBalance,
    })),
  );
}

describe("cash balance math", () => {
  // December: opening cash, two paychecks, rent, and the car loan.
  const december: Tx[] = [
    tx({
      kind: "income",
      amountCents: 362_200,
      accountId: CHECKING,
      isOpeningBalance: true,
    }),
    tx({ kind: "income", amountCents: 83_000, accountId: CHECKING }),
    tx({ kind: "income", amountCents: 188_700, accountId: CHECKING }),
    tx({ kind: "expense", amountCents: 118_700, accountId: CHECKING }), // rent
    tx({ kind: "loan_payment", amountCents: 54_541, accountId: CHECKING }),
  ];

  it("opening cash + income − rent − loan payment = Checking right now", () => {
    // 3622 + 830 + 1887 − 1187 − 545.41
    expect(balance(0, december, CHECKING)).toBe(460_659);
  });

  it("subtracts card payments (transfers out), not card purchases", () => {
    const txs = [
      ...december,
      // $200 purchase on a card: no effect on cash.
      tx({ kind: "expense", amountCents: 20_000, accountId: AMEX }),
      // $150 card payment from Checking: lowers cash.
      tx({
        kind: "transfer",
        amountCents: 15_000,
        accountId: CHECKING,
        toAccountId: AMEX,
      }),
    ];
    expect(balance(0, txs, CHECKING)).toBe(460_659 - 15_000);
  });

  it("includes opening-balance entries in the balance", () => {
    expect(
      balance(0, [december[0]], CHECKING),
    ).toBe(362_200);
  });
});

describe("card purchase counted once", () => {
  it("counts a card purchase as spending on its date and adds to the card balance, not lowering cash", () => {
    const txs = [
      tx({
        kind: "expense",
        amountCents: 292_026,
        accountId: AMEX,
        isOpeningBalance: true,
      }),
      tx({ kind: "income", amountCents: 100_000, accountId: CHECKING }),
      tx({ kind: "expense", amountCents: 6_973, accountId: AMEX }), // dinner on the card
    ];
    // Card owed = opening 2920.26 + purchase 69.73.
    expect(-balance(0, txs, AMEX)).toBe(292_026 + 6_973);
    // Cash untouched by the purchase.
    expect(balance(0, txs, CHECKING)).toBe(100_000);
    // Spent counts the purchase once; the opening balance never counts.
    expect(totals(txs)).toEqual({
      incomeUsdCents: 100_000,
      expenseUsdCents: 6_973,
      netUsdCents: 93_027,
    });
  });
});

describe("card payment is a transfer", () => {
  const purchase = tx({ kind: "expense", amountCents: 20_000, accountId: AMEX });
  const income = tx({ kind: "income", amountCents: 100_000, accountId: CHECKING });
  const payment = tx({
    kind: "transfer",
    amountCents: 20_000,
    accountId: CHECKING,
    toAccountId: AMEX,
  });

  it("lowers cash and the card balance owed", () => {
    const before = [purchase, income];
    const after = [purchase, income, payment];
    expect(balance(0, before, CHECKING)).toBe(100_000);
    expect(balance(0, after, CHECKING)).toBe(80_000);
    expect(creditCardBalanceOwedCents(balance(0, before, AMEX))).toBe(20_000);
    expect(creditCardBalanceOwedCents(balance(0, after, AMEX))).toBe(0);
  });

  it("is not counted as spending again in the totals", () => {
    const withPayment = totals([purchase, income, payment]);
    const withoutPayment = totals([purchase, income]);
    expect(withPayment).toEqual(withoutPayment);
    expect(withPayment.expenseUsdCents).toBe(20_000);
    expect(countsTowardSummary(payment, "expense")).toBe(false);
    expect(countsTowardSummary(payment, "income")).toBe(false);
  });

  it("is excluded by the summary SQL condition, loan payments are included", () => {
    const dialect = new PgDialect();
    const spending = dialect.sqlToQuery(summaryTransactions("expense"));
    expect(spending.sql).toContain('"kind" in ($1, $2)');
    expect(spending.params.slice(0, 2)).toEqual(["expense", "loan_payment"]);
    expect(spending.sql).toContain('"is_opening_balance" = $3');
    expect(spending.params).not.toContain("transfer");

    const income = dialect.sqlToQuery(summaryTransactions("income"));
    expect(income.params[0]).toBe("income");
  });
});

describe("loan payments and opening balances in the totals", () => {
  it("counts loan payments as spending and never counts opening balances", () => {
    const txs = [
      tx({
        kind: "income",
        amountCents: 362_200,
        accountId: CHECKING,
        isOpeningBalance: true,
      }),
      tx({ kind: "income", amountCents: 83_000, accountId: CHECKING }),
      tx({ kind: "expense", amountCents: 118_700, accountId: CHECKING }),
      tx({ kind: "loan_payment", amountCents: 54_541, accountId: CHECKING }),
      tx({
        kind: "transfer",
        amountCents: 30_000,
        accountId: CHECKING,
        toAccountId: AMEX,
      }),
    ];
    expect(totals(txs)).toEqual({
      incomeUsdCents: 83_000,
      expenseUsdCents: 118_700 + 54_541,
      netUsdCents: 83_000 - 118_700 - 54_541,
    });
  });
});

describe("real money total", () => {
  it("is cash minus cards owed, with a line per account and card", () => {
    const rightNow = computeMoneyRightNow({
      cashAccounts: [
        { id: 1, name: "Cash", type: "cash", balanceUsdCents: 0 },
        { id: 2, name: "Checking", type: "checking", balanceUsdCents: 460_659 },
        { id: 4, name: "Savings", type: "savings", balanceUsdCents: 10_000 },
      ],
      cards: [
        { id: 3, name: "Bank of America", owedUsdCents: 292_026 },
        { id: 5, name: "Amex Gold", owedUsdCents: 26_989 },
      ],
      stillDueUsdCents: 50_000,
    });
    expect(rightNow.cashUsdCents).toBe(470_659);
    expect(rightNow.cardsOwedUsdCents).toBe(319_015);
    expect(rightNow.realMoneyUsdCents).toBe(470_659 - 319_015);
    expect(rightNow.stillDueUsdCents).toBe(50_000);
    expect(rightNow.cashAfterDuesUsdCents).toBe(470_659 - 50_000);
    expect(rightNow.cashAccounts).toHaveLength(3);
    expect(rightNow.cards).toHaveLength(2);
  });

  it("goes negative when you owe more than you hold", () => {
    const rightNow = computeMoneyRightNow({
      cashAccounts: [
        { id: 2, name: "Checking", type: "checking", balanceUsdCents: 100_000 },
      ],
      cards: [{ id: 3, name: "BofA", owedUsdCents: 250_000 }],
      stillDueUsdCents: 0,
    });
    expect(rightNow.realMoneyUsdCents).toBe(-150_000);
  });
});

describe("still due and cash left after plan", () => {
  it("sums unpaid bills, card payments and loan payments; pay-in-full cards use the full balance", () => {
    const stillDue = computeStillDueUsdCents({
      bills: [
        { status: "paid", amountUsdCents: 118_700 }, // rent already paid
        { status: "due", amountUsdCents: 20_000 }, // internet
      ],
      cards: [
        // Pay-in-full card: remaining balance, not a minimum.
        { status: "due", stillDueUsdCents: 162_091 },
        { status: "none", stillDueUsdCents: 0 },
        { status: "paid", stillDueUsdCents: 0 },
      ],
      loans: [{ status: "paid", amountUsdCents: 54_541 }],
    });
    expect(stillDue).toBe(20_000 + 162_091);
  });

  it("cash left after plan = cash + income still expected − still due", () => {
    expect(
      computeCashLeftAfterPlan({
        cashUsdCents: 460_659,
        incomeStillExpectedUsdCents: 100_000,
        stillDueUsdCents: 182_091,
      }),
    ).toBe(460_659 + 100_000 - 182_091);
  });

  it("counts recurring income from today to the end of the month only", () => {
    const expected = computeIncomeStillExpectedUsdCents({
      items: [
        // Paychecks on the 5th and 15th (monthly items, one per item).
        { nextDate: "2026-12-05", cycle: "monthly", amountUsdCents: 83_000 },
        { nextDate: "2026-12-28", cycle: "monthly", amountUsdCents: 50_000 },
      ],
      monthFrom: "2026-12-01",
      monthTo: "2026-12-31",
      today: "2026-12-16",
    });
    expect(expected).toBe(50_000);
  });
});
