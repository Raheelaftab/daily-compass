import { asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { finCategories } from "@/db/schema";

export type FinCategorySettingsRow = {
  id: number;
  name: string;
  kind: string;
  costType: string | null;
  monthlyBudgetCents: number | null;
  archived: boolean;
};

/** All categories for settings (includes archived). */
export async function listFinCategoriesForSettings(): Promise<
  FinCategorySettingsRow[]
> {
  return db
    .select({
      id: finCategories.id,
      name: finCategories.name,
      kind: finCategories.kind,
      costType: finCategories.costType,
      monthlyBudgetCents: finCategories.monthlyBudgetCents,
      archived: finCategories.archived,
    })
    .from(finCategories)
    .orderBy(
      asc(finCategories.archived),
      asc(finCategories.kind),
      asc(finCategories.name),
    );
}

export async function getFinCategoryById(
  id: number,
): Promise<FinCategorySettingsRow | null> {
  const [row] = await db
    .select({
      id: finCategories.id,
      name: finCategories.name,
      kind: finCategories.kind,
      costType: finCategories.costType,
      monthlyBudgetCents: finCategories.monthlyBudgetCents,
      archived: finCategories.archived,
    })
    .from(finCategories)
    .where(eq(finCategories.id, id))
    .limit(1);
  return row ?? null;
}
