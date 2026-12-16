import { and, asc, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { finExpectedIncome } from "@/db/schema";

export type ExpectedIncomeRow = {
  id: number;
  date: string;
  amountUsdCents: number;
  note: string | null;
  received: boolean;
};

/** Expected paychecks dated in [from, to], oldest first. */
export async function listExpectedIncome(
  from: string,
  to: string,
): Promise<ExpectedIncomeRow[]> {
  const rows = await db
    .select({
      id: finExpectedIncome.id,
      date: finExpectedIncome.date,
      amountCents: finExpectedIncome.amountCents,
      note: finExpectedIncome.note,
      received: finExpectedIncome.received,
    })
    .from(finExpectedIncome)
    .where(and(gte(finExpectedIncome.date, from), lte(finExpectedIncome.date, to)))
    .orderBy(asc(finExpectedIncome.date), asc(finExpectedIncome.id));
  return rows.map((row) => ({
    id: row.id,
    date: row.date,
    amountUsdCents: Math.round(row.amountCents),
    note: row.note,
    received: row.received,
  }));
}

export async function createExpectedIncome(input: {
  date: string;
  amountCents: number;
  note: string | null;
}): Promise<void> {
  await db.insert(finExpectedIncome).values({
    date: input.date,
    amountCents: input.amountCents,
    note: input.note,
  });
}

/** Mark received (or undo). Returns false when the paycheck does not exist. */
export async function setExpectedIncomeReceived(
  id: number,
  received: boolean,
): Promise<boolean> {
  const updated = await db
    .update(finExpectedIncome)
    .set({ received, receivedAt: received ? sql`now()` : null })
    .where(eq(finExpectedIncome.id, id))
    .returning({ id: finExpectedIncome.id });
  return updated.length > 0;
}

export async function deleteExpectedIncome(id: number): Promise<boolean> {
  const deleted = await db
    .delete(finExpectedIncome)
    .where(eq(finExpectedIncome.id, id))
    .returning({ id: finExpectedIncome.id });
  return deleted.length > 0;
}
