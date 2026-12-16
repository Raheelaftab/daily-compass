import { and, eq, inArray, or } from "drizzle-orm";

import { db } from "@/db";
import { finAccounts, finTransactions } from "@/db/schema";
import { computeAccountBalanceCents } from "@/lib/money/derived";
import { convertAmountToUsdCents, type FxRates } from "@/lib/money/fx";
import type { CashAccountLine } from "@/lib/money/right-now";
import type { FinTxKind } from "@/lib/money/types";

/** Account types that hold cash (everything except credit cards). */
export const CASH_ACCOUNT_TYPES = ["checking", "savings", "cash"] as const;

/**
 * Current balance of each cash account (USD cents):
 * opening balance + income − cash spending − card payments (transfers out)
 * − loan payments − bills paid from that account. Opening-balance entries
 * count here: they set the starting balance.
 */
export async function listCashAccountBalances(
  rates: FxRates,
): Promise<CashAccountLine[]> {
  const accounts = await db
    .select()
    .from(finAccounts)
    .where(
      and(
        inArray(finAccounts.type, [...CASH_ACCOUNT_TYPES]),
        eq(finAccounts.archived, false),
      ),
    )
    .orderBy(finAccounts.id);
  if (accounts.length === 0) return [];

  const ids = accounts.map((a) => a.id);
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
        inArray(finTransactions.accountId, ids),
        inArray(finTransactions.toAccountId, ids),
      ),
    );

  const movements = rows.map((row) => ({
    kind: row.kind as FinTxKind,
    amountCents: row.amountCents,
    accountId: row.accountId,
    toAccountId: row.toAccountId,
  }));

  return accounts.map((account) => {
    const balanceCents = computeAccountBalanceCents(
      account.openingBalanceCents,
      movements,
      account.id,
    );
    return {
      id: account.id,
      name: account.name,
      type: account.type,
      balanceUsdCents: convertAmountToUsdCents(
        balanceCents,
        account.currency,
        rates,
      ),
    };
  });
}
