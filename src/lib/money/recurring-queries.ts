import { and, asc, eq, lte } from "drizzle-orm";

import { db } from "@/db";
import {
  finAccounts,
  finCategories,
  finRecurring,
} from "@/db/schema";
import { addDays, todayStr } from "@/lib/dates";
import {
  monthlyEquivalentCents,
  type RecurringCycle,
  type RecurringType,
} from "@/lib/money/recurring";
import { convertAmountToUsdCents } from "@/lib/money/fx";
import { getOrCreateFinSettings } from "@/lib/money/queries";

export type FinRecurringRow = {
  id: number;
  name: string;
  type: RecurringType;
  kind: "income" | "expense";
  amountCents: number;
  currency: string;
  cycle: RecurringCycle;
  nextDate: string;
  categoryId: number | null;
  categoryName: string | null;
  accountId: number | null;
  accountName: string | null;
  remindDaysBefore: number;
  autoLog: boolean;
  active: boolean;
  notes: string | null;
  monthlyEquivalentCents: number;
  monthlyEquivalentUsdCents: number;
};

export type FinRecurringListResult = {
  rows: FinRecurringRow[];
  totals: {
    subscriptionsMonthlyUsdCents: number;
    billsMonthlyUsdCents: number;
    incomeMonthlyUsdCents: number;
  };
};

function kindForType(type: RecurringType): "income" | "expense" {
  return type === "income" ? "income" : "expense";
}

export async function listFinRecurring(options?: {
  activeOnly?: boolean;
}): Promise<FinRecurringListResult> {
  const settings = await getOrCreateFinSettings();
  const rows = await db
    .select({
      id: finRecurring.id,
      name: finRecurring.name,
      type: finRecurring.type,
      kind: finRecurring.kind,
      amountCents: finRecurring.amountCents,
      currency: finRecurring.currency,
      cycle: finRecurring.cycle,
      nextDate: finRecurring.nextDate,
      categoryId: finRecurring.categoryId,
      categoryName: finCategories.name,
      accountId: finRecurring.accountId,
      accountName: finAccounts.name,
      remindDaysBefore: finRecurring.remindDaysBefore,
      autoLog: finRecurring.autoLog,
      active: finRecurring.active,
      notes: finRecurring.notes,
    })
    .from(finRecurring)
    .leftJoin(finCategories, eq(finRecurring.categoryId, finCategories.id))
    .leftJoin(finAccounts, eq(finRecurring.accountId, finAccounts.id))
    .where(
      options?.activeOnly ? eq(finRecurring.active, true) : undefined,
    )
    .orderBy(asc(finRecurring.nextDate), asc(finRecurring.name));

  let subscriptionsMonthlyUsdCents = 0;
  let billsMonthlyUsdCents = 0;
  let incomeMonthlyUsdCents = 0;

  const mapped: FinRecurringRow[] = rows.map((row) => {
    const cycle = row.cycle as RecurringCycle;
    const type = row.type as RecurringType;
    const monthly = monthlyEquivalentCents(row.amountCents, cycle);
    const monthlyUsd = convertAmountToUsdCents(
      monthly,
      row.currency,
      settings.rates,
    );

    if (row.active) {
      if (type === "subscription") subscriptionsMonthlyUsdCents += monthlyUsd;
      else if (type === "bill") billsMonthlyUsdCents += monthlyUsd;
      else incomeMonthlyUsdCents += monthlyUsd;
    }

    return {
      id: row.id,
      name: row.name,
      type,
      kind: (row.kind === "income" ? "income" : "expense") as
        | "income"
        | "expense",
      amountCents: row.amountCents,
      currency: row.currency,
      cycle,
      nextDate: row.nextDate,
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      accountId: row.accountId,
      accountName: row.accountName,
      remindDaysBefore: row.remindDaysBefore,
      autoLog: row.autoLog,
      active: row.active,
      notes: row.notes,
      monthlyEquivalentCents: monthly,
      monthlyEquivalentUsdCents: monthlyUsd,
    };
  });

  return {
    rows: mapped,
    totals: {
      subscriptionsMonthlyUsdCents,
      billsMonthlyUsdCents,
      incomeMonthlyUsdCents,
    },
  };
}

export async function getFinRecurringById(
  id: number,
): Promise<FinRecurringRow | null> {
  const list = await listFinRecurring();
  return list.rows.find((row) => row.id === id) ?? null;
}

/** Active recurring items with nextDate within the next `days` (inclusive of today). */
export async function listUpcomingRecurring(
  days = 14,
): Promise<FinRecurringRow[]> {
  const today = todayStr();
  const until = addDays(today, days);
  const settings = await getOrCreateFinSettings();

  const rows = await db
    .select({
      id: finRecurring.id,
      name: finRecurring.name,
      type: finRecurring.type,
      kind: finRecurring.kind,
      amountCents: finRecurring.amountCents,
      currency: finRecurring.currency,
      cycle: finRecurring.cycle,
      nextDate: finRecurring.nextDate,
      categoryId: finRecurring.categoryId,
      categoryName: finCategories.name,
      accountId: finRecurring.accountId,
      accountName: finAccounts.name,
      remindDaysBefore: finRecurring.remindDaysBefore,
      autoLog: finRecurring.autoLog,
      active: finRecurring.active,
      notes: finRecurring.notes,
    })
    .from(finRecurring)
    .leftJoin(finCategories, eq(finRecurring.categoryId, finCategories.id))
    .leftJoin(finAccounts, eq(finRecurring.accountId, finAccounts.id))
    .where(
      and(eq(finRecurring.active, true), lte(finRecurring.nextDate, until)),
    )
    .orderBy(asc(finRecurring.nextDate), asc(finRecurring.name));

  return rows
    .filter((row) => row.nextDate >= today)
    .map((row) => {
      const cycle = row.cycle as RecurringCycle;
      const type = row.type as RecurringType;
      const monthly = monthlyEquivalentCents(row.amountCents, cycle);
      return {
        id: row.id,
        name: row.name,
        type,
        kind: (row.kind === "income" ? "income" : "expense") as
          | "income"
          | "expense",
        amountCents: row.amountCents,
        currency: row.currency,
        cycle,
        nextDate: row.nextDate,
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        accountId: row.accountId,
        accountName: row.accountName,
        remindDaysBefore: row.remindDaysBefore,
        autoLog: row.autoLog,
        active: row.active,
        notes: row.notes,
        monthlyEquivalentCents: monthly,
        monthlyEquivalentUsdCents: convertAmountToUsdCents(
          monthly,
          row.currency,
          settings.rates,
        ),
      };
    });
}

export { kindForType };
