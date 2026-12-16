import { and, asc, desc, eq, gte, inArray, lte, or } from "drizzle-orm";

import { db } from "@/db";
import {
  finAccounts,
  finCardInstallments,
  finCategories,
  finTransactions,
} from "@/db/schema";
import {
  cardPaymentDueCents,
  creditCardAvailableCents,
  creditCardBalanceOwedCents,
  creditCardUtilizationPercent,
  cardNextDueDate,
  isNothingPlanned,
  totalCreditUtilizationPercent,
} from "@/lib/money/cards";
import { excludeOpeningBalance } from "@/lib/money/opening";
import { computeAccountBalanceCents } from "@/lib/money/derived";
import type { FinTxKind } from "@/lib/money/types";
import { currentMonthKey, monthEnd, monthStart, todayStr } from "@/lib/dates";

export type CardInstallmentRow = {
  id: number;
  cardId: number;
  name: string;
  monthlyCents: number;
  monthsLeft: number;
  startDate: string;
  archived: boolean;
};

export type CreditCardRow = {
  id: number;
  name: string;
  currency: string;
  creditLimitCents: number | null;
  statementDay: number | null;
  dueDay: number | null;
  aprPct: string | null;
  minPaymentCents: number | null;
  plannedPaymentCents: number | null;
  /** Effective planned (falls back to min). */
  effectivePlannedPaymentCents: number;
  installmentsMonthlyCents: number;
  /** planned + installments for this month. */
  paymentDueCents: number;
  /** Next payment due date is in a later month: nothing is due this month. */
  noPaymentDueThisMonth: boolean;
  /** Stored next payment due date (null = based on the due day). */
  nextPaymentDueDate: string | null;
  last4: string | null;
  balanceOwedCents: number;
  availableCents: number | null;
  utilizationPercent: number | null;
  nextDueDate: string | null;
  installments: CardInstallmentRow[];
};

export type CreditCardsDashboard = {
  cards: CreditCardRow[];
  totalBalanceOwedCents: number;
  totalLimitCents: number;
  totalAvailableCents: number;
  totalUtilizationPercent: number | null;
};

export type CardChargeRow = {
  id: number;
  date: string;
  amountCents: number;
  currency: string;
  amountUsdCents: number;
  categoryName: string | null;
  note: string | null;
};

export type CardPaymentRow = {
  id: number;
  date: string;
  amountCents: number;
  currency: string;
  amountUsdCents: number;
  fromAccountName: string | null;
  note: string | null;
};

export type CreditCardDetail = {
  card: CreditCardRow;
  charges: CardChargeRow[];
  payments: CardPaymentRow[];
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

async function installmentsByCardIds(
  cardIds: number[],
): Promise<Map<number, CardInstallmentRow[]>> {
  const map = new Map<number, CardInstallmentRow[]>();
  if (cardIds.length === 0) return map;

  const rows = await db
    .select()
    .from(finCardInstallments)
    .where(
      and(
        inArray(finCardInstallments.cardId, cardIds),
        eq(finCardInstallments.archived, false),
      ),
    )
    .orderBy(asc(finCardInstallments.name));

  for (const row of rows) {
    const list = map.get(row.cardId) ?? [];
    list.push({
      id: row.id,
      cardId: row.cardId,
      name: row.name,
      monthlyCents: row.monthlyCents,
      monthsLeft: row.monthsLeft,
      startDate: row.startDate,
      archived: row.archived,
    });
    map.set(row.cardId, list);
  }
  return map;
}

function mapCardRow(
  account: typeof finAccounts.$inferSelect,
  installments: CardInstallmentRow[],
  balanceOwedCents: number,
  today: string,
): CreditCardRow {
  const installmentsMonthlyCents = installments.reduce(
    (sum, i) => sum + i.monthlyCents,
    0,
  );
  // An explicit planned payment of 0 means nothing planned (no min fallback).
  const effectivePlannedPaymentCents = isNothingPlanned(
    account.plannedPaymentCents,
  )
    ? 0
    : account.plannedPaymentCents != null && account.plannedPaymentCents > 0
      ? account.plannedPaymentCents
      : account.minPaymentCents != null && account.minPaymentCents > 0
        ? account.minPaymentCents
        : 0;
  const creditLimitCents = account.creditLimitCents;
  // Next payment due date in a later month than today: nothing due this month.
  const noPaymentDueThisMonth =
    account.nextPaymentDueDate != null &&
    account.nextPaymentDueDate.slice(0, 7) > today.slice(0, 7);
  return {
    id: account.id,
    name: account.name,
    currency: account.currency,
    creditLimitCents,
    statementDay: account.statementDay,
    dueDay: account.dueDay,
    aprPct: account.aprPct,
    minPaymentCents: account.minPaymentCents,
    plannedPaymentCents: account.plannedPaymentCents,
    effectivePlannedPaymentCents,
    installmentsMonthlyCents,
    paymentDueCents: noPaymentDueThisMonth
      ? 0
      : cardPaymentDueCents({
          plannedPaymentCents: account.plannedPaymentCents,
          minPaymentCents: account.minPaymentCents,
          installmentsMonthlyCents,
          payInFullCents: balanceOwedCents,
        }),
    noPaymentDueThisMonth,
    nextPaymentDueDate: account.nextPaymentDueDate,
    last4: account.last4,
    balanceOwedCents,
    availableCents: creditCardAvailableCents(creditLimitCents, balanceOwedCents),
    utilizationPercent: creditCardUtilizationPercent(
      creditLimitCents,
      balanceOwedCents,
    ),
    nextDueDate: cardNextDueDate({
      dueDay: account.dueDay,
      nextPaymentDueDate: account.nextPaymentDueDate,
      today,
    }),
    installments,
  };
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

  const installmentsMap = await installmentsByCardIds(
    accounts.map((a) => a.id),
  );

  const cards: CreditCardRow[] = [];
  for (const account of accounts) {
    const ledger = await ledgerBalanceForAccount(
      account.id,
      account.openingBalanceCents,
    );
    cards.push(
      mapCardRow(
        account,
        installmentsMap.get(account.id) ?? [],
        creditCardBalanceOwedCents(ledger),
        today,
      ),
    );
  }

  const totalBalanceOwedCents = cards.reduce(
    (sum, c) => sum + c.balanceOwedCents,
    0,
  );
  const totalLimitCents = cards.reduce(
    (sum, c) =>
      sum +
      (c.creditLimitCents != null && c.creditLimitCents > 0
        ? c.creditLimitCents
        : 0),
    0,
  );
  const totalAvailableCents = Math.max(
    0,
    totalLimitCents - totalBalanceOwedCents,
  );

  return {
    cards,
    totalBalanceOwedCents,
    totalLimitCents,
    totalAvailableCents,
    totalUtilizationPercent: totalCreditUtilizationPercent(cards),
  };
}

export async function getCreditCardDetail(
  cardId: number,
  today: string = todayStr(),
): Promise<CreditCardDetail | null> {
  const [account] = await db
    .select()
    .from(finAccounts)
    .where(
      and(
        eq(finAccounts.id, cardId),
        eq(finAccounts.type, "credit_card"),
        eq(finAccounts.archived, false),
      ),
    )
    .limit(1);
  if (!account) return null;

  const installmentsMap = await installmentsByCardIds([cardId]);
  const ledger = await ledgerBalanceForAccount(
    account.id,
    account.openingBalanceCents,
  );
  const card = mapCardRow(
    account,
    installmentsMap.get(cardId) ?? [],
    creditCardBalanceOwedCents(ledger),
    today,
  );

  const month = currentMonthKey();
  const from = monthStart(addMonthsSafe(month, -2));
  const to = monthEnd(month);

  const fromAccount = db
    .select({ id: finAccounts.id, name: finAccounts.name })
    .from(finAccounts)
    .as("from_account");

  const chargeRows = await db
    .select({
      id: finTransactions.id,
      date: finTransactions.date,
      amountCents: finTransactions.amountCents,
      currency: finTransactions.currency,
      amountUsdCents: finTransactions.amountUsdCents,
      note: finTransactions.note,
      categoryName: finCategories.name,
    })
    .from(finTransactions)
    .leftJoin(
      finCategories,
      eq(finTransactions.categoryId, finCategories.id),
    )
    .where(
      and(
        eq(finTransactions.accountId, cardId),
        eq(finTransactions.kind, "expense"),
        excludeOpeningBalance,
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    )
    .orderBy(desc(finTransactions.date), desc(finTransactions.id))
    .limit(40);

  const paymentRows = await db
    .select({
      id: finTransactions.id,
      date: finTransactions.date,
      amountCents: finTransactions.amountCents,
      currency: finTransactions.currency,
      amountUsdCents: finTransactions.amountUsdCents,
      note: finTransactions.note,
      fromAccountName: fromAccount.name,
    })
    .from(finTransactions)
    .leftJoin(fromAccount, eq(finTransactions.accountId, fromAccount.id))
    .where(
      and(
        eq(finTransactions.toAccountId, cardId),
        eq(finTransactions.kind, "transfer"),
      ),
    )
    .orderBy(desc(finTransactions.date), desc(finTransactions.id))
    .limit(40);

  return {
    card,
    charges: chargeRows.map((r) => ({
      id: r.id,
      date: r.date,
      amountCents: r.amountCents,
      currency: r.currency,
      amountUsdCents: r.amountUsdCents,
      categoryName: r.categoryName,
      note: r.note,
    })),
    payments: paymentRows.map((r) => ({
      id: r.id,
      date: r.date,
      amountCents: r.amountCents,
      currency: r.currency,
      amountUsdCents: r.amountUsdCents,
      fromAccountName: r.fromAccountName,
      note: r.note,
    })),
  };
}

function addMonthsSafe(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  const yy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${yy}-${mm}`;
}

export async function listCardInstallments(
  cardId: number,
  options?: { includeArchived?: boolean },
): Promise<CardInstallmentRow[]> {
  const rows = await db
    .select()
    .from(finCardInstallments)
    .where(
      options?.includeArchived
        ? eq(finCardInstallments.cardId, cardId)
        : and(
            eq(finCardInstallments.cardId, cardId),
            eq(finCardInstallments.archived, false),
          ),
    )
    .orderBy(asc(finCardInstallments.archived), asc(finCardInstallments.name));

  return rows.map((row) => ({
    id: row.id,
    cardId: row.cardId,
    name: row.name,
    monthlyCents: row.monthlyCents,
    monthsLeft: row.monthsLeft,
    startDate: row.startDate,
    archived: row.archived,
  }));
}
