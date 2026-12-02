"use client";

import { useState, useTransition } from "react";
import { Pause, Pencil, Play, Plus, SkipForward } from "lucide-react";
import { toast } from "sonner";

import {
  markFinRecurringPaid,
  pauseFinRecurring,
  skipFinRecurring,
} from "@/actions/finance";
import { MoneySubnav } from "@/components/money/money-subnav";
import { RecurringFormSheet } from "@/components/money/recurring-form-sheet";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatShortDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money/format";
import type {
  FinRecurringListResult,
  FinRecurringRow,
} from "@/lib/money/recurring-queries";
import type {
  FinAccountOption,
  FinCategoryOption,
} from "@/lib/money/transaction-queries";

type RecurringViewProps = {
  data: FinRecurringListResult;
  accounts: FinAccountOption[];
  expenseCategories: FinCategoryOption[];
  incomeCategories: FinCategoryOption[];
};

export function RecurringView({
  data,
  accounts,
  expenseCategories,
  incomeCategories,
}: RecurringViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FinRecurringRow | null>(null);
  const [, startTransition] = useTransition();

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(row: FinRecurringRow) {
    setEditing(row);
    setFormOpen(true);
  }

  function runAction(
    label: string,
    action: () => Promise<
      { ok: true; alerts?: string[] } | { ok: false; error: string }
    >,
  ) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(label);
      if (result.alerts) {
        for (const alert of result.alerts) {
          toast.warning(alert, { duration: 10_000 });
        }
      }
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <MoneySubnav />
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Recurring</h1>
          <p className="text-sm text-muted-foreground">
            Subscriptions, bills, and regular income
          </p>
        </div>
        <Button type="button" className="h-11" onClick={openCreate}>
          <Plus className="size-4" />
          Add
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="gap-1 py-4">
          <CardHeader className="gap-1 px-4">
            <CardDescription className="text-xs font-medium tracking-wide uppercase">
              Monthly subscriptions
            </CardDescription>
            <CardTitle className="text-xl font-semibold tabular-nums">
              {formatMoney(data.totals.subscriptionsMonthlyUsdCents)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="gap-1 py-4">
          <CardHeader className="gap-1 px-4">
            <CardDescription className="text-xs font-medium tracking-wide uppercase">
              Monthly fixed bills
            </CardDescription>
            <CardTitle className="text-xl font-semibold tabular-nums">
              {formatMoney(data.totals.billsMonthlyUsdCents)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {data.rows.length === 0 ? (
        <EmptyState>No recurring items yet. Add a subscription or bill.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {data.rows.map((row) => (
            <li
              key={row.id}
              className="rounded-xl border bg-card p-4 ring-1 ring-foreground/5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{row.name}</p>
                    {!row.active ? (
                      <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        Paused
                      </span>
                    ) : null}
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs capitalize text-muted-foreground">
                      {row.type}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {formatMoney(row.amountCents, row.currency)} · {row.cycle} ·
                    next {formatShortDate(row.nextDate)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    ≈ {formatMoney(row.monthlyEquivalentUsdCents)} / mo
                    {row.categoryName ? ` · ${row.categoryName}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.active ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        className="h-11"
                        onClick={() =>
                          runAction("Marked paid", () =>
                            markFinRecurringPaid({ id: row.id }),
                          )
                        }
                      >
                        Mark paid
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-11"
                        onClick={() =>
                          runAction("Skipped", () =>
                            skipFinRecurring({ id: row.id }),
                          )
                        }
                      >
                        <SkipForward className="size-4" />
                        Skip
                      </Button>
                    </>
                  ) : null}
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="size-11"
                    aria-label={row.active ? "Pause" : "Resume"}
                    onClick={() =>
                      runAction(row.active ? "Paused" : "Resumed", () =>
                        pauseFinRecurring({ id: row.id }),
                      )
                    }
                  >
                    {row.active ? (
                      <Pause className="size-4" />
                    ) : (
                      <Play className="size-4" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="size-11"
                    aria-label="Edit"
                    onClick={() => openEdit(row)}
                  >
                    <Pencil className="size-4" />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <RecurringFormSheet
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
