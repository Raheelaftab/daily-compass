/**
 * "Clear the cards" math for the Plan page. Pure functions over USD cents.
 *
 * - Card payments table: pay-in-full cards owe their full live balance (every
 *   card, even when the due date is next month); installment cards owe only
 *   this month's payment, when it is due.
 * - Month math: cash − card payments left − bills still due − living money
 *   left + income still expected.
 * - Next-month preview: starts from the month's result and subtracts the next
 *   month's rent/bills, card installments, loan payments not already paid
 *   early, and budgets.
 */

export type CardPaymentInput = {
  id: number;
  name: string;
  last4: string | null;
  /** No planned/min payment and no installments: clear the whole balance. */
  payInFull: boolean;
  /** Live balance owed right now. */
  balanceOwedUsdCents: number;
  /** Card payments (transfers to the card) logged this month. */
  paidThisMonthUsdCents: number;
  /** This month's payment for an installment card (planned/min + installments). */
  paymentUsdCents: number;
  /** A payment falls due this month, or was already paid this month. */
  dueThisMonth: boolean;
  /** Due date this month, or the next due date when nothing is due this month. */
  dueDate: string;
};

export type CardPaymentRow = {
  id: number;
  name: string;
  last4: string | null;
  kind: "pay_in_full" | "installment";
  dueDate: string;
  /** Amount to pay this month (total, before subtracting what is paid). */
  amountUsdCents: number;
  paidUsdCents: number;
  leftUsdCents: number;
  /** Installment card with nothing to pay this month. */
  notDueThisMonth: boolean;
  balanceOwedUsdCents: number;
};

/**
 * Rows for the "Card payments this month" table, ordered by due date.
 * Pay-in-full: amount = live balance + what was already paid this month, so a
 * card paid down earlier still shows its full cost; left = live balance.
 * Installment: amount = this month's payment when due, else 0.
 */
export function buildCardPaymentRows(
  cards: readonly CardPaymentInput[],
): CardPaymentRow[] {
  const rows = cards.map((card): CardPaymentRow => {
    const paid = Math.max(0, Math.round(card.paidThisMonthUsdCents));
    const balance = Math.max(0, Math.round(card.balanceOwedUsdCents));
    if (card.payInFull) {
      const amount = balance + paid;
      return {
        id: card.id,
        name: card.name,
        last4: card.last4,
        kind: "pay_in_full",
        dueDate: card.dueDate,
        amountUsdCents: amount,
        paidUsdCents: paid,
        leftUsdCents: Math.max(0, amount - paid),
        notDueThisMonth: false,
        balanceOwedUsdCents: balance,
      };
    }
    const amount = card.dueThisMonth
      ? Math.max(0, Math.round(card.paymentUsdCents))
      : 0;
    return {
      id: card.id,
      name: card.name,
      last4: card.last4,
      kind: "installment",
      dueDate: card.dueDate,
      amountUsdCents: amount,
      paidUsdCents: paid,
      leftUsdCents: Math.max(0, amount - paid),
      notDueThisMonth: !card.dueThisMonth,
      balanceOwedUsdCents: balance,
    };
  });
  rows.sort(
    (a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name),
  );
  return rows;
}

export function sumCardPaymentsLeft(rows: readonly CardPaymentRow[]): number {
  return rows.reduce((sum, row) => sum + row.leftUsdCents, 0);
}

/** Budget left per category, only the positive amounts (overspent adds nothing). */
export function sumLivingMoneyLeft(
  budgets: ReadonlyArray<{ leftUsdCents: number }>,
): number {
  return budgets.reduce((sum, b) => sum + Math.max(0, Math.round(b.leftUsdCents)), 0);
}

export type ExpectedIncomeItem = {
  id: number;
  date: string; // YYYY-MM-DD
  amountUsdCents: number;
  received: boolean;
};

/**
 * Expected income in [from, to] that has not been received yet. Once an item
 * is marked received it is out of the math (the real income is in cash).
 */
export function sumExpectedIncomeUsdCents(
  items: readonly ExpectedIncomeItem[],
  from: string,
  to: string,
): number {
  return items.reduce(
    (sum, item) =>
      !item.received && item.date >= from && item.date <= to
        ? sum + Math.round(item.amountUsdCents)
        : sum,
    0,
  );
}

export type ClearCardsMath = {
  cashUsdCents: number;
  cardPaymentsLeftUsdCents: number;
  billsStillDueUsdCents: number;
  livingMoneyLeftUsdCents: number;
  incomeStillExpectedUsdCents: number;
  /** Cash − cards − bills − living + income. Negative = need to earn more. */
  resultUsdCents: number;
};

export function computeClearCardsMath(input: {
  cashUsdCents: number;
  cardPaymentsLeftUsdCents: number;
  billsStillDueUsdCents: number;
  livingMoneyLeftUsdCents: number;
  incomeStillExpectedUsdCents: number;
}): ClearCardsMath {
  return {
    ...input,
    resultUsdCents:
      input.cashUsdCents -
      input.cardPaymentsLeftUsdCents -
      input.billsStillDueUsdCents -
      input.livingMoneyLeftUsdCents +
      input.incomeStillExpectedUsdCents,
  };
}

/**
 * A loan is already paid for the next month when more payments were logged in
 * the current month than the one it owes, or a payment is dated in the next
 * month. (Each month owes one payment.)
 */
export function isLoanPaidEarly(input: {
  paymentsThisMonth: number;
  paymentsNextMonth: number;
}): boolean {
  const aheadThisMonth = Math.max(0, input.paymentsThisMonth - 1);
  return aheadThisMonth + input.paymentsNextMonth >= 1;
}

/**
 * Card payment due next month for a non-pay-in-full card. Pay-in-full cards
 * are cleared this month, so they owe nothing next month. A next payment due
 * date after the next month means it was already paid early.
 */
export function nextMonthCardPaymentUsdCents(input: {
  payInFull: boolean;
  paymentUsdCents: number;
  nextPaymentDueDate: string | null;
  nextMonthEnd: string;
}): number {
  if (input.payInFull) return 0;
  if (
    input.nextPaymentDueDate != null &&
    input.nextPaymentDueDate > input.nextMonthEnd
  ) {
    return 0;
  }
  return Math.max(0, Math.round(input.paymentUsdCents));
}

export type NextMonthLine = {
  name: string;
  amountUsdCents: number;
  /** Loans only: already paid ahead, so nothing is owed next month. */
  paidEarly?: boolean;
};

export type NextMonthPreview = {
  month: string;
  startUsdCents: number;
  expectedIncomeUsdCents: number;
  bills: NextMonthLine[];
  billsUsdCents: number;
  installments: NextMonthLine[];
  installmentsUsdCents: number;
  loans: NextMonthLine[];
  loansUsdCents: number;
  budgetsUsdCents: number;
  outflowUsdCents: number;
  /** Start + income − outflow. Negative = short. */
  resultUsdCents: number;
};

export function computeNextMonthPreview(input: {
  month: string;
  startUsdCents: number;
  expectedIncomeUsdCents: number;
  bills: NextMonthLine[];
  installments: NextMonthLine[];
  loans: NextMonthLine[];
  budgetsUsdCents: number;
}): NextMonthPreview {
  const total = (lines: NextMonthLine[]) =>
    lines.reduce((sum, line) => sum + Math.round(line.amountUsdCents), 0);
  const billsUsdCents = total(input.bills);
  const installmentsUsdCents = total(input.installments);
  const loansUsdCents = total(input.loans);
  const outflowUsdCents =
    billsUsdCents + installmentsUsdCents + loansUsdCents + input.budgetsUsdCents;
  return {
    ...input,
    billsUsdCents,
    installmentsUsdCents,
    loansUsdCents,
    outflowUsdCents,
    resultUsdCents:
      input.startUsdCents + input.expectedIncomeUsdCents - outflowUsdCents,
  };
}
