import { and, eq, or } from "drizzle-orm";

import { db } from "@/db";
import { finAccounts, finTransactions } from "@/db/schema";
import {
  creditCardAvailableCents,
  creditCardBalanceOwedCents,
  creditCardUtilizationPercent,
  nextCardDueDate,
  totalCreditUtilizationPercent,
} from "@/lib/money/cards";
import { computeAccountBalanceCents } from "@/lib/money/derived";
import type { FinTxKind } from "@/lib/money/types";
import { todayStr } from "@/lib/dates";

export type CreditCardRow = {
  id: number;
  name: string;
  currency: string;
  creditLimitCents: number | null;
  statementDay: number | null;
  dueDay: number | null;
  aprPct: string | null;
  minPaymentCents: number | null;
  last4: string | null;
  balanceOwedCents: number;
  availableCents: number | null;
  utilizationPercent: number | null;
  nextDueDate: string | null;
};

export type CreditCardsDashboard = {
  cards: CreditCardRow[];
  totalBalanceOwedCents: number;
  totalLimitCents: number;
  totalAvailableCents: number;
  totalUtilizationPercent: number | null;
};

async function ledgerBalanceForAccount(
  accountId: number,
  openingBalanceCents: number,
): Promise<number> {
  const rows = await db
    .select({
      kind: finTransactions.kind,
      amountCents: finTransactions.amountCents,
      accountId: finTransactions.accountId,
      toAccountId: finTransactions.toAccountId,
    })
    .from(finTransactions)
    .where(
      or(
        eq(finTransactions.accountId, accountId),
        eq(finTransactions.toAccountId, accountId),
      ),
    );

  return computeAccountBalanceCents(
    openingBalanceCents,
    rows.map((row) => ({
      kind: row.kind as FinTxKind,
      amountCents: row.amountCents,
      accountId: row.accountId,
      toAccountId: row.toAccountId,
    })),
    accountId,
  );
}

export async function listCreditCards(
  today: string = todayStr(),
): Promise<CreditCardsDashboard> {
  const accounts = await db
    .select()
    .from(finAccounts)
    .where(
      and(
        eq(finAccounts.type, "credit_card"),
        eq(finAccounts.archived, false),
      ),
    )
    .orderBy(finAccounts.name);

  const cards: CreditCardRow[] = [];
  for (const account of accounts) {
    const ledger = await ledgerBalanceForAccount(
      account.id,
      account.openingBalanceCents,
    );
    const balanceOwedCents = creditCardBalanceOwedCents(ledger);
    const creditLimitCents = account.creditLimitCents;
    cards.push({
      id: account.id,
      name: account.name,
      currency: account.currency,
      creditLimitCents,
      statementDay: account.statementDay,
      dueDay: account.dueDay,
      aprPct: account.aprPct,
      minPaymentCents: account.minPaymentCents,
      last4: account.last4,
      balanceOwedCents,
      availableCents: creditCardAvailableCents(creditLimitCents, balanceOwedCents),
      utilizationPercent: creditCardUtilizationPercent(
        creditLimitCents,
        balanceOwedCents,
      ),
      nextDueDate:
        account.dueDay != null ? nextCardDueDate(account.dueDay, today) : null,
    });
  }

  const totalBalanceOwedCents = cards.reduce(
    (sum, c) => sum + c.balanceOwedCents,
    0,
  );
  const totalLimitCents = cards.reduce(
    (sum, c) => sum + (c.creditLimitCents != null && c.creditLimitCents > 0
      ? c.creditLimitCents
      : 0),
    0,
  );
  const totalAvailableCents = Math.max(0, totalLimitCents - totalBalanceOwedCents);

  return {
    cards,
    totalBalanceOwedCents,
    totalLimitCents,
    totalAvailableCents,
    totalUtilizationPercent: totalCreditUtilizationPercent(cards),
  };
}
