import { NextResponse } from "next/server";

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

  return NextResponse.json({ ok: true, remindersSent });
}
