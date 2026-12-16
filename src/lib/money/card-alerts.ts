import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { finAccounts } from "@/db/schema";
import {
  creditCardBalanceOwedCents,
  creditCardUtilizationPercent,
} from "@/lib/money/cards";
import { getAccountBalanceCents } from "@/lib/money/queries";
import { formatMoney } from "@/lib/money/format";
import { sendTelegramMessage } from "@/lib/telegram/api";
import { getOrCreateTelegramSettings } from "@/lib/telegram/settings";
import { cardNextDueDate, isDueReminderDay } from "@/lib/money/cards";
import { todayStr } from "@/lib/dates";

const UTIL_THRESHOLD = 30;

export function formatCardUtilAlert(input: {
  name: string;
  utilizationPercent: number;
  balanceOwedCents: number;
  creditLimitCents: number;
}): string {
  return `⚠️ ${input.name} utilization ${input.utilizationPercent}% — ${formatMoney(input.balanceOwedCents)} of ${formatMoney(input.creditLimitCents)}`;
}

export function formatCardDueReminder(input: {
  name: string;
  dueDate: string;
  minPaymentCents: number | null;
  balanceOwedCents: number;
}): string {
  const min =
    input.minPaymentCents != null && input.minPaymentCents > 0
      ? ` · min ${formatMoney(input.minPaymentCents)}`
      : "";
  return `💳 ${input.name} due ${input.dueDate} — balance ${formatMoney(input.balanceOwedCents)}${min}`;
}

/** Send once when a card crosses 30% util; clear flag when it drops below. */
export async function checkAndSendCardUtilizationAlerts(
  accountIds?: number[],
): Promise<string[]> {
  const conditions = [
    eq(finAccounts.type, "credit_card"),
    eq(finAccounts.archived, false),
  ];
  const accounts = await db
    .select()
    .from(finAccounts)
    .where(and(...conditions));

  const targets =
    accountIds && accountIds.length > 0
      ? accounts.filter((a) => accountIds.includes(a.id))
      : accounts;

  const messages: string[] = [];
  const settings = await getOrCreateTelegramSettings();

  for (const account of targets) {
    const ledger = await getAccountBalanceCents(account.id);
    if (ledger == null) continue;
    const owed = creditCardBalanceOwedCents(ledger);
    const util = creditCardUtilizationPercent(account.creditLimitCents, owed);

    if (util != null && util >= UTIL_THRESHOLD) {
      if (!account.utilAlertActive) {
        const message = formatCardUtilAlert({
          name: account.name,
          utilizationPercent: util,
          balanceOwedCents: owed,
          creditLimitCents: account.creditLimitCents ?? 0,
        });
        messages.push(message);
        await db
          .update(finAccounts)
          .set({ utilAlertActive: true })
          .where(eq(finAccounts.id, account.id));
        if (settings.chatId) {
          await sendTelegramMessage(settings.chatId, message);
        }
      }
    } else if (account.utilAlertActive) {
      await db
        .update(finAccounts)
        .set({ utilAlertActive: false })
        .where(eq(finAccounts.id, account.id));
    }
  }

  return messages;
}

export type CardDueReminder = {
  accountId: number;
  dueDate: string;
  text: string;
};

/** Cards due in 3 days that have not been reminded for that due date. */
export async function listCardDueRemindersToSend(
  today: string = todayStr(),
): Promise<CardDueReminder[]> {
  const accounts = await db
    .select()
    .from(finAccounts)
    .where(
      and(
        eq(finAccounts.type, "credit_card"),
        eq(finAccounts.archived, false),
      ),
    );

  const out: CardDueReminder[] = [];
  for (const account of accounts) {
    // The stored next payment due date wins over the due day.
    const dueDate = cardNextDueDate({
      dueDay: account.dueDay,
      nextPaymentDueDate: account.nextPaymentDueDate,
      today,
    });
    if (!dueDate) continue;
    if (!isDueReminderDay(dueDate, today, 3)) continue;
    if (account.lastDueRemindedFor === dueDate) continue;

    const ledger = await getAccountBalanceCents(account.id);
    const owed = creditCardBalanceOwedCents(ledger ?? 0);
    out.push({
      accountId: account.id,
      dueDate,
      text: formatCardDueReminder({
        name: account.name,
        dueDate,
        minPaymentCents: account.minPaymentCents,
        balanceOwedCents: owed,
      }),
    });
  }
  return out;
}

export async function markCardDueReminded(
  accountId: number,
  dueDate: string,
): Promise<void> {
  await db
    .update(finAccounts)
    .set({ lastDueRemindedFor: dueDate })
    .where(eq(finAccounts.id, accountId));
}
