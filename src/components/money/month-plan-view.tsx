"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import {
  markFinRecurringPaid,
  undoFinRecurringPaid,
} from "@/actions/finance";
import { ClearCardsBox } from "@/components/money/clear-cards-box";
import { MoneySubnav } from "@/components/money/money-subnav";
import { MonthPicker } from "@/components/money/month-picker";
import { ProgressBar } from "@/components/money/progress-bar";
import { SavedPlanCard } from "@/components/money/saved-plan-card";
import { SavedPlanEditor } from "@/components/money/saved-plan-editor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatMonthLabel, formatShortDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money/format";
import type { ClearCardsData } from "@/lib/money/clear-cards-queries";
import type { PlanItemStatus } from "@/lib/money/plan";
import type {
  MonthPlanData,
  PlanTimelineItem,
} from "@/lib/money/plan-queries";
import type { SavedMonthPlan } from "@/lib/money/saved-plan-queries";
import { cn } from "@/lib/utils";

type MonthPlanViewProps = {
  data: MonthPlanData;
  savedPlan?: SavedMonthPlan | null;
  clearCards?: ClearCardsData | null;
};

function statusLabel(status: PlanItemStatus): string {
  if (status === "paid") return "✅ Paid";
  if (status === "overdue") return "🔴 Overdue";
  if (status === "none") return "No payment due this month";
  return "⏳ Due";
}

function TimelineRow({
  item,
  pending,
  onMarkPaid,
  onUndo,
}: {
  item: PlanTimelineItem;
  pending: boolean;
  onMarkPaid: (recurringId: number, dueDate: string) => void;
  onUndo: (recurringId: number, transactionId: number, dueDate: string) => void;
}) {
  const overdue = item.status === "overdue";
  const paid = item.status === "paid";
  const paidDate = item.kind === "bill" ? item.paidDate : null;
  const undoTransactionId =
    item.kind === "bill" && paid ? item.transactionId : null;
  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-lg border px-3 py-3 sm:flex-row sm:items-center sm:justify-between",
        overdue && "border-red-500/40 bg-red-500/5",
        paid && "bg-muted/50",
      )}
    >
      <div className={cn("min-w-0", paid && "text-muted-foreground")}>
        <p
          className={cn(
            "flex flex-wrap items-center gap-2 font-medium",
            overdue && "text-red-600 dark:text-red-400",
          )}
        >
          <span>
            {item.name}
            {item.kind === "card" && item.last4 ? ` ····${item.last4}` : ""}
          </span>
          {paid ? <Badge variant="secondary">Paid</Badge> : null}
        </p>
        <p className="text-xs text-muted-foreground">
          {item.kind === "bill"
            ? "Fixed bill"
            : item.kind === "card"
              ? "Card payment"
              : "Loan payment"}{" "}
          · {item.status === "none" ? "next due" : "due"}{" "}
          {formatShortDate(item.dueDate)}
          {paidDate ? ` · paid ${formatShortDate(paidDate)}` : ""}
          {item.status === "none"
            ? ""
            : ` · ${formatMoney(item.amountCents, item.currency)}`}
          {item.kind === "card"
            ? ` · balance ${formatMoney(item.balanceOwedCents, item.currency)}`
            : ""}
        </p>
        {paid ? null : (
          <p
            className={cn(
              "mt-1 text-sm",
              overdue
                ? "text-red-600 dark:text-red-400"
                : "text-muted-foreground",
            )}
          >
            {statusLabel(item.status)}
          </p>
        )}
      </div>
      {item.kind === "bill" && !paid ? (
        <Button
          type="button"
          size="sm"
          className="h-11 shrink-0"
          disabled={pending}
          onClick={() => onMarkPaid(item.recurringId, item.dueDate)}
        >
          Mark paid
        </Button>
      ) : null}
      {item.kind === "bill" && undoTransactionId != null ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-11 shrink-0"
          disabled={pending}
          onClick={() =>
            onUndo(item.recurringId, undoTransactionId, item.dueDate)
          }
        >
          Undo
        </Button>
      ) : null}
    </li>
  );
}

export function MonthPlanView({
  data,
  savedPlan,
  clearCards,
}: MonthPlanViewProps) {
  const [pending, startTransition] = useTransition();
  const { totals } = data;

  function onMarkPaid(recurringId: number, dueDate: string) {
    startTransition(async () => {
      const result = await markFinRecurringPaid({ id: recurringId, dueDate });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Marked paid");
      if (result.alerts) {
        for (const alert of result.alerts) {
          toast.warning(alert, { duration: 10_000 });
        }
      }
    });
  }

  function onUndo(
    recurringId: number,
    transactionId: number,
    dueDate: string,
  ) {
    startTransition(async () => {
      const result = await undoFinRecurringPaid({
        id: recurringId,
        transactionId,
        dueDate,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Payment undone");
    });
  }

  const summaryTiles = (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <Card className="gap-1 py-3">
          <CardHeader className="gap-1 px-3 sm:px-4">
            <CardDescription className="text-[10px] font-medium tracking-wide uppercase sm:text-xs">
              Expected
            </CardDescription>
            <CardTitle className="text-lg font-semibold tabular-nums sm:text-xl">
              {formatMoney(totals.expectedUsdCents)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="gap-1 py-3">
          <CardHeader className="gap-1 px-3 sm:px-4">
            <CardDescription className="text-[10px] font-medium tracking-wide uppercase sm:text-xs">
              Paid / spent
            </CardDescription>
            <CardTitle className="text-lg font-semibold tabular-nums sm:text-xl">
              {formatMoney(totals.paidOrSpentUsdCents)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="gap-1 py-3">
          <CardHeader className="gap-1 px-3 sm:px-4">
            <CardDescription className="text-[10px] font-medium tracking-wide uppercase sm:text-xs">
              Remaining
            </CardDescription>
            <CardTitle className="text-lg font-semibold tabular-nums sm:text-xl">
              {formatMoney(totals.remainingUsdCents)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="gap-1 py-3">
          <CardHeader className="gap-1 px-3 sm:px-4">
            <CardDescription className="text-[10px] font-medium tracking-wide uppercase sm:text-xs">
              Cash left after plan
            </CardDescription>
            <CardTitle
              className={cn(
                "text-lg font-semibold tabular-nums sm:text-xl",
                totals.cashLeftAfterPlanUsdCents < 0 &&
                  "text-red-600 dark:text-red-400",
              )}
            >
              {formatMoney(totals.cashLeftAfterPlanUsdCents)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3 sm:px-4">
            <p className="text-xs text-muted-foreground">
              Cash {formatMoney(totals.cashUsdCents)} + income expected{" "}
              {formatMoney(totals.incomeStillExpectedUsdCents)} − still due{" "}
              {formatMoney(totals.stillDueUsdCents)}
            </p>
          </CardContent>
        </Card>
      </div>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-8">
      <MoneySubnav />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Monthly plan</h1>
          <p className="text-sm text-muted-foreground">
            Expected vs paid · {formatMonthLabel(data.month)}
          </p>
        </div>
        <MonthPicker month={data.month} basePath="/money/plan" />
      </div>

      {clearCards && data.month >= data.today.slice(0, 7) ? (
        <ClearCardsBox
          data={clearCards}
          today={data.today}
          details={summaryTiles}
        />
      ) : (
        summaryTiles
      )}

      <SavedPlanCard
        content={savedPlan?.content ?? ""}
        updatedAt={savedPlan?.updatedAt ?? null}
        action={
          <SavedPlanEditor
            month={data.month}
            initialContent={savedPlan?.content ?? ""}
          />
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Due this month</CardTitle>
          <CardDescription>
            Bills, card payments, and loans · overdue first
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.timeline.length === 0 ? (
            <EmptyState className="border-0 py-4">
              Nothing scheduled for this month
            </EmptyState>
          ) : (
            <ul className="space-y-2">
              {data.timeline.map((item) => (
                <TimelineRow
                  key={`${item.kind}-${item.id}-${item.dueDate}`}
                  item={item}
                  pending={pending}
                  onMarkPaid={onMarkPaid}
                  onUndo={onUndo}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Budgets</CardTitle>
          <CardDescription>Category budgets vs spent</CardDescription>
        </CardHeader>
        <CardContent>
          {data.budgets.length === 0 ? (
            <EmptyState className="border-0 py-4">
              No category budgets set
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {data.budgets.map((row) => (
                <li key={row.categoryId} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{row.name}</span>
                    <span
                      className={cn(
                        "tabular-nums",
                        row.leftUsdCents < 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-muted-foreground",
                      )}
                    >
                      {formatMoney(row.spentUsdCents)} /{" "}
                      {formatMoney(row.budgetUsdCents)}
                      {row.leftUsdCents < 0
                        ? ` · over ${formatMoney(Math.abs(row.leftUsdCents))}`
                        : ` · ${formatMoney(row.leftUsdCents)} left`}
                    </span>
                  </div>
                  <ProgressBar percent={row.percent} tone="budget" />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
