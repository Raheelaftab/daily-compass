import { asc, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { finAccounts, finLoans, finTransactions } from "@/db/schema";
import { getLoanDerived, type LoanDerived } from "@/lib/money/queries";
import { formatMoney } from "@/lib/money/format";

export type FinLoanRow = {
  id: number;
  name: string;
  lender: string | null;
  direction: "i_owe" | "owed_to_me";
  principalCents: number;
  currency: string;
  startDate: string | null;
  interestRatePct: string | null;
  plannedMonthlyPaymentCents: number | null;
  dueDay: number | null;
  active: boolean;
  notes: string | null;
  derived: LoanDerived;
};

export type FinLoanPaymentRow = {
  id: number;
  date: string;
  amountCents: number;
  currency: string;
  amountUsdCents: number;
  accountId: number | null;
  accountName: string | null;
  note: string | null;
};

export async function listFinLoans(options?: {
  activeOnly?: boolean;
}): Promise<FinLoanRow[]> {
  const rows = await db
    .select()
    .from(finLoans)
    .where(options?.activeOnly ? eq(finLoans.active, true) : undefined)
    .orderBy(asc(finLoans.name));

  const result: FinLoanRow[] = [];
  for (const row of rows) {
    const derived = await getLoanDerived(row.id);
    if (!derived) continue;
    result.push({
      id: row.id,
      name: row.name,
      lender: row.lender,
      direction: row.direction === "owed_to_me" ? "owed_to_me" : "i_owe",
      principalCents: row.principalCents,
      currency: row.currency,
      startDate: row.startDate,
      interestRatePct: row.interestRatePct,
      plannedMonthlyPaymentCents: row.plannedMonthlyPaymentCents,
      dueDay: row.dueDay,
      active: row.active,
      notes: row.notes,
      derived,
    });
  }
  return result;
}

export async function getFinLoanDetail(loanId: number): Promise<{
  loan: FinLoanRow;
  payments: FinLoanPaymentRow[];
} | null> {
  const [row] = await db
    .select()
    .from(finLoans)
    .where(eq(finLoans.id, loanId))
    .limit(1);
  if (!row) return null;

  const derived = await getLoanDerived(row.id);
  if (!derived) return null;

  const payments = await db
    .select({
      id: finTransactions.id,
      date: finTransactions.date,
      amountCents: finTransactions.amountCents,
      currency: finTransactions.currency,
      amountUsdCents: finTransactions.amountUsdCents,
      accountId: finTransactions.accountId,
      accountName: finAccounts.name,
      note: finTransactions.note,
    })
    .from(finTransactions)
    .leftJoin(finAccounts, eq(finTransactions.accountId, finAccounts.id))
    .where(eq(finTransactions.loanId, loanId))
    .orderBy(desc(finTransactions.date), desc(finTransactions.id));

  return {
    loan: {
      id: row.id,
      name: row.name,
      lender: row.lender,
      direction: row.direction === "owed_to_me" ? "owed_to_me" : "i_owe",
      principalCents: row.principalCents,
      currency: row.currency,
      startDate: row.startDate,
      interestRatePct: row.interestRatePct,
      plannedMonthlyPaymentCents: row.plannedMonthlyPaymentCents,
      dueDay: row.dueDay,
      active: row.active,
      notes: row.notes,
      derived,
    },
    payments: payments.map((p) => ({
      id: p.id,
      date: p.date,
      amountCents: p.amountCents,
      currency: p.currency,
      amountUsdCents: p.amountUsdCents,
      accountId: p.accountId,
      accountName: p.accountName,
      note: p.note,
    })),
  };
}

export function formatPayoffMonth(monthKey: string | null): string {
  if (!monthKey) return "—";
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return monthKey;
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return label;
}

export function loanRemainingLabel(loan: FinLoanRow): string {
  return formatMoney(loan.derived.remainingCents, loan.currency);
}
