import { asc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { finCategories, finCategoryRules, finTransactions } from "@/db/schema";
import type { CategoryRule } from "@/lib/money/csv-import";

export async function listFinCategoryRules(): Promise<
  Array<CategoryRule & { id: number; categoryName: string }>
> {
  const rows = await db
    .select({
      id: finCategoryRules.id,
      pattern: finCategoryRules.pattern,
      categoryId: finCategoryRules.categoryId,
      categoryName: finCategories.name,
    })
    .from(finCategoryRules)
    .innerJoin(
      finCategories,
      eq(finCategoryRules.categoryId, finCategories.id),
    )
    .orderBy(asc(finCategoryRules.id));
  return rows;
}

export async function listExistingImportHashes(
  hashes: string[],
): Promise<Set<string>> {
  if (hashes.length === 0) return new Set();
  const rows = await db
    .select({ importHash: finTransactions.importHash })
    .from(finTransactions)
    .where(inArray(finTransactions.importHash, hashes));
  return new Set(rows.map((r) => r.importHash).filter(Boolean) as string[]);
}
