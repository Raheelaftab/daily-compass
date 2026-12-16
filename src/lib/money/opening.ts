import { eq } from "drizzle-orm";

import { finTransactions } from "@/db/schema";

/**
 * Query condition that leaves opening-balance entries out of income/spending
 * aggregations (month summary, budgets, plan totals, alerts).
 *
 * Opening-balance entries still count in account balances: balance queries must
 * NOT use this condition.
 */
export const excludeOpeningBalance = eq(finTransactions.isOpeningBalance, false);
