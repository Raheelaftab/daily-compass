import { and, asc, eq, ilike } from "drizzle-orm";

import { db } from "@/db";
import { finAccounts, finRecurring, finTransactions } from "@/db/schema";
import { todayStr } from "@/lib/dates";
import {
  checkBudgetAlertsForCategory,
  sendBudgetAlertsToTelegram,
} from "@/lib/money/budget-alerts";
import { convertAmountToUsdCents, fxRateToUsd } from "@/lib/money/fx";
import { nextDateAfterUndo } from "@/lib/money/plan";
import { getOrCreateFinSettings } from "@/lib/money/queries";
import {
  advanceRecurringDate,
  type RecurringCycle,
} from "@/lib/money/recurring";

export type BillPayResult =
  | {
      ok: true;
      id: number;
      name: string;
      transactionId: number;
      date: string;
      nextDate: string;
      accountName: string;
      alerts?: string[];
    }
  | { ok: false; error: string };

async function resolveAccount(
  accountName: string | undefined,
  billAccountId: number | null,
): Promise<{ id: number; name: string } | { error: string }> {
  if (accountName) {
    const [named] = await db
      .select({ id: finAccounts.id, name: finAccounts.name })
      .from(finAccounts)
      .where(
        and(
          ilike(finAccounts.name, accountName),
          eq(finAccounts.archived, false),
        ),
      )
      .limit(1);
    if (!named) return { error: `Account not found: ${accountName}` };
    return named;
  }

  if (billAccountId != null) {
    const [linked] = await db
      .select({ id: finAccounts.id, name: finAccounts.name })
      .from(finAccounts)
      .where(
        and(eq(finAccounts.id, billAccountId), eq(finAccounts.archived, false)),
      )
      .limit(1);
    if (linked) return linked;
  }

  const [checking] = await db
    .select({ id: finAccounts.id, name: finAccounts.name })
    .from(finAccounts)
    .where(
      and(eq(finAccounts.type, "checking"), eq(finAccounts.archived, false)),
    )
    .orderBy(asc(finAccounts.id))
    .limit(1);
  if (!checking) return { error: "No checking account found" };
  return checking;
}

/**
 * Mark a recurring bill paid: write the expense with recurringId set, then
 * advance nextDate by one cycle when this payment is the occurrence nextDate
 * currently points at.
 */
export async function markBillPaid(input: {
  id?: number;
  name?: string;
  date?: string;
  dueDate?: string;
  accountName?: string;
}): Promise<BillPayResult> {
  if (input.id == null && !input.name) {
    return { ok: false, error: "id or name is required" };
  }

  const [item] = await db
    .select()
    .from(finRecurring)
    .where(
      input.id != null
        ? eq(finRecurring.id, input.id)
        : ilike(finRecurring.name, input.name!),
    )
    .limit(1);
  if (!item) {
    return {
      ok: false,
      error: `Recurring item not found: ${input.id ?? input.name}`,
    };
  }
  if (!item.active) return { ok: false, error: "Recurring item is paused" };

  const account = await resolveAccount(input.accountName, item.accountId);
  if ("error" in account) return { ok: false, error: account.error };

  const settings = await getOrCreateFinSettings();
  const rate = fxRateToUsd(item.currency, settings.rates);
  const amountUsdCents = convertAmountToUsdCents(
    item.amountCents,
    item.currency,
    settings.rates,
  );
  const date = input.date ?? input.dueDate ?? item.nextDate ?? todayStr();

  const [inserted] = await db
    .insert(finTransactions)
    .values({
      date,
      kind: item.kind,
      amountCents: item.amountCents,
      currency: item.currency,
      fxRateToUsd: String(rate),
      amountUsdCents,
      accountId: account.id,
      categoryId: item.categoryId,
      recurringId: item.id,
      note: item.name,
      source: "recurring",
    })
    .returning({ id: finTransactions.id });

  let nextDate = item.nextDate;
  if (input.dueDate == null || input.dueDate === item.nextDate) {
    nextDate = advanceRecurringDate(
      item.nextDate,
      item.cycle as RecurringCycle,
    );
    await db
      .update(finRecurring)
      .set({ nextDate })
      .where(eq(finRecurring.id, item.id));
  }

  let alerts: string[] | undefined;
  if (item.kind === "expense" && item.categoryId != null) {
    const budgetAlerts = await checkBudgetAlertsForCategory(item.categoryId);
    if (budgetAlerts.length > 0) {
      alerts = budgetAlerts.map((alert) => alert.message);
      await sendBudgetAlertsToTelegram(budgetAlerts);
    }
  }

  return {
    ok: true,
    id: item.id,
    name: item.name,
    transactionId: inserted.id,
    date,
    nextDate,
    accountName: account.name,
    alerts,
  };
}

/** Delete the payment that marked this occurrence paid and restore nextDate. */
export async function undoBillPaid(input: {
  recurringId: number;
  transactionId: number;
  dueDate: string;
}): Promise<{ ok: true; nextDate: string } | { ok: false; error: string }> {
  const [item] = await db
    .select()
    .from(finRecurring)
    .where(eq(finRecurring.id, input.recurringId))
    .limit(1);
  if (!item) return { ok: false, error: "Recurring item not found" };

  const [tx] = await db
    .select()
    .from(finTransactions)
    .where(eq(finTransactions.id, input.transactionId))
    .limit(1);
  if (!tx) return { ok: false, error: "Payment not found" };

  const linked = tx.recurringId === item.id;
  let fallback = false;
  if (!linked && tx.recurringId == null && tx.kind === "expense") {
    const settings = await getOrCreateFinSettings();
    const billUsdCents = convertAmountToUsdCents(
      item.amountCents,
      item.currency,
      settings.rates,
    );
    fallback =
      tx.categoryId != null &&
      tx.categoryId === item.categoryId &&
      (tx.amountCents === item.amountCents ||
        tx.amountUsdCents === billUsdCents);
  }
  if (!linked && !fallback) {
    return { ok: false, error: "Payment is not linked to this bill" };
  }

  await db.delete(finTransactions).where(eq(finTransactions.id, tx.id));

  const nextDate = nextDateAfterUndo(item.nextDate, input.dueDate);
  if (nextDate !== item.nextDate) {
    await db
      .update(finRecurring)
      .set({ nextDate, lastRemindedFor: null })
      .where(eq(finRecurring.id, item.id));
  }

  return { ok: true, nextDate };
}
