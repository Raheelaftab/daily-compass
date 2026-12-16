"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { deleteFinTransaction } from "@/actions/finance";
import { MoneySubnav } from "@/components/money/money-subnav";
import { QuickAddSheet } from "@/components/money/quick-add-sheet";
import { TransactionFormSheet } from "@/components/money/transaction-form-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  selectIdItems,
  selectItems,
} from "@/components/ui/select";
import { addMonths, formatMonthLabel } from "@/lib/dates";
import { formatMoney } from "@/lib/money/format";
import type {
  FinAccountOption,
  FinCategoryOption,
  FinTransactionListResult,
  FinTransactionRow,
} from "@/lib/money/transaction-queries";

type TransactionsViewProps = {
  data: FinTransactionListResult;
  accounts: FinAccountOption[];
  expenseCategories: FinCategoryOption[];
  incomeCategories: FinCategoryOption[];
  allCategories: FinCategoryOption[];
};

export function TransactionsView({
  data,
  accounts,
  expenseCategories,
  incomeCategories,
  allCategories,
}: TransactionsViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const [quickOpen, setQuickOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FinTransactionRow | null>(null);
  const [search, setSearch] = useState(data.filters.q ?? "");

  function pushFilters(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value == null || value === "" || value === "all") params.delete(key);
      else params.set(key, value);
    }
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `/money/transactions?${query}` : "/money/transactions");
    });
  }

  function onDelete(row: FinTransactionRow) {
    if (!window.confirm("Delete this transaction?")) return;
    startTransition(async () => {
      const result = await deleteFinTransaction({ id: row.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Transaction deleted");
    });
  }

  const month = data.filters.month;
  const defaultAccount =
    accounts.find((a) => a.type === "checking")?.id ?? accounts[0]?.id ?? null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <MoneySubnav />
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transactions</h1>
          <p className="text-sm text-muted-foreground">
            {formatMonthLabel(month)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            Add
          </Button>
          <Button
            type="button"
            className="h-11 gap-1.5"
            onClick={() => setQuickOpen(true)}
          >
            <Plus className="size-4" />
            Quick
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border p-3">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Income
          </p>
          <p className="text-lg font-semibold tabular-nums text-chart-2">
            {formatMoney(data.totals.incomeUsdCents, "USD")}
          </p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Spent
          </p>
          <p className="text-lg font-semibold tabular-nums">
            {formatMoney(data.totals.expenseUsdCents, "USD")}
          </p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Net
          </p>
          <p className="text-lg font-semibold tabular-nums">
            {formatMoney(data.totals.netUsdCents, "USD")}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => pushFilters({ month: addMonths(month, -1) })}
        >
          Prev
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => pushFilters({ month: addMonths(month, 1) })}
        >
          Next
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          items={selectItems([
            { value: "all", label: "All kinds" },
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
          ])}
          value={data.filters.kind ?? "all"}
          onValueChange={(value) => {
            if (value) pushFilters({ kind: value });
          }}
        >
          <SelectTrigger className="h-11 w-full">
            <SelectValue placeholder="Kind" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All kinds</SelectItem>
            <SelectItem value="expense">Expense</SelectItem>
            <SelectItem value="income">Income</SelectItem>
          </SelectContent>
        </Select>

        <Select
          items={selectIdItems(allCategories, [
            { value: "all", label: "All categories" },
          ])}
          value={
            data.filters.categoryId != null
              ? String(data.filters.categoryId)
              : "all"
          }
          onValueChange={(value) => {
            if (value) pushFilters({ category: value });
          }}
        >
          <SelectTrigger className="h-11 w-full">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {allCategories.map((cat) => (
              <SelectItem key={cat.id} value={String(cat.id)}>
                {cat.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          items={selectIdItems(accounts, [
            { value: "all", label: "All accounts" },
          ])}
          value={
            data.filters.accountId != null
              ? String(data.filters.accountId)
              : "all"
          }
          onValueChange={(value) => {
            if (value) pushFilters({ account: value });
          }}
        >
          <SelectTrigger className="h-11 w-full">
            <SelectValue placeholder="Account" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All accounts</SelectItem>
            {accounts.map((account) => (
              <SelectItem key={account.id} value={String(account.id)}>
                {account.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            pushFilters({ q: search.trim() || null });
          }}
        >
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes"
            className="h-11"
          />
          <Button type="submit" variant="outline" className="h-11 shrink-0">
            Search
          </Button>
        </form>
      </div>

      {data.rows.length === 0 ? (
        <EmptyState className="py-12">No transactions this month</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.rows.map((row) => (
            <li
              key={row.id}
              className="flex items-start justify-between gap-3 px-3 py-3"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-sm font-medium">
                  {row.kind === "transfer"
                    ? `Card payment${row.toAccountName ? ` · ${row.toAccountName}` : ""}`
                    : row.kind === "loan_payment"
                      ? (row.loanName ?? "Loan payment")
                      : (row.categoryName ?? "Uncategorized")}
                  {row.kind === "transfer" ? (
                    <Badge variant="outline" className="ml-2">
                      Transfer
                    </Badge>
                  ) : null}
                  {row.isOpeningBalance ? (
                    <Badge variant="secondary" className="ml-2">
                      Opening
                    </Badge>
                  ) : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.date} · {row.accountName ?? "No account"}
                  {row.note ? ` · ${row.note}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span
                  className={`text-sm font-semibold tabular-nums ${
                    row.kind === "income"
                      ? "text-chart-2"
                      : row.kind === "transfer"
                        ? "text-muted-foreground"
                        : ""
                  }`}
                >
                  {row.kind === "income"
                    ? "+"
                    : row.kind === "transfer"
                      ? ""
                      : "−"}
                  {formatMoney(row.amountCents, row.currency)}
                </span>
                {row.kind === "income" || row.kind === "expense" ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11"
                      aria-label="Edit"
                      onClick={() => {
                        setEditing(row);
                        setFormOpen(true);
                      }}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 text-destructive"
                      aria-label="Delete"
                      onClick={() => onDelete(row)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <QuickAddSheet
        open={quickOpen}
        onOpenChange={setQuickOpen}
        accounts={accounts}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        defaultAccountId={defaultAccount}
      />
      <TransactionFormSheet
        open={formOpen}
        onOpenChange={setFormOpen}
        accounts={accounts}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        editing={editing}
      />
    </div>
  );
}
