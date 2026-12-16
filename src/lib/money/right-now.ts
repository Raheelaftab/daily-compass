/**
 * "Money right now": pure helpers (unit-tested).
 *
 * Cash = balance of every cash account (checking, savings, cash).
 * Cards owed = balance owed on every credit card.
 * Real money = Cash − Cards owed.
 */

export type CashAccountLine = {
  id: number;
  name: string;
  type: string;
  /** Balance converted to USD cents. */
  balanceUsdCents: number;
};

export type CardOwedLine = {
  id: number;
  name: string;
  /** Amount owed converted to USD cents (never negative). */
  owedUsdCents: number;
};

export type MoneyRightNow = {
  cashAccounts: CashAccountLine[];
  cashUsdCents: number;
  cards: CardOwedLine[];
  cardsOwedUsdCents: number;
  /** Cash − cards owed. Negative means you owe more than you hold. */
  realMoneyUsdCents: number;
  /** Unpaid bills + card payments due + loan payments this month. */
  stillDueUsdCents: number;
  /** Cash − still due. */
  cashAfterDuesUsdCents: number;
};

export function computeMoneyRightNow(input: {
  cashAccounts: CashAccountLine[];
  cards: CardOwedLine[];
  stillDueUsdCents: number;
}): MoneyRightNow {
  const cashUsdCents = input.cashAccounts.reduce(
    (sum, a) => sum + Math.round(a.balanceUsdCents),
    0,
  );
  const cardsOwedUsdCents = input.cards.reduce(
    (sum, c) => sum + Math.max(0, Math.round(c.owedUsdCents)),
    0,
  );
  const stillDueUsdCents = Math.max(0, Math.round(input.stillDueUsdCents));
  return {
    cashAccounts: input.cashAccounts,
    cashUsdCents,
    cards: input.cards,
    cardsOwedUsdCents,
    realMoneyUsdCents: cashUsdCents - cardsOwedUsdCents,
    stillDueUsdCents,
    cashAfterDuesUsdCents: cashUsdCents - stillDueUsdCents,
  };
}

/**
 * Cash left after the plan: cash right now + income still expected − still due.
 * (Pay-in-full cards are already in "still due" at their full balance.)
 */
export function computeCashLeftAfterPlan(input: {
  cashUsdCents: number;
  incomeStillExpectedUsdCents: number;
  stillDueUsdCents: number;
}): number {
  return (
    Math.round(input.cashUsdCents) +
    Math.round(input.incomeStillExpectedUsdCents) -
    Math.round(input.stillDueUsdCents)
  );
}
