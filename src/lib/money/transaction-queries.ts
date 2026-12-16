import { and, desc, eq, gte, ilike, inArray, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  finAccounts,
  finCategories,
  finTransactions,
} from "@/db/schema";
import {
  currentMonthKey,
  isMonthKey,
  monthEnd,
  monthStart,
} from "@/lib/dates";

export type FinAccountOption = {
  id: number;
  name: string;
  type: string;
  currency: string;
};

export type FinCategoryOption = {
  id: number;
  name: string;
  kind: string;
  costType: string | null;
};

export type FinTransactionRow = {
  id: number;
  date: string;
  kind: string;
  amountCents: number;
  currency: string;
  amountUsdCents: number;
  accountId: number | null;
  accountName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  note: string | null;
  source: string;
  isOpeningBalance: boolean;
};

export type FinTransactionFilters = {
  month?: string;
  kind?: "income" | "expense" | "all";
  categoryId?: number;
  accountId?: number;
  q?: string;
};

export type FinTransactionListResult = {
  rows: FinTransactionRow[];
  totals: {
    incomeUsdCents: number;
    expenseUsdCents: number;
    netUsdCents: number;
  };
  filters: Required<Pick<FinTransactionFilters, "month" | "kind">> &
    FinTransactionFilters;
};

export async function listFinAccounts(): Promise<FinAccountOption[]> {
  return db
    .select({
      id: finAccounts.id,
      name: finAccounts.name,
      type: finAccounts.type,
      currency: finAccounts.currency,
    })
    .from(finAccounts)
    .where(eq(finAccounts.archived, false))
    .orderBy(finAccounts.id);
}

export async function listFinCategories(
  kind?: "income" | "expense",
): Promise<FinCategoryOption[]> {
  const rows = await db
    .select({
      id: finCategories.id,
      name: finCategories.name,
      kind: finCategories.kind,
      costType: finCategories.costType,
    })
    .from(finCategories)
    .where(
      kind
        ? and(eq(finCategories.archived, false), eq(finCategories.kind, kind))
        : eq(finCategories.archived, false),
    )
    .orderBy(finCategories.kind, finCategories.name);
  return rows;
}

/** Categories used recently for a kind, then remaining categories. */
export async function listCategoriesRecentFirst(
  kind: "income" | "expense",
): Promise<FinCategoryOption[]> {
  const all = await listFinCategories(kind);
  const recent = await db
    .select({
      categoryId: finTransactions.categoryId,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, kind),
        sql`${finTransactions.categoryId} is not null`,
      ),
    )
    .orderBy(desc(finTransactions.date), desc(finTransactions.id))
    .limit(40);

  const seen = new Set<number>();
  const orderedIds: number[] = [];
  for (const row of recent) {
    if (row.categoryId == null || seen.has(row.categoryId)) continue;
    seen.add(row.categoryId);
    orderedIds.push(row.categoryId);
  }

  const byId = new Map(all.map((c) => [c.id, c]));
  const result: FinCategoryOption[] = [];
  for (const id of orderedIds) {
    const cat = byId.get(id);
    if (cat) result.push(cat);
  }
  for (const cat of all) {
    if (!seen.has(cat.id)) result.push(cat);
  }
  return result;
}

export async function listFinTransactions(
  filters: FinTransactionFilters = {},
): Promise<FinTransactionListResult> {
  const month =
    filters.month && isMonthKey(filters.month)
      ? filters.month
      : currentMonthKey();
  const kind = filters.kind ?? "all";
  const from = monthStart(month);
  const to = monthEnd(month);

  const conditions = [
    gte(finTransactions.date, from),
    lte(finTransactions.date, to),
  ];

  if (kind === "income" || kind === "expense") {
    conditions.push(eq(finTransactions.kind, kind));
  } else {
    conditions.push(inArray(finTransactions.kind, ["income", "expense"]));
  }

  if (filters.categoryId != null) {
    conditions.push(eq(finTransactions.categoryId, filters.categoryId));
  }
  if (filters.accountId != null) {
    conditions.push(eq(finTransactions.accountId, filters.accountId));
  }
  if (filters.q?.trim()) {
    conditions.push(ilike(finTransactions.note, `%${filters.q.trim()}%`));
  }

  const rows = await db
    .select({
      id: finTransactions.id,
      date: finTransactions.date,
      kind: finTransactions.kind,
      amountCents: finTransactions.amountCents,
      currency: finTransactions.currency,
      amountUsdCents: finTransactions.amountUsdCents,
      accountId: finTransactions.accountId,
      accountName: finAccounts.name,
      categoryId: finTransactions.categoryId,
      categoryName: finCategories.name,
      note: finTransactions.note,
      source: finTransactions.source,
      isOpeningBalance: finTransactions.isOpeningBalance,
    })
    .from(finTransactions)
    .leftJoin(finAccounts, eq(finTransactions.accountId, finAccounts.id))
    .leftJoin(
      finCategories,
      eq(finTransactions.categoryId, finCategories.id),
    )
    .where(and(...conditions))
    .orderBy(desc(finTransactions.date), desc(finTransactions.id));

  let incomeUsdCents = 0;
  let expenseUsdCents = 0;
  for (const row of rows) {
    // Opening balances are listed but are not income/spending.
    if (row.isOpeningBalance) continue;
    if (row.kind === "income") incomeUsdCents += row.amountUsdCents;
    if (row.kind === "expense") expenseUsdCents += row.amountUsdCents;
  }

  return {
    rows,
    totals: {
      incomeUsdCents,
      expenseUsdCents,
      netUsdCents: incomeUsdCents - expenseUsdCents,
    },
    filters: {
      month,
      kind,
      categoryId: filters.categoryId,
      accountId: filters.accountId,
      q: filters.q,
    },
  };
}

export async function getFinTransactionById(
  id: number,
): Promise<FinTransactionRow | null> {
  const [row] = await db
    .select({
      id: finTransactions.id,
      date: finTransactions.date,
      kind: finTransactions.kind,
      amountCents: finTransactions.amountCents,
      currency: finTransactions.currency,
      amountUsdCents: finTransactions.amountUsdCents,
      accountId: finTransactions.accountId,
      accountName: finAccounts.name,
      categoryId: finTransactions.categoryId,
      categoryName: finCategories.name,
      note: finTransactions.note,
      source: finTransactions.source,
      isOpeningBalance: finTransactions.isOpeningBalance,
    })
    .from(finTransactions)
    .leftJoin(finAccounts, eq(finTransactions.accountId, finAccounts.id))
    .leftJoin(
      finCategories,
      eq(finTransactions.categoryId, finCategories.id),
    )
    .where(eq(finTransactions.id, id))
    .limit(1);
  return row ?? null;
}
