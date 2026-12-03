import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { finMonthPlans } from "@/db/schema";

export type SavedMonthPlan = {
  month: string;
  content: string;
  updatedAt: Date | null;
};

/** Written plan for a month (YYYY-MM), or null when none was saved. */
export async function getSavedMonthPlan(
  month: string,
): Promise<SavedMonthPlan | null> {
  const [row] = await db
    .select({
      month: finMonthPlans.month,
      content: finMonthPlans.content,
      updatedAt: finMonthPlans.updatedAt,
    })
    .from(finMonthPlans)
    .where(eq(finMonthPlans.month, month))
    .limit(1);
  return row ?? null;
}

/** Create or replace the written plan for a month. */
export async function upsertSavedMonthPlan(
  month: string,
  content: string,
): Promise<SavedMonthPlan> {
  const [row] = await db
    .insert(finMonthPlans)
    .values({ month, content })
    .onConflictDoUpdate({
      target: finMonthPlans.month,
      set: { content, updatedAt: sql`now()` },
    })
    .returning({
      month: finMonthPlans.month,
      content: finMonthPlans.content,
      updatedAt: finMonthPlans.updatedAt,
    });
  return row;
}
