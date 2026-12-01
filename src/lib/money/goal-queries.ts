import { asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { finGoals } from "@/db/schema";
import { getGoalDerived, type GoalDerived } from "@/lib/money/queries";

export type FinGoalRow = {
  id: number;
  name: string;
  targetCents: number;
  currency: string;
  targetDate: string | null;
  active: boolean;
  derived: GoalDerived;
};

export async function listFinGoals(options?: {
  activeOnly?: boolean;
}): Promise<FinGoalRow[]> {
  const rows = await db
    .select()
    .from(finGoals)
    .where(options?.activeOnly ? eq(finGoals.active, true) : undefined)
    .orderBy(asc(finGoals.name));

  const result: FinGoalRow[] = [];
  for (const row of rows) {
    const derived = await getGoalDerived(row.id);
    if (!derived) continue;
    result.push({
      id: row.id,
      name: row.name,
      targetCents: row.targetCents,
      currency: row.currency,
      targetDate: row.targetDate,
      active: row.active,
      derived,
    });
  }
  return result;
}

export async function getFinGoalById(
  goalId: number,
): Promise<FinGoalRow | null> {
  const [row] = await db
    .select()
    .from(finGoals)
    .where(eq(finGoals.id, goalId))
    .limit(1);
  if (!row) return null;
  const derived = await getGoalDerived(row.id);
  if (!derived) return null;
  return {
    id: row.id,
    name: row.name,
    targetCents: row.targetCents,
    currency: row.currency,
    targetDate: row.targetDate,
    active: row.active,
    derived,
  };
}
