import { connection } from "next/server";
import { Suspense } from "react";

import { CsvImportPanel } from "@/components/money/csv-import-panel";
import { MoneySubnav } from "@/components/money/money-subnav";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { listFinCategoryRules } from "@/lib/money/category-rules-queries";
import {
  listFinAccounts,
  listFinCategories,
} from "@/lib/money/transaction-queries";
import { currentMonthKey, monthEnd, monthStart } from "@/lib/dates";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

async function MoneySettingsContent() {
  await connection();
  const [accounts, categories, rules] = await Promise.all([
    listFinAccounts(),
    listFinCategories(),
    listFinCategoryRules(),
  ]);

  const month = currentMonthKey();
  const exportHref = `/api/export/transactions?from=${monthStart(month)}&to=${monthEnd(month)}`;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <MoneySubnav />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Money settings</h1>
        <p className="text-sm text-muted-foreground">
          CSV import/export and category rules
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Export</CardTitle>
          <CardDescription>
            Download this month&apos;s transactions as CSV
          </CardDescription>
        </CardHeader>
        <CardContent>
          <a
            href={exportHref}
            className={cn(buttonVariants({ variant: "outline" }), "h-11")}
          >
            Export this month
          </a>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Import CSV</CardTitle>
          <CardDescription>
            Bank statement import with column mapping and dedupe
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CsvImportPanel
            accounts={accounts}
            categories={categories}
            rules={rules.map((r) => ({
              pattern: r.pattern,
              categoryId: r.categoryId,
            }))}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Category rules</CardTitle>
          <CardDescription>
            Keyword patterns used to auto-categorize imports
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rules.length === 0 ? (
            <EmptyState>No rules yet. Run db:seed to load defaults.</EmptyState>
          ) : (
            <ul className="divide-y rounded-lg border">
              {rules.map((rule) => (
                <li key={rule.id} className="px-3 py-3 text-sm">
                  <p className="font-medium">{rule.categoryName}</p>
                  <p className="text-xs break-all text-muted-foreground">
                    {rule.pattern}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function MoneySettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
        </div>
      }
    >
      <MoneySettingsContent />
    </Suspense>
  );
}
