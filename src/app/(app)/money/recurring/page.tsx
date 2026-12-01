import { connection } from "next/server";
import { Suspense } from "react";

import { RecurringView } from "@/components/money/recurring-view";
import { listFinRecurring } from "@/lib/money/recurring-queries";
import {
  listCategoriesRecentFirst,
  listFinAccounts,
} from "@/lib/money/transaction-queries";

async function RecurringPageContent() {
  await connection();
  const [data, accounts, expenseCategories, incomeCategories] =
    await Promise.all([
      listFinRecurring(),
      listFinAccounts(),
      listCategoriesRecentFirst("expense"),
      listCategoriesRecentFirst("income"),
    ]);

  return (
    <RecurringView
      data={data}
      accounts={accounts}
      expenseCategories={expenseCategories}
      incomeCategories={incomeCategories}
    />
  );
}

export default function MoneyRecurringPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
        </div>
      }
    >
      <RecurringPageContent />
    </Suspense>
  );
}
