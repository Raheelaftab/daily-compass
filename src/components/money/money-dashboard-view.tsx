"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { markFinRecurringPaid } from "@/actions/finance";
import { MoneyCategoryChart } from "@/components/charts/money-category-chart";
import { MoneyTrendChart } from "@/components/charts/money-trend-chart";
import { MoneySubnav } from "@/components/money/money-subnav";
import { MonthPicker } from "@/components/money/month-picker";
import { ProgressBar } from "@/components/money/progress-bar";
import { QuickAddSheet } from "@/components/money/quick-add-sheet";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatShortDate } from "@/lib/dates";
import type { MoneyDashboardData } from "@/lib/money/dashboard-queries";
import { formatMoney } from "@/lib/money/format";
import type { MoneyRightNow } from "@/lib/money/right-now";
import { formatPayoffMonth } from "@/lib/money/loan-queries";
import { cn } from "@/lib/utils";

type MoneyDashboardViewProps = {
  data: MoneyDashboardData;
};

function KpiCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card className="gap-1 py-3">
      <CardHeader className="gap-1 px-3 sm:px-4">
        <CardDescription className="text-[10px] font-medium tracking-wide uppercase sm:text-xs">
          {label}
        </CardDescription>
        <CardTitle className="text-lg font-semibold tabular-nums sm:text-xl">
          {value}
        </CardTitle>
      </CardHeader>
      {hint ? (
        <CardContent className="px-3 sm:px-4">
          <p className="text-xs text-muted-foreground">{hint}</p>
        </CardContent>
      ) : null}
    </Card>
  );
}

function RightNowPanel({ rightNow }: { rightNow: MoneyRightNow }) {
  const negative = rightNow.realMoneyUsdCents < 0;
  return (
    <Card>
      <CardHeader className="gap-1">
        <CardDescription className="text-xs font-medium tracking-wide uppercase">
          Money right now
        </CardDescription>
        <CardTitle
          className={cn(
            "text-4xl font-semibold tabular-nums",
            negative && "text-red-600 dark:text-red-400",
          )}
        >
          {formatMoney(rightNow.realMoneyUsdCents)}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Real money = cash − cards owed
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <section aria-label="Cash" className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-medium">Cash</h3>
              <span className="text-sm font-semibold tabular-nums">
                {formatMoney(rightNow.cashUsdCents)}
              </span>
            </div>
            <ul className="space-y-0.5 text-sm text-muted-foreground">
              {rightNow.cashAccounts.map((account) => (
                <li
                  key={account.id}
                  className="flex items-baseline justify-between gap-2"
                >
                  <span>{account.name}</span>
                  <span className="tabular-nums">
                    {formatMoney(account.balanceUsdCents)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-label="Cards owed" className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-medium">Cards owed</h3>
              <span className="text-sm font-semibold tabular-nums">
                {formatMoney(rightNow.cardsOwedUsdCents)}
              </span>
            </div>
            <ul className="space-y-0.5 text-sm text-muted-foreground">
              {rightNow.cards.map((card) => (
                <li
                  key={card.id}
                  className="flex items-baseline justify-between gap-2"
                >
                  <span className="truncate">{card.name}</span>
                  <span className="shrink-0 tabular-nums">
                    {formatMoney(card.owedUsdCents)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t pt-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">
              Still due this month
            </dt>
            <dd className="text-lg font-semibold tabular-nums">
              {formatMoney(rightNow.stillDueUsdCents)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              Cash after this month&apos;s dues
            </dt>
            <dd
              className={cn(
                "text-lg font-semibold tabular-nums",
                rightNow.cashAfterDuesUsdCents < 0 &&
                  "text-red-600 dark:text-red-400",
              )}
            >
              {formatMoney(rightNow.cashAfterDuesUsdCents)}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export function MoneyDashboardView({ data }: MoneyDashboardViewProps) {
  const [quickOpen, setQuickOpen] = useState(false);
  const [, startTransition] = useTransition();
  const { kpis } = data;
  const defaultAccount =
    data.accounts.find((a) => a.type === "checking")?.id ??
    data.accounts[0]?.id ??
    null;

  const fixedTotal =
    data.fixedVariable.fixedUsdCents +
    data.fixedVariable.variableUsdCents +
    data.fixedVariable.uncategorizedUsdCents;
  const fixedPct =
    fixedTotal > 0
      ? Math.round((data.fixedVariable.fixedUsdCents / fixedTotal) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-20">
      <MoneySubnav />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Money</h1>
          <p className="text-sm text-muted-foreground">Monthly overview</p>
        </div>
        <MonthPicker month={data.month} />
      </div>

      <RightNowPanel rightNow={data.rightNow} />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        <KpiCard label="Income" value={formatMoney(kpis.incomeUsdCents)} />
        <KpiCard label="Spent" value={formatMoney(kpis.spentUsdCents)} />
        <KpiCard label="Net" value={formatMoney(kpis.netUsdCents)} />
        <KpiCard
          label="Savings rate"
          value={
            kpis.savingsRatePercent == null
              ? "—"
              : `${kpis.savingsRatePercent}%`
          }
        />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Monthly plan</CardTitle>
            <CardDescription>
              Expected {formatMoney(data.plan.totals.expectedUsdCents)} · paid{" "}
              {formatMoney(data.plan.totals.paidOrSpentUsdCents)} · remaining{" "}
              {formatMoney(data.plan.totals.remainingUsdCents)}
            </CardDescription>
          </div>
          <Link
            href={`/money/plan?month=${data.month}`}
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Open
          </Link>
        </CardHeader>
        <CardContent>
          {data.plan.timeline.filter((i) => i.status === "overdue").length >
          0 ? (
            <ul className="space-y-1 text-sm text-red-600 dark:text-red-400">
              {data.plan.timeline
                .filter((i) => i.status === "overdue")
                .slice(0, 3)
                .map((item) => (
                  <li key={`${item.kind}-${item.id}`}>
                    🔴 {item.name} · {formatShortDate(item.dueDate)}
                  </li>
                ))}
            </ul>
          ) : data.plan.timeline.length === 0 ? (
            <EmptyState className="border-0 py-2">
              No bills due this month
            </EmptyState>
          ) : (
            <p className="text-sm text-muted-foreground">
              {
                data.plan.timeline.filter(
                  (i) => i.status === "due" || i.status === "overdue",
                ).length
              }{" "}
              still unpaid ·{" "}
              {data.plan.timeline.filter((i) => i.status === "paid").length}{" "}
              paid
              {` · cash left after plan ${formatMoney(data.plan.totals.cashLeftAfterPlanUsdCents)}`}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Cards</CardTitle>
            <CardDescription>
              {data.cards.cards.length === 0
                ? "Credit cards"
                : data.cards.totalUtilizationPercent != null
                  ? `${data.cards.totalUtilizationPercent}% overall utilization`
                  : `${data.cards.cards.length} card${data.cards.cards.length === 1 ? "" : "s"}`}
            </CardDescription>
          </div>
          <Link
            href="/money/cards"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Open
          </Link>
        </CardHeader>
        <CardContent>
          {data.cards.cards.length === 0 ? (
            <EmptyState className="border-0 py-4">
              No credit cards yet
            </EmptyState>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-muted-foreground">Balance</p>
                  <p className="text-lg font-semibold tabular-nums">
                    {formatMoney(data.cards.totalBalanceOwedCents)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Limit</p>
                  <p className="text-lg font-semibold tabular-nums">
                    {data.cards.totalLimitCents > 0
                      ? formatMoney(data.cards.totalLimitCents)
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Utilization</p>
                  <p
                    className={cn(
                      "text-lg font-semibold tabular-nums",
                      data.cards.totalUtilizationPercent != null &&
                        data.cards.totalUtilizationPercent > 50
                        ? "text-red-600 dark:text-red-400"
                        : data.cards.totalUtilizationPercent != null &&
                            data.cards.totalUtilizationPercent >= 30
                          ? "text-amber-600 dark:text-amber-400"
                          : undefined,
                    )}
                  >
                    {data.cards.totalUtilizationPercent != null
                      ? `${data.cards.totalUtilizationPercent}%`
                      : "—"}
                  </p>
                </div>
              </div>
              {data.cards.totalUtilizationPercent != null ? (
                <ProgressBar
                  percent={data.cards.totalUtilizationPercent}
                  tone="utilization"
                />
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Left to spend</CardTitle>
          <CardDescription>
            You can still spend{" "}
            {formatMoney(data.leftToSpend.nonFixedLeftUsdCents)} this month on
            non-fixed things
            {data.leftToSpend.daysLeft > 0
              ? ` · ${data.leftToSpend.daysLeft} day${data.leftToSpend.daysLeft === 1 ? "" : "s"} left`
              : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.leftToSpend.rows.length === 0 ? (
            <EmptyState className="border-0 py-4">
              Set category budgets to track what&apos;s left
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {data.leftToSpend.rows.map((row) => (
                <li key={row.categoryId} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{row.name}</span>
                    <span
                      className={
                        row.overBudget
                          ? "tabular-nums text-red-600 dark:text-red-400"
                          : "tabular-nums text-muted-foreground"
                      }
                    >
                      {row.overBudget
                        ? `Over ${formatMoney(Math.abs(row.leftUsdCents))}`
                        : `${formatMoney(Math.max(0, row.leftUsdCents))} left`}
                      {!row.overBudget && row.dailyAllowanceUsdCents != null
                        ? ` · ${formatMoney(row.dailyAllowanceUsdCents)}/day`
                        : ""}
                    </span>
                  </div>
                  <ProgressBar
                    percent={row.percent}
                    tone="budget"
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Spending by category</CardTitle>
          <CardDescription>Spent vs budget this month</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <MoneyCategoryChart data={data.categories} />
          {data.categories.length === 0 ? null : (
            <ul className="space-y-3">
              {data.categories.map((cat) => (
                <li key={cat.categoryId} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{cat.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {formatMoney(cat.spentUsdCents)}
                      {cat.budgetUsdCents != null
                        ? ` / ${formatMoney(cat.budgetUsdCents)}`
                        : ""}
                    </span>
                  </div>
                  {cat.budgetPercent != null ? (
                    <ProgressBar
                      percent={cat.budgetPercent}
                      tone="budget"
                    />
                  ) : (
                    <ProgressBar
                      percent={
                        kpis.spentUsdCents > 0
                          ? Math.round(
                              (cat.spentUsdCents / kpis.spentUsdCents) * 100,
                            )
                          : 0
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fixed vs variable</CardTitle>
          <CardDescription>
            {fixedTotal > 0
              ? `${fixedPct}% fixed this month`
              : "No expense split yet"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-muted-foreground">Fixed</p>
              <p className="text-lg font-semibold tabular-nums">
                {formatMoney(data.fixedVariable.fixedUsdCents)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Variable</p>
              <p className="text-lg font-semibold tabular-nums">
                {formatMoney(data.fixedVariable.variableUsdCents)}
              </p>
            </div>
          </div>
          {fixedTotal > 0 ? (
            <div className="flex h-3 overflow-hidden rounded-full bg-muted">
              <div
                className="bg-foreground/80"
                style={{
                  width: `${(data.fixedVariable.fixedUsdCents / fixedTotal) * 100}%`,
                }}
              />
              <div
                className="bg-foreground/40"
                style={{
                  width: `${(data.fixedVariable.variableUsdCents / fixedTotal) * 100}%`,
                }}
              />
              <div
                className="bg-foreground/20"
                style={{
                  width: `${(data.fixedVariable.uncategorizedUsdCents / fixedTotal) * 100}%`,
                }}
              />
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Upcoming 14 days</CardTitle>
            <CardDescription>Recurring due soon</CardDescription>
          </div>
          <Link
            href="/money/recurring"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            All
          </Link>
        </CardHeader>
        <CardContent>
          {data.upcoming.length === 0 ? (
            <EmptyState className="border-0 py-4">
              Nothing due in the next 14 days
            </EmptyState>
          ) : (
            <ul className="space-y-2">
              {data.upcoming.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatShortDate(item.nextDate)} ·{" "}
                      {formatMoney(item.amountCents, item.currency)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-11"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await markFinRecurringPaid({
                          id: item.id,
                        });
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
                    }}
                  >
                    Mark paid
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Loans</CardTitle>
              <CardDescription>Remaining & payoff</CardDescription>
            </div>
            <Link
              href="/money/loans"
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              All
            </Link>
          </CardHeader>
          <CardContent>
            {data.loans.length === 0 ? (
              <EmptyState className="border-0 py-4">No active loans</EmptyState>
            ) : (
              <ul className="space-y-3">
                {data.loans.slice(0, 4).map((loan) => (
                  <li key={loan.id} className="space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <Link
                        href={`/money/loans/${loan.id}`}
                        className="font-medium hover:underline"
                      >
                        {loan.name}
                      </Link>
                      <span className="tabular-nums text-muted-foreground">
                        {formatMoney(
                          loan.derived.remainingCents,
                          loan.currency,
                        )}
                      </span>
                    </div>
                    <ProgressBar percent={loan.derived.paidPercent} />
                    <p className="text-xs text-muted-foreground">
                      {loan.derived.paidPercent}% paid · payoff{" "}
                      {formatPayoffMonth(loan.derived.projectedPayoffMonth)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Goals</CardTitle>
              <CardDescription>Savings progress</CardDescription>
            </div>
            <Link
              href="/money/goals"
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              All
            </Link>
          </CardHeader>
          <CardContent>
            {data.goals.length === 0 ? (
              <EmptyState className="border-0 py-4">No active goals</EmptyState>
            ) : (
              <ul className="space-y-3">
                {data.goals.slice(0, 4).map((goal) => (
                  <li key={goal.id} className="space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="font-medium">{goal.name}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {goal.derived.progressPercent}%
                      </span>
                    </div>
                    <ProgressBar percent={goal.derived.progressPercent} />
                    <p className="text-xs text-muted-foreground">
                      {formatMoney(goal.derived.contributedCents, goal.currency)}{" "}
                      of {formatMoney(goal.targetCents, goal.currency)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>6-month trend</CardTitle>
          <CardDescription>Income vs spending</CardDescription>
        </CardHeader>
        <CardContent>
          <MoneyTrendChart data={data.trend} />
        </CardContent>
      </Card>

      <Button
        type="button"
        className="fixed right-4 bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.75rem)] z-30 size-14 rounded-full shadow-lg md:bottom-6"
        aria-label="Quick add"
        onClick={() => setQuickOpen(true)}
      >
        <Plus className="size-6" />
      </Button>

      <QuickAddSheet
        open={quickOpen}
        onOpenChange={setQuickOpen}
        accounts={data.accounts}
        expenseCategories={data.expenseCategories}
        incomeCategories={data.incomeCategories}
        defaultAccountId={defaultAccount}
      />
    </div>
  );
}
