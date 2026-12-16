import { and, eq, gte, lte, or, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  finAccounts,
  finGoals,
  finLoans,
  finSettings,
  finTransactions,
} from "@/db/schema";
import { addMonths, monthEnd, monthStart, todayStr } from "@/lib/dates";
import { excludeOpeningBalance } from "@/lib/money/opening";
import {
  computeAccountBalanceCents,
  computeGoalProgress,
  computeGoalProgressPercent,
  computeLoanRemainingCents,
  projectLoanPayoffMonth,
  type BalanceMovement,
  type LoanPaymentMonthBucket,
} from "@/lib/money/derived";
import {
  DEFAULT_FX_RATES,
  parseFxRate,
  type FxRates,
} from "@/lib/money/fx";
import type { FinTxKind } from "@/lib/money/types";

export type FinSettingsRow = {
  id: number;
  defaultCurrency: string;
  rates: FxRates;
  monthStartDay: number;
};

/** Ensure the single fin_settings row exists and return FX rates. */
export async function getOrCreateFinSettings(): Promise<FinSettingsRow> {
  const [existing] = await db.select().from(finSettings).limit(1);
  if (existing) {
    return {
      id: existing.id,
      defaultCurrency: existing.defaultCurrency ?? "USD",
      rates: {
        aedToUsd: parseFxRate(existing.aedToUsd) || DEFAULT_FX_RATES.aedToUsd,
        pkrToUsd: parseFxRate(existing.pkrToUsd) || DEFAULT_FX_RATES.pkrToUsd,
      },
      monthStartDay: existing.monthStartDay ?? 1,
    };
  }

  const [created] = await db
    .insert(finSettings)
    .values({ id: 1 })
    .returning();

  return {
    id: created.id,
    defaultCurrency: created.defaultCurrency ?? "USD",
    rates: {
      aedToUsd: parseFxRate(created.aedToUsd) || DEFAULT_FX_RATES.aedToUsd,
      pkrToUsd: parseFxRate(created.pkrToUsd) || DEFAULT_FX_RATES.pkrToUsd,
    },
    monthStartDay: created.monthStartDay ?? 1,
  };
}

/** Current balance for one account (account currency cents). */
export async function getAccountBalanceCents(
  accountId: number,
): Promise<number | null> {
  const [account] = await db
    .select()
    .from(finAccounts)
    .where(eq(finAccounts.id, accountId))
    .limit(1);
  if (!account) return null;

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

  const movements: BalanceMovement[] = rows.map((row) => ({
    kind: row.kind as FinTxKind,
    amountCents: row.amountCents,
    accountId: row.accountId,
    toAccountId: row.toAccountId,
  }));

  return computeAccountBalanceCents(
    account.openingBalanceCents,
    movements,
    accountId,
  );
}

export type LoanDerived = {
  loanId: number;
  remainingCents: number;
  paidCents: number;
  paidPercent: number;
  projectedPayoffMonth: string | null;
};

/** Remaining balance + projected payoff for a loan. */
export async function getLoanDerived(
  loanId: number,
  asOfDate: string = todayStr(),
): Promise<LoanDerived | null> {
  const [loan] = await db
    .select()
    .from(finLoans)
    .where(eq(finLoans.id, loanId))
    .limit(1);
  if (!loan) return null;

  const payments = await db
    .select({
      amountCents: finTransactions.amountCents,
      date: finTransactions.date,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "loan_payment"),
        eq(finTransactions.loanId, loanId),
      ),
    );

  const paymentAmounts = payments.map((p) => p.amountCents);
  const remainingCents = computeLoanRemainingCents(
    loan.principalCents,
    paymentAmounts,
  );
  const paidCents = Math.round(loan.principalCents) - remainingCents;
  const paidPercent =
    loan.principalCents > 0
      ? Math.round((paidCents / loan.principalCents) * 100)
      : 0;

  const asOfMonth = asOfDate.slice(0, 7);
  const windowStart = monthStart(addMonths(asOfMonth, -2));
  const windowEnd = monthEnd(asOfMonth);

  const buckets = new Map<string, number>();
  for (const payment of payments) {
    if (payment.date < windowStart || payment.date > windowEnd) continue;
    const month = payment.date.slice(0, 7);
    buckets.set(month, (buckets.get(month) ?? 0) + payment.amountCents);
  }
  const paymentsByMonth: LoanPaymentMonthBucket[] = [...buckets.entries()].map(
    ([month, totalCents]) => ({ month, totalCents }),
  );

  return {
    loanId,
    remainingCents,
    paidCents,
    paidPercent,
    projectedPayoffMonth: projectLoanPayoffMonth({
      remainingCents,
      paymentsByMonth,
      plannedMonthlyPaymentCents: loan.plannedMonthlyPaymentCents,
      asOfDate,
    }),
  };
}

export type GoalDerived = {
  goalId: number;
  contributedCents: number;
  targetCents: number;
  progress: number;
  progressPercent: number;
};

/** Goal contribution total and progress. */
export async function getGoalDerived(
  goalId: number,
): Promise<GoalDerived | null> {
  const [goal] = await db
    .select()
    .from(finGoals)
    .where(eq(finGoals.id, goalId))
    .limit(1);
  if (!goal) return null;

  const [agg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "goal_contribution"),
        eq(finTransactions.goalId, goalId),
      ),
    );

  const contributedCents = Math.round(Number(agg?.total ?? 0));
  return {
    goalId,
    contributedCents,
    targetCents: goal.targetCents,
    progress: computeGoalProgress(contributedCents, goal.targetCents),
    progressPercent: computeGoalProgressPercent(
      contributedCents,
      goal.targetCents,
    ),
  };
}

/** Sum USD cents for a kind between two dates (inclusive). */
export async function sumUsdCentsByKind(input: {
  kind: FinTxKind;
  from: string;
  to: string;
}): Promise<number> {
  const [agg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, input.kind),
        excludeOpeningBalance,
        gte(finTransactions.date, input.from),
        lte(finTransactions.date, input.to),
      ),
    );
  return Math.round(Number(agg?.total ?? 0));
}
