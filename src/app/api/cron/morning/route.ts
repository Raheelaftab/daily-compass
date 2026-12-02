import { NextResponse } from "next/server";

import {
  checkAndSendCardUtilizationAlerts,
  listCardDueRemindersToSend,
  markCardDueReminded,
} from "@/lib/money/card-alerts";
import { verifyCronBearer } from "@/lib/telegram/auth";
import { sendTelegramMessage } from "@/lib/telegram/api";
import { buildMorningDigest } from "@/lib/telegram/commands";
import {
  listBillRemindersToSend,
  markBillReminded,
} from "@/lib/telegram/money-ops";
import { getOrCreateTelegramSettings } from "@/lib/telegram/settings";

export async function GET(request: Request) {
  if (!verifyCronBearer(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await getOrCreateTelegramSettings();
  if (!settings.morningDigest) {
    return NextResponse.json({ ok: true, skipped: "disabled" });
  }
  if (!settings.chatId) {
    return NextResponse.json({ ok: true, skipped: "unpaired" });
  }

  const text = await buildMorningDigest();
  const sent = await sendTelegramMessage(settings.chatId, text);
  if (!sent.ok) {
    return NextResponse.json({ ok: false, error: sent.error }, { status: 502 });
  }

  // Bill reminders with Paid / Skip / Later (same cron — no new Vercel job)
  const reminders = await listBillRemindersToSend();
  let remindersSent = 0;
  for (const reminder of reminders) {
    const result = await sendTelegramMessage(settings.chatId, reminder.text, {
      replyMarkup: reminder.replyMarkup,
    });
    if (result.ok) {
      await markBillReminded(reminder.recurringId);
      remindersSent += 1;
    }
  }

  // Credit card due reminders (3 days before) + utilization catch-up
  const cardReminders = await listCardDueRemindersToSend();
  let cardRemindersSent = 0;
  for (const reminder of cardReminders) {
    const result = await sendTelegramMessage(settings.chatId, reminder.text);
    if (result.ok) {
      await markCardDueReminded(reminder.accountId, reminder.dueDate);
      cardRemindersSent += 1;
    }
  }
  const utilAlerts = await checkAndSendCardUtilizationAlerts();

  return NextResponse.json({
    ok: true,
    remindersSent,
    cardRemindersSent,
    utilAlertsSent: utilAlerts.length,
  });
}
