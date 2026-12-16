import { and, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { finBudgetAlerts, finCategories, finTransactions } from "@/db/schema";
import { excludeOpeningBalance } from "@/lib/money/opening";
import {
  currentMonthKey,
  daysBetweenInclusive,
  monthEnd,
  monthStart,
  todayStr,
} from "@/lib/dates";
import { formatMoney } from "@/lib/money/format";
import { sendTelegramMessage } from "@/lib/telegram/api";
import { getOrCreateTelegramSettings } from "@/lib/telegram/settings";

export type BudgetThreshold = 80 | 100;

export type BudgetAlertMessage = {
  categoryId: number;
  categoryName: string;
  threshold: BudgetThreshold;
  message: string;
};

export type LeftToSpendRow = {
  categoryId: number;
  name: string;
  costType: "fixed" | "variable" | null;
  budgetUsdCents: number;
  spentUsdCents: number;
  leftUsdCents: number;
  dailyAllowanceUsdCents: number | null;
  overBudget: boolean;
  percent: number;
};

/** Days remaining in the month including today (min 1 when computing daily rate). */
export function daysLeftInMonth(
  today: string = todayStr(),
  monthKey: string = currentMonthKey(),
): number {
  const end = monthEnd(monthKey);
  if (today > end) return 0;
  const start = today < monthStart(monthKey) ? monthStart(monthKey) : today;
  return daysBetweenInclusive(start, end);
}

export function formatBudgetAlert80(input: {
  categoryName: string;
  spentUsdCents: number;
  budgetUsdCents: number;
  daysLeft: number;
}): string {
  const left = Math.max(0, input.budgetUsdCents - input.spentUsdCents);
  const days = Math.max(1, input.daysLeft);
  // Round to nearest dollar for the daily hint (matches "$3/day" style).
  const perDay = Math.round(left / days / 100) * 100;
  return `⚠️ ${input.categoryName}: ${formatMoney(input.spentUsdCents)} of ${formatMoney(input.budgetUsdCents)} — ${formatMoney(left)} left for ${input.daysLeft} day${input.daysLeft === 1 ? "" : "s"} (${formatMoney(perDay)}/day)`;
}

export function formatBudgetAlert100(input: {
  categoryName: string;
  spentUsdCents: number;
  budgetUsdCents: number;
}): string {
  const over = Math.max(0, input.spentUsdCents - input.budgetUsdCents);
  return `🛑 ${input.categoryName} is over budget by ${formatMoney(over)} — stop spending here this month.`;
}

async function monthSpendForCategory(
  categoryId: number,
  monthKey: string,
): Promise<number> {
  const from = monthStart(monthKey);
  const to = monthEnd(monthKey);
  const [agg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        excludeOpeningBalance,
        eq(finTransactions.categoryId, categoryId),
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    );
  return Math.round(Number(agg?.total ?? 0));
}

async function alreadyAlerted(
  categoryId: number,
  monthKey: string,
  threshold: BudgetThreshold,
): Promise<boolean> {
  const [row] = await db
    .select({ id: finBudgetAlerts.id })
    .from(finBudgetAlerts)
    .where(
      and(
        eq(finBudgetAlerts.categoryId, categoryId),
        eq(finBudgetAlerts.month, monthKey),
        eq(finBudgetAlerts.threshold, threshold),
      ),
    )
    .limit(1);
  return row != null;
}

async function recordAlert(
  categoryId: number,
  monthKey: string,
  threshold: BudgetThreshold,
): Promise<void> {
  await db
    .insert(finBudgetAlerts)
    .values({ categoryId, month: monthKey, threshold })
    .onConflictDoNothing();
}

/**
 * After an expense is logged for a category, emit new 80%/100% alerts once
 * per category per month. Returns messages for toast / Telegram / CSV summary.
 */
export async function checkBudgetAlertsForCategory(
  categoryId: number,
  options?: { monthKey?: string; today?: string },
): Promise<BudgetAlertMessage[]> {
  const [category] = await db
    .select({
      id: finCategories.id,
      name: finCategories.name,
      kind: finCategories.kind,
      budget: finCategories.monthlyBudgetCents,
    })
    .from(finCategories)
    .where(eq(finCategories.id, categoryId))
    .limit(1);

  if (!category || category.kind !== "expense") return [];
  const budget = category.budget;
  if (budget == null || budget <= 0) return [];

  const monthKey = options?.monthKey ?? currentMonthKey();
  const today = options?.today ?? todayStr();
  const spent = await monthSpendForCategory(categoryId, monthKey);
  const percent = Math.round((spent / budget) * 100);
  const daysLeft = daysLeftInMonth(today, monthKey);
  const out: BudgetAlertMessage[] = [];

  if (percent >= 80) {
    const sent80 = await alreadyAlerted(categoryId, monthKey, 80);
    if (!sent80) {
      const message = formatBudgetAlert80({
        categoryName: category.name,
        spentUsdCents: spent,
        budgetUsdCents: budget,
        daysLeft,
      });
      await recordAlert(categoryId, monthKey, 80);
      out.push({
        categoryId,
        categoryName: category.name,
        threshold: 80,
        message,
      });
    }
  }

  if (percent >= 100) {
    const sent100 = await alreadyAlerted(categoryId, monthKey, 100);
    if (!sent100) {
      const message = formatBudgetAlert100({
        categoryName: category.name,
        spentUsdCents: spent,
        budgetUsdCents: budget,
      });
      await recordAlert(categoryId, monthKey, 100);
      out.push({
        categoryId,
        categoryName: category.name,
        threshold: 100,
        message,
      });
    }
  }

  return out;
}

/** Check multiple categories (CSV import) and return unique new alerts. */
export async function checkBudgetAlertsForCategories(
  categoryIds: number[],
): Promise<BudgetAlertMessage[]> {
  const unique = [...new Set(categoryIds.filter((id) => id > 0))];
  const all: BudgetAlertMessage[] = [];
  for (const id of unique) {
    const alerts = await checkBudgetAlertsForCategory(id);
    all.push(...alerts);
  }
  return all;
}

export async function sendBudgetAlertsToTelegram(
  alerts: BudgetAlertMessage[],
): Promise<void> {
  if (alerts.length === 0) return;
  const settings = await getOrCreateTelegramSettings();
  if (!settings.chatId) return;

  if (alerts.length === 1) {
    await sendTelegramMessage(settings.chatId, alerts[0]!.message);
    return;
  }

  const summary = [
    `⚠️ Budget alerts (${alerts.length}):`,
    ...alerts.map((a) => a.message),
  ].join("\n");
  await sendTelegramMessage(settings.chatId, summary);
}

export async function listLeftToSpend(
  monthKey: string = currentMonthKey(),
  today: string = todayStr(),
): Promise<{
  rows: LeftToSpendRow[];
  nonFixedLeftUsdCents: number;
  daysLeft: number;
}> {
  const from = monthStart(monthKey);
  const to = monthEnd(monthKey);
  const daysLeft = daysLeftInMonth(today, monthKey);
  const divisor = Math.max(1, daysLeft);

  const categories = await db
    .select({
      id: finCategories.id,
      name: finCategories.name,
      costType: finCategories.costType,
      budget: finCategories.monthlyBudgetCents,
    })
    .from(finCategories)
    .where(
      and(
        eq(finCategories.kind, "expense"),
        eq(finCategories.archived, false),
        sql`${finCategories.monthlyBudgetCents} is not null`,
      ),
    );

  const spentRows = await db
    .select({
      categoryId: finTransactions.categoryId,
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        excludeOpeningBalance,
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    )
    .groupBy(finTransactions.categoryId);

  const spentById = new Map<number, number>();
  for (const row of spentRows) {
    if (row.categoryId == null) continue;
    spentById.set(row.categoryId, Math.round(Number(row.total)));
  }

  const rows: LeftToSpendRow[] = [];
  let nonFixedLeftUsdCents = 0;

  for (const cat of categories) {
    const budget = cat.budget ?? 0;
    if (budget <= 0) continue;
    const spent = spentById.get(cat.id) ?? 0;
    const left = budget - spent;
    const overBudget = left < 0;
    const leftClamped = Math.max(0, left);
    const percent = Math.round((spent / budget) * 100);
    const costType =
      cat.costType === "fixed" || cat.costType === "variable"
        ? cat.costType
        : null;

    rows.push({
      categoryId: cat.id,
      name: cat.name,
      costType,
      budgetUsdCents: budget,
      spentUsdCents: spent,
      leftUsdCents: left,
      dailyAllowanceUsdCents: overBudget
        ? 0
        : Math.round(leftClamped / divisor),
      overBudget,
      percent,
    });

    if (costType !== "fixed") {
      nonFixedLeftUsdCents += leftClamped;
    }
  }

  rows.sort((a, b) => a.name.localeCompare(b.name));
  return { rows, nonFixedLeftUsdCents, daysLeft };
}

/** Categories currently ≥ 80% of budget this month (for morning digest). */
export async function listBudgetWarningLines(
  monthKey: string = currentMonthKey(),
): Promise<string[]> {
  const { rows } = await listLeftToSpend(monthKey);
  return rows
    .filter((r) => r.percent >= 80)
    .map((r) => {
      if (r.overBudget) {
        return `🛑 ${r.name}: over by ${formatMoney(Math.abs(r.leftUsdCents))}`;
      }
      return `⚠️ ${r.name}: ${formatMoney(r.spentUsdCents)} of ${formatMoney(r.budgetUsdCents)} (${r.percent}%)`;
    });
}
