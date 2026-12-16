import { and, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { finTransactions } from "@/db/schema";
import { excludeOpeningBalance } from "@/lib/money/opening";

/**
 * Loan payments in a date range (USD cents). They count as spending (a fixed
 * cost) but have no category, so category breakdowns need them added back.
 */
export async function sumLoanPaymentsUsdCents(
  from: string,
  to: string,
): Promise<number> {
  const [agg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "loan_payment"),
        excludeOpeningBalance,
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    );
  return Math.round(Number(agg?.total ?? 0));
}
