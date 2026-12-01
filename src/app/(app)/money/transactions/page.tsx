import { connection } from "next/server";
import { Suspense } from "react";

import { TransactionsView } from "@/components/money/transactions-view";
import { currentMonthKey, isMonthKey } from "@/lib/dates";
import {
  listCategoriesRecentFirst,
  listFinAccounts,
  listFinCategories,
  listFinTransactions,
} from "@/lib/money/transaction-queries";

type PageProps = {
  searchParams: Promise<{
    month?: string;
    kind?: string;
    category?: string;
    account?: string;
    q?: string;
  }>;
};

async function TransactionsPageContent({ searchParams }: PageProps) {
  await connection();
  const params = await searchParams;
  const month =
    params.month && isMonthKey(params.month)
      ? params.month
      : currentMonthKey();
  const kind =
    params.kind === "income" || params.kind === "expense"
      ? params.kind
      : "all";
  const categoryId = params.category ? Number(params.category) : undefined;
  const accountId = params.account ? Number(params.account) : undefined;

  const [data, accounts, expenseCategories, incomeCategories, allCategories] =
    await Promise.all([
      listFinTransactions({
        month,
        kind,
        categoryId:
          categoryId != null && Number.isInteger(categoryId) && categoryId > 0
            ? categoryId
            : undefined,
        accountId:
          accountId != null && Number.isInteger(accountId) && accountId > 0
            ? accountId
            : undefined,
        q: params.q,
      }),
      listFinAccounts(),
      listCategoriesRecentFirst("expense"),
      listCategoriesRecentFirst("income"),
      listFinCategories(),
    ]);

  return (
    <TransactionsView
      data={data}
      accounts={accounts}
      expenseCategories={expenseCategories}
      incomeCategories={incomeCategories}
      allCategories={allCategories}
    />
  );
}

export default function MoneyTransactionsPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="h-20 animate-pulse rounded-lg bg-muted" />
            <div className="h-20 animate-pulse rounded-lg bg-muted" />
            <div className="h-20 animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
        </div>
      }
    >
      <TransactionsPageContent {...props} />
    </Suspense>
  );
}
