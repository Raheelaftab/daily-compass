import { and, asc, eq, gte, lte } from "drizzle-orm";

import { db } from "@/db";
import {
  finAccounts,
  finCategories,
  finTransactions,
} from "@/db/schema";
import { toCsv } from "@/lib/csv";
import { centsToDollarInput } from "@/lib/money/amount";

export async function exportFinTransactionsCsv(input: {
  start: string;
  end: string;
}): Promise<string> {
  const rows = await db
    .select({
      date: finTransactions.date,
      kind: finTransactions.kind,
      amountCents: finTransactions.amountCents,
      currency: finTransactions.currency,
      amountUsdCents: finTransactions.amountUsdCents,
      accountName: finAccounts.name,
      categoryName: finCategories.name,
      note: finTransactions.note,
      source: finTransactions.source,
    })
    .from(finTransactions)
    .leftJoin(finAccounts, eq(finTransactions.accountId, finAccounts.id))
    .leftJoin(
      finCategories,
      eq(finTransactions.categoryId, finCategories.id),
    )
    .where(
      and(
        gte(finTransactions.date, input.start),
        lte(finTransactions.date, input.end),
      ),
    )
    .orderBy(asc(finTransactions.date), asc(finTransactions.id));

  return toCsv(
    [
      "date",
      "kind",
      "amount",
      "currency",
      "amount_usd",
      "account",
      "category",
      "note",
      "source",
    ],
    rows.map((row) => [
      row.date,
      row.kind,
      centsToDollarInput(row.amountCents),
      row.currency,
      centsToDollarInput(row.amountUsdCents),
      row.accountName,
      row.categoryName,
      row.note,
      row.source,
    ]),
  );
}
