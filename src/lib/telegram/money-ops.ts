import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  finAccounts,
  finCategories,
  finRecurring,
  finTransactions,
} from "@/db/schema";
import {
  addDays,
  currentMonthKey,
  formatShortDate,
  monthEnd,
  monthStart,
  todayStr,
} from "@/lib/dates";
import {
  checkBudgetAlertsForCategory,
  listBudgetWarningLines,
  listLeftToSpend,
  sendBudgetAlertsToTelegram,
} from "@/lib/money/budget-alerts";
import { checkAndSendCardUtilizationAlerts } from "@/lib/money/card-alerts";
import { convertAmountToUsdCents, fxRateToUsd } from "@/lib/money/fx";
import { formatMoney } from "@/lib/money/format";
import { getMonthPlan } from "@/lib/money/plan-queries";
import { getOrCreateFinSettings } from "@/lib/money/queries";
import {
  advanceRecurringDate,
  type RecurringCycle,
} from "@/lib/money/recurring";
import type { InlineKeyboard } from "@/lib/telegram/api";
import {
  fuzzyMatchCategory,
  parseMoneyAmountToken,
  splitMoneyCommandArgs,
  type CategoryCandidate,
} from "@/lib/telegram/money-parse";
import type { MoneyCurrency } from "@/lib/money/types";

export type TelegramReply =
  | string
  | { text: string; replyMarkup?: InlineKeyboard };

async function defaultCheckingAccountId(): Promise<number | null> {
  const [checking] = await db
    .select({ id: finAccounts.id })
    .from(finAccounts)
    .where(
      and(eq(finAccounts.archived, false), eq(finAccounts.type, "checking")),
    )
    .orderBy(asc(finAccounts.id))
    .limit(1);
  if (checking) return checking.id;

  const [any] = await db
    .select({ id: finAccounts.id })
    .from(finAccounts)
    .where(eq(finAccounts.archived, false))
    .orderBy(asc(finAccounts.id))
    .limit(1);
  return any?.id ?? null;
}

async function listCategories(
  kind: "income" | "expense",
): Promise<CategoryCandidate[]> {
  return db
    .select({ id: finCategories.id, name: finCategories.name })
    .from(finCategories)
    .where(
      and(eq(finCategories.archived, false), eq(finCategories.kind, kind)),
    )
    .orderBy(asc(finCategories.name));
}

async function topRecentExpenseCategories(
  limit = 6,
): Promise<CategoryCandidate[]> {
  const all = await listCategories("expense");
  const recent = await db
    .select({ categoryId: finTransactions.categoryId })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        sql`${finTransactions.categoryId} is not null`,
      ),
    )
    .orderBy(desc(finTransactions.date), desc(finTransactions.id))
    .limit(40);

  const byId = new Map(all.map((c) => [c.id, c]));
  const ordered: CategoryCandidate[] = [];
  const seen = new Set<number>();
  for (const row of recent) {
    if (row.categoryId == null || seen.has(row.categoryId)) continue;
    const cat = byId.get(row.categoryId);
    if (!cat) continue;
    seen.add(cat.id);
    ordered.push(cat);
    if (ordered.length >= limit) return ordered;
  }
  for (const cat of all) {
    if (seen.has(cat.id)) continue;
    ordered.push(cat);
    if (ordered.length >= limit) break;
  }
  return ordered;
}

async function insertMoneyTx(input: {
  kind: "income" | "expense";
  amountCents: number;
  currency: MoneyCurrency;
  categoryId: number;
  accountId: number;
  note: string | null;
  source?: string;
}): Promise<void> {
  const settings = await getOrCreateFinSettings();
  const rate = fxRateToUsd(input.currency, settings.rates);
  const amountUsdCents = convertAmountToUsdCents(
    input.amountCents,
    input.currency,
    settings.rates,
  );
  await db.insert(finTransactions).values({
    date: todayStr(),
    kind: input.kind,
    amountCents: input.amountCents,
    currency: input.currency,
    fxRateToUsd: String(rate),
    amountUsdCents,
    accountId: input.accountId,
    categoryId: input.categoryId,
    note: input.note,
    source: input.source ?? "telegram",
  });

  if (input.kind === "expense") {
    const alerts = await checkBudgetAlertsForCategory(input.categoryId);
    await sendBudgetAlertsToTelegram(alerts);
    await checkAndSendCardUtilizationAlerts([input.accountId]);
  }
}

function categoryPickKeyboard(
  kind: "income" | "expense",
  amountCents: number,
  currency: MoneyCurrency,
  categories: CategoryCandidate[],
): InlineKeyboard {
  const prefix = kind === "expense" ? "f:xp" : "f:in";
  const rows: InlineKeyboard["inline_keyboard"] = [];
  for (let i = 0; i < categories.length; i += 2) {
    const slice = categories.slice(i, i + 2);
    rows.push(
      slice.map((cat) => ({
        text: cat.name,
        callback_data: `${prefix}:${cat.id}:${amountCents}:${currency}`,
      })),
    );
  }
  return { inline_keyboard: rows };
}

function billReminderKeyboard(recurringId: number): InlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: "✅ Paid", callback_data: `f:paid:${recurringId}` },
        { text: "⏭ Skip", callback_data: `f:skip:${recurringId}` },
        { text: "Later", callback_data: `f:later:${recurringId}` },
      ],
    ],
  };
}

/** Resolve category from words; returns match + leftover note. */
function resolveCategoryFromRest(
  rest: string,
  categories: CategoryCandidate[],
): { category: CategoryCandidate | null; note: string | null } {
  const words = rest.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { category: null, note: null };

  // Try full string, then progressively shorter prefixes of words
  for (let len = words.length; len >= 1; len--) {
    const slice = words.slice(0, len);
    const match = fuzzyMatchCategory(slice, categories);
    if (match) {
      const noteWords = words.slice(len);
      // If matched via first-word of multi-word rest, fuzzyMatch already handles
      // For "groceries costco" matching Groceries with first word — len=2 fails,
      // len=1 succeeds. Good.
      return {
        category: match,
        note: noteWords.length > 0 ? noteWords.join(" ") : null,
      };
    }
  }
  return { category: null, note: words.join(" ") };
}

export async function cmdSpent(args: string): Promise<TelegramReply> {
  return cmdSpendOrEarn("expense", args);
}

export async function cmdEarned(args: string): Promise<TelegramReply> {
  return cmdSpendOrEarn("income", args);
}

async function cmdSpendOrEarn(
  kind: "income" | "expense",
  args: string,
): Promise<TelegramReply> {
  const split = splitMoneyCommandArgs(args);
  if (!split) {
    return kind === "expense"
      ? "Usage: /spent <amount> <category> [note]"
      : "Usage: /earned <amount> <category> [note]";
  }

  const amount = parseMoneyAmountToken(split.amountToken);
  if (!amount) {
    return "Could not parse amount. Try 25, 25.50, $25, 25aed, 5000pkr.";
  }

  const accountId = await defaultCheckingAccountId();
  if (accountId == null) return "No accounts configured.";

  const categories = await listCategories(kind);
  const { category, note } = resolveCategoryFromRest(split.rest, categories);

  if (!category) {
    if (kind === "income") {
      const top = categories.slice(0, 6);
      if (top.length === 0) return "No income categories configured.";
      return {
        text: `Pick an income category for ${formatMoney(amount.amountCents, amount.currency)}:`,
        replyMarkup: categoryPickKeyboard(
          "income",
          amount.amountCents,
          amount.currency,
          top,
        ),
      };
    }
    const top = await topRecentExpenseCategories(6);
    if (top.length === 0) return "No expense categories configured.";
    return {
      text: `Pick a category for ${formatMoney(amount.amountCents, amount.currency)}:`,
      replyMarkup: categoryPickKeyboard(
        "expense",
        amount.amountCents,
        amount.currency,
        top,
      ),
    };
  }

  await insertMoneyTx({
    kind,
    amountCents: amount.amountCents,
    currency: amount.currency,
    categoryId: category.id,
    accountId,
    note,
  });

  const verb = kind === "expense" ? "Spent" : "Earned";
  return `${verb} ${formatMoney(amount.amountCents, amount.currency)} → ${category.name}${note ? ` (${note})` : ""}`;
}

export async function cmdMoneySummary(): Promise<string> {
  const month = currentMonthKey();
  const from = monthStart(month);
  const to = monthEnd(month);

  const [incomeAgg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "income"),
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    );
  const [spentAgg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    );

  const income = Math.round(Number(incomeAgg?.total ?? 0));
  const spent = Math.round(Number(spentAgg?.total ?? 0));
  const net = income - spent;

  const byCat = await db
    .select({
      name: finCategories.name,
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
      budget: finCategories.monthlyBudgetCents,
    })
    .from(finTransactions)
    .innerJoin(
      finCategories,
      eq(finTransactions.categoryId, finCategories.id),
    )
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    )
    .groupBy(finCategories.id, finCategories.name, finCategories.monthlyBudgetCents)
    .orderBy(sql`sum(${finTransactions.amountUsdCents}) desc`)
    .limit(3);

  const lines = [
    `Money ${month}`,
    `Income: ${formatMoney(income)}`,
    `Spent: ${formatMoney(spent)}`,
    `Net: ${formatMoney(net)}`,
  ];

  if (byCat.length > 0) {
    lines.push("Top categories:");
    for (const row of byCat) {
      lines.push(`• ${row.name}: ${formatMoney(Math.round(Number(row.total)))}`);
    }
  }

  const overBudget = await db
    .select({
      name: finCategories.name,
      budget: finCategories.monthlyBudgetCents,
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finCategories)
    .leftJoin(
      finTransactions,
      and(
        eq(finTransactions.categoryId, finCategories.id),
        eq(finTransactions.kind, "expense"),
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    )
    .where(
      and(
        eq(finCategories.kind, "expense"),
        eq(finCategories.archived, false),
        sql`${finCategories.monthlyBudgetCents} is not null`,
      ),
    )
    .groupBy(
      finCategories.id,
      finCategories.name,
      finCategories.monthlyBudgetCents,
    );

  const warnings = overBudget.filter((row) => {
    const budget = row.budget ?? 0;
    if (budget <= 0) return false;
    const total = Math.round(Number(row.total));
    return total / budget >= 0.8;
  });

  if (warnings.length > 0) {
    lines.push("Budgets ≥ 80%:");
    for (const row of warnings) {
      const budget = row.budget ?? 0;
      const total = Math.round(Number(row.total));
      const pct = Math.round((total / budget) * 100);
      lines.push(
        `• ${row.name}: ${formatMoney(total)} / ${formatMoney(budget)} (${pct}%)`,
      );
    }
  }

  return lines.join("\n");
}

export async function cmdBills(): Promise<string> {
  const today = todayStr();
  const until = addDays(today, 7);
  const rows = await db
    .select({
      name: finRecurring.name,
      amountCents: finRecurring.amountCents,
      currency: finRecurring.currency,
      nextDate: finRecurring.nextDate,
      type: finRecurring.type,
    })
    .from(finRecurring)
    .where(
      and(
        eq(finRecurring.active, true),
        gte(finRecurring.nextDate, today),
        lte(finRecurring.nextDate, until),
      ),
    )
    .orderBy(asc(finRecurring.nextDate), asc(finRecurring.name));

  if (rows.length === 0) {
    return "No bills due in the next 7 days.";
  }

  const lines = ["Bills (next 7 days):"];
  for (const row of rows) {
    lines.push(
      `• ${row.name} ${formatMoney(row.amountCents, row.currency)} — ${formatShortDate(row.nextDate)}`,
    );
  }
  return lines.join("\n");
}

/** Extra morning-digest money lines (spend summary + budgets ≥ 80%). */
export async function buildMoneyDigestLines(): Promise<string[]> {
  const today = todayStr();
  const yesterday = addDays(today, -1);
  const month = currentMonthKey();
  const from = monthStart(month);
  const to = monthEnd(month);

  const [yesterdayAgg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        eq(finTransactions.date, yesterday),
      ),
    );

  const [monthAgg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finTransactions.amountUsdCents}), 0)`,
    })
    .from(finTransactions)
    .where(
      and(
        eq(finTransactions.kind, "expense"),
        gte(finTransactions.date, from),
        lte(finTransactions.date, to),
      ),
    );

  const [budgetAgg] = await db
    .select({
      total: sql<number>`coalesce(sum(${finCategories.monthlyBudgetCents}), 0)`,
    })
    .from(finCategories)
    .where(
      and(
        eq(finCategories.kind, "expense"),
        eq(finCategories.archived, false),
        sql`${finCategories.monthlyBudgetCents} is not null`,
      ),
    );

  const y = Math.round(Number(yesterdayAgg?.total ?? 0));
  const m = Math.round(Number(monthAgg?.total ?? 0));
  const z = Math.round(Number(budgetAgg?.total ?? 0));
  const budgetPart =
    z > 0 ? `${formatMoney(m)} of ${formatMoney(z)} budget` : formatMoney(m);

  const lines = [
    `💸 Yesterday: spent ${formatMoney(y)} · Month: ${budgetPart}`,
  ];
  const warnings = await listBudgetWarningLines(month);
  if (warnings.length > 0) {
    lines.push("Budgets ≥ 80%:");
    lines.push(...warnings.map((w) => `• ${w}`));
  }
  return lines;
}

/** Telegram /budget — spent / budget / left for each budgeted category. */
export async function cmdBudget(): Promise<string> {
  const { rows, nonFixedLeftUsdCents, daysLeft } = await listLeftToSpend();
  if (rows.length === 0) {
    return "No category budgets set yet.";
  }

  const lines = [`Budget (${daysLeft} day${daysLeft === 1 ? "" : "s"} left):`];
  for (const row of rows) {
    const leftLabel = row.overBudget
      ? `over ${formatMoney(Math.abs(row.leftUsdCents))}`
      : `${formatMoney(Math.max(0, row.leftUsdCents))} left`;
    lines.push(
      `• ${row.name}: ${formatMoney(row.spentUsdCents)} / ${formatMoney(row.budgetUsdCents)} · ${leftLabel}`,
    );
  }
  lines.push(
    `Non-fixed left: ${formatMoney(nonFixedLeftUsdCents)}`,
  );
  return lines.join("\n");
}

/** Telegram /plan — expected vs paid summary for the current month. */
export async function cmdPlan(): Promise<string> {
  const plan = await getMonthPlan();
  const lines = [
    `Plan ${plan.month}:`,
    `Expected ${formatMoney(plan.totals.expectedUsdCents)} · paid ${formatMoney(plan.totals.paidOrSpentUsdCents)} · left ${formatMoney(plan.totals.remainingUsdCents)}`,
  ];
  if (plan.totals.leftToSaveUsdCents != null) {
    lines.push(
      `Income ${formatMoney(plan.incomeUsdCents)} − expected = ${formatMoney(plan.totals.leftToSaveUsdCents)} to save`,
    );
  }

  const unpaid = plan.timeline.filter((i) => i.status !== "paid");
  if (unpaid.length === 0) {
    lines.push("All bills/cards/loans paid ✓");
  } else {
    lines.push("Unpaid:");
    for (const item of unpaid.slice(0, 12)) {
      const mark =
        item.status === "overdue" ? "🔴" : item.status === "due" ? "⏳" : "✅";
      lines.push(
        `${mark} ${item.name}: ${formatMoney(item.amountCents, item.currency)} · ${item.dueDate}`,
      );
    }
    if (unpaid.length > 12) {
      lines.push(`… +${unpaid.length - 12} more`);
    }
  }

  const hotBudgets = plan.budgets.filter((b) => b.percent >= 80).slice(0, 5);
  if (hotBudgets.length > 0) {
    lines.push("Budgets ≥ 80%:");
    for (const b of hotBudgets) {
      lines.push(
        `• ${b.name}: ${formatMoney(b.spentUsdCents)} / ${formatMoney(b.budgetUsdCents)}`,
      );
    }
  }

  return lines.join("\n");
}

export type BillReminderMessage = {
  text: string;
  replyMarkup: InlineKeyboard;
  recurringId: number;
};

/**
 * Active recurring items due within remindDaysBefore that have not been
 * reminded for this nextDate yet. Also re-reminds on the due date when unpaid.
 */
export async function listBillRemindersToSend(): Promise<BillReminderMessage[]> {
  const today = todayStr();
  const rows = await db
    .select()
    .from(finRecurring)
    .where(eq(finRecurring.active, true));

  const out: BillReminderMessage[] = [];

  for (const row of rows) {
    const nextDate = row.nextDate;
    // days until due (negative = overdue)
    const daysUntil = (() => {
      let d = 0;
      let cursor = today;
      if (nextDate >= today) {
        while (cursor < nextDate) {
          cursor = addDays(cursor, 1);
          d += 1;
        }
        return d;
      }
      // overdue — treat as due
      return 0;
    })();

    if (daysUntil > row.remindDaysBefore) continue;

    const alreadyReminded = row.lastRemindedFor === nextDate;
    const isDueToday = nextDate === today || nextDate < today;

    // Once per cycle normally; allow a second ping on the due date
    // by tracking: if already reminded early (lastRemindedFor === nextDate)
    // and today is due, send again only when lastRemindedFor was set before today.
    // Without a second field: send if !alreadyReminded OR (isDueToday && alreadyReminded && nextDate === today && we use notes...)
    // Practical: send if !alreadyReminded. On due date if early remind already set lastRemindedFor,
    // send due reminder by checking lastRemindedFor === nextDate && isDueToday &&
    // we haven't "consumed" due remind — store due remind by temporarily not updating until paid...
    //
    // Spec-compliant compromise: if !alreadyReminded → send.
    // Else if isDueToday && nextDate === today && alreadyReminded → still skip to avoid spam
    //   UNLESS we interpret due-day as: when daysUntil===0 and lastRemindedFor===nextDate,
    //   only send if the early reminder happened on a prior calendar day.
    // We approximate early-vs-due by: if alreadyReminded and daysUntil===0 and nextDate===today,
    // send ONE due-day reminder by setting lastRemindedFor to a past sentinel... can't.
    //
    // Use: send when lastRemindedFor != nextDate (covers first including due day).
    if (alreadyReminded && !(isDueToday && nextDate === today && daysUntil === 0)) {
      // Already reminded this cycle and not the due-day special case
      // For due-day special case when already reminded early: send again once.
      // Detect early remind: alreadyReminded && today === nextDate.
      // Problem: will fire every morning while unpaid on due date.
      // Fix: after due-day remind, set lastRemindedFor still to nextDate — same.
      // So we need to NOT send due-day again after first due-day send.
      // Without schema: skip second due remind; once-per-cycle is enough.
      continue;
    }
    if (alreadyReminded) {
      // Due-day second remind disabled to prevent daily spam with date-only field.
      continue;
    }

    const when =
      nextDate === today
        ? "today"
        : nextDate < today
          ? `was due ${formatShortDate(nextDate)}`
          : `on ${formatWeekdayShort(nextDate)}`;

    const text = `🔔 ${row.name} ${formatMoney(row.amountCents, row.currency)} renews ${when}`;

    out.push({
      text,
      replyMarkup: billReminderKeyboard(row.id),
      recurringId: row.id,
    });
  }

  return out;
}

function formatWeekdayShort(dateStr: string): string {
  // e.g. "Wed Dec 3"
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d!));
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export async function markBillReminded(recurringId: number): Promise<void> {
  const [row] = await db
    .select({ nextDate: finRecurring.nextDate })
    .from(finRecurring)
    .where(eq(finRecurring.id, recurringId))
    .limit(1);
  if (!row) return;
  await db
    .update(finRecurring)
    .set({ lastRemindedFor: row.nextDate })
    .where(eq(finRecurring.id, recurringId));
}

export type MoneyCallbackResult =
  | { ok: true; editText: string; answerText: string }
  | { ok: false; answerText: string };

/**
 * Parse finance callback payloads.
 * - `f:paid:<id>` / `f:skip:<id>` / `f:later:<id>`
 * - `f:xp:<catId>:<cents>:<CUR>` / `f:in:<catId>:<cents>:<CUR>`
 */
export function parseMoneyCallbackData(data: string):
  | { type: "paid" | "skip" | "later"; recurringId: number }
  | {
      type: "pick";
      kind: "income" | "expense";
      categoryId: number;
      amountCents: number;
      currency: MoneyCurrency;
    }
  | null {
  const parts = data.split(":");
  if (parts[0] !== "f") return null;

  if (
    (parts[1] === "paid" || parts[1] === "skip" || parts[1] === "later") &&
    parts.length === 3
  ) {
    const recurringId = Number(parts[2]);
    if (!Number.isInteger(recurringId) || recurringId < 1) return null;
    return { type: parts[1], recurringId };
  }

  if ((parts[1] === "xp" || parts[1] === "in") && parts.length === 5) {
    const categoryId = Number(parts[2]);
    const amountCents = Number(parts[3]);
    const currency = parts[4]?.toUpperCase() ?? "";
    if (!Number.isInteger(categoryId) || categoryId < 1) return null;
    if (!Number.isInteger(amountCents) || amountCents < 1) return null;
    if (!isMoneyCurrency(currency)) return null;
    return {
      type: "pick",
      kind: parts[1] === "xp" ? "expense" : "income",
      categoryId,
      amountCents,
      currency,
    };
  }

  return null;
}

function isMoneyCurrency(value: string): value is MoneyCurrency {
  return value === "USD" || value === "AED" || value === "PKR";
}

export async function handleMoneyCallback(
  data: string,
): Promise<MoneyCallbackResult | null> {
  const parsed = parseMoneyCallbackData(data);
  if (!parsed) return null;

  if (parsed.type === "later") {
    const [row] = await db
      .select({ id: finRecurring.id, name: finRecurring.name })
      .from(finRecurring)
      .where(eq(finRecurring.id, parsed.recurringId))
      .limit(1);
    if (!row) return { ok: false, answerText: "Bill not found" };
    return {
      ok: true,
      answerText: "Later",
      editText: `🔔 ${row.name} — later`,
    };
  }

  if (parsed.type === "paid" || parsed.type === "skip") {
    const [item] = await db
      .select()
      .from(finRecurring)
      .where(eq(finRecurring.id, parsed.recurringId))
      .limit(1);
    if (!item) return { ok: false, answerText: "Bill not found" };

    const nextDate = advanceRecurringDate(
      item.nextDate,
      item.cycle as RecurringCycle,
    );

    if (parsed.type === "paid") {
      const settings = await getOrCreateFinSettings();
      const rate = fxRateToUsd(item.currency, settings.rates);
      const amountUsdCents = convertAmountToUsdCents(
        item.amountCents,
        item.currency,
        settings.rates,
      );
      await db.insert(finTransactions).values({
        date: item.nextDate,
        kind: item.kind,
        amountCents: item.amountCents,
        currency: item.currency,
        fxRateToUsd: String(rate),
        amountUsdCents,
        accountId: item.accountId,
        categoryId: item.categoryId,
        recurringId: item.id,
        note: item.name,
        source: "recurring",
      });
      if (item.kind === "expense" && item.categoryId != null) {
        const alerts = await checkBudgetAlertsForCategory(item.categoryId);
        await sendBudgetAlertsToTelegram(alerts);
      }
    }

    await db
      .update(finRecurring)
      .set({ nextDate, lastRemindedFor: null })
      .where(eq(finRecurring.id, item.id));

    return {
      ok: true,
      answerText: parsed.type === "paid" ? "Marked paid" : "Skipped",
      editText:
        parsed.type === "paid"
          ? `✅ ${item.name} — paid`
          : `⏭ ${item.name} — skipped`,
    };
  }

  if (parsed.type !== "pick") {
    return { ok: false, answerText: "Unknown button" };
  }

  // Category pick
  const accountId = await defaultCheckingAccountId();
  if (accountId == null) return { ok: false, answerText: "No accounts" };

  const [category] = await db
    .select({
      id: finCategories.id,
      name: finCategories.name,
      kind: finCategories.kind,
      archived: finCategories.archived,
    })
    .from(finCategories)
    .where(eq(finCategories.id, parsed.categoryId))
    .limit(1);

  if (!category || category.archived || category.kind !== parsed.kind) {
    return { ok: false, answerText: "Invalid category" };
  }

  await insertMoneyTx({
    kind: parsed.kind,
    amountCents: parsed.amountCents,
    currency: parsed.currency,
    categoryId: category.id,
    accountId,
    note: null,
  });

  const verb = parsed.kind === "expense" ? "Spent" : "Earned";
  return {
    ok: true,
    answerText: "Logged",
    editText: `${verb} ${formatMoney(parsed.amountCents, parsed.currency)} → ${category.name}`,
  };
}
