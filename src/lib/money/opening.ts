import { and, eq, inArray, type SQL } from "drizzle-orm";

import { finTransactions } from "@/db/schema";

/**
 * Query condition that leaves opening-balance entries out of income/spending
 * aggregations (month summary, budgets, plan totals, alerts).
 *
 * Opening-balance entries still count in account balances: balance queries must
 * NOT use this condition.
 */
export const excludeOpeningBalance = eq(finTransactions.isOpeningBalance, false);

/** Transaction kinds that count as spending: purchases and loan payments. */
export const SPENDING_KINDS = ["expense", "loan_payment"] as const;

/**
 * Condition for the month summary / Transactions totals.
 *
 * - income: income entries.
 * - expense (spending): purchases plus loan payments (a fixed cost).
 *
 * Card payments are transfers (cash → card) and are never counted: the card
 * purchase was already counted as spending on its purchase date. Opening
 * balances never count. Card purchases keep their own `expense` row, so a
 * purchase is counted exactly once.
 */
export function summaryTransactions(kind: "income" | "expense"): SQL {
  const kindCondition =
    kind === "income"
      ? eq(finTransactions.kind, "income")
      : inArray(finTransactions.kind, [...SPENDING_KINDS]);
  return and(kindCondition, excludeOpeningBalance) as SQL;
}

/** Pure counterpart of `summaryTransactions` for in-memory rows. */
export function countsTowardSummary(
  tx: { kind: string; isOpeningBalance: boolean },
  kind: "income" | "expense",
): boolean {
  if (tx.isOpeningBalance) return false;
  if (kind === "income") return tx.kind === "income";
  return (SPENDING_KINDS as readonly string[]).includes(tx.kind);
}
