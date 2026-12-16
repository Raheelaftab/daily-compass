"use client";

import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import {
  deleteFinExpectedIncome,
  setFinExpectedIncomeReceived,
} from "@/actions/finance";
import { ExpectedIncomeSheet } from "@/components/money/expected-income-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatMonthLabel, formatShortDate } from "@/lib/dates";
import type { ClearCardsData } from "@/lib/money/clear-cards-queries";
import { formatMoney } from "@/lib/money/format";
import { cn } from "@/lib/utils";

type ClearCardsBoxProps = {
  data: ClearCardsData;
  today: string;
  /** The old summary numbers, shown behind the "Details" toggle. */
  details: ReactNode;
};

const RED = "text-red-600 dark:text-red-400";
const GREEN = "text-green-600 dark:text-green-400";

function monthName(month: string): string {
  return formatMonthLabel(month).split(" ")[0];
}

function MathLine({
  sign,
  label,
  cents,
}: {
  sign: "" | "−" | "+";
  label: string;
  cents: number;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-sm text-muted-foreground">
        {sign ? <span className="mr-1.5 inline-block w-3">{sign}</span> : null}
        {label}
      </dt>
      <dd className="text-lg font-semibold tabular-nums">
        {formatMoney(cents)}
      </dd>
    </div>
  );
}

function CardPaymentsTable({ data }: { data: ClearCardsData }) {
  const { rows } = data.cardPayments;
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No credit cards yet.</p>
    );
  }
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full border-collapse text-xs sm:text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="px-1 py-1.5 font-medium">Card</th>
            <th className="px-1 py-1.5 font-medium">Due</th>
            <th className="px-1 py-1.5 text-right font-medium">To pay</th>
            <th className="px-1 py-1.5 text-right font-medium">Paid</th>
            <th className="px-1 py-1.5 text-right font-medium">Left</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className={cn(
                "border-b",
                row.leftUsdCents === 0 && "text-muted-foreground",
              )}
            >
              <td className="px-1 py-2">
                <span className="block max-w-[7.5rem] truncate font-medium sm:max-w-none">
                  {row.name}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {row.kind === "pay_in_full"
                    ? "Pay in full"
                    : row.notDueThisMonth
                      ? "Not due this month"
                      : "This month's payment"}
                </span>
              </td>
              <td className="px-1 py-2 whitespace-nowrap">
                {formatShortDate(row.dueDate)}
              </td>
              <td className="px-1 py-2 text-right tabular-nums">
                {formatMoney(row.amountUsdCents)}
              </td>
              <td className="px-1 py-2 text-right tabular-nums">
                {formatMoney(row.paidUsdCents)}
              </td>
              <td className="px-1 py-2 text-right font-semibold tabular-nums">
                {formatMoney(row.leftUsdCents)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td className="px-1 py-2" colSpan={2}>
              Total
            </td>
            <td className="px-1 py-2 text-right tabular-nums">
              {formatMoney(data.cardPayments.amountUsdCents)}
            </td>
            <td className="px-1 py-2 text-right tabular-nums">
              {formatMoney(data.cardPayments.paidUsdCents)}
            </td>
            <td className="px-1 py-2 text-right tabular-nums">
              {formatMoney(data.cardPayments.leftUsdCents)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function PreviewGroup({
  label,
  cents,
  lines,
}: {
  label: string;
  cents: number;
  lines: Array<{ name: string; amountUsdCents: number; paidEarly?: boolean }>;
}) {
  return (
    <div className="space-y-0.5">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-sm text-muted-foreground">
          <span className="mr-1.5 inline-block w-3">−</span>
          {label}
        </dt>
        <dd className="text-lg font-semibold tabular-nums">
          {formatMoney(cents)}
        </dd>
      </div>
      {lines.length > 0 ? (
        <ul className="space-y-0.5 pl-[1.125rem] text-xs text-muted-foreground">
          {lines.map((line, idx) => (
            <li
              key={`${line.name}-${idx}`}
              className="flex items-baseline justify-between gap-3"
            >
              <span className="truncate">{line.name}</span>
              <span className="shrink-0 tabular-nums">
                {line.paidEarly
                  ? "paid early"
                  : formatMoney(line.amountUsdCents)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function ClearCardsBox({ data, today, details }: ClearCardsBoxProps) {
  const [showDetails, setShowDetails] = useState(false);
  const [pending, startTransition] = useTransition();
  const { math, nextMonthPreview: next } = data;

  const short = math.resultUsdCents < 0;
  const nextShort = next.resultUsdCents < 0;
  const nextName = monthName(data.nextMonth);
  const addDefaultDate =
    today.slice(0, 7) === data.month ? today : `${data.month}-01`;

  function run(action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error ?? "Something went wrong");
        return;
      }
      toast.success(done);
    });
  }

  return (
    <Card>
      <CardHeader className="gap-1">
        <CardDescription className="text-xs font-medium tracking-wide uppercase">
          {formatMonthLabel(data.month)}
        </CardDescription>
        <CardTitle className="text-xl">Clear the cards</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <section aria-label="Card payments this month" className="space-y-2">
          <h3 className="text-sm font-medium">Card payments this month</h3>
          <CardPaymentsTable data={data} />
        </section>

        <section
          aria-label="The money math"
          className="space-y-3 border-t pt-4"
        >
          <dl className="space-y-1.5">
            <MathLine sign="" label="Cash now" cents={math.cashUsdCents} />
            <MathLine
              sign="−"
              label="Card payments left"
              cents={math.cardPaymentsLeftUsdCents}
            />
            <MathLine
              sign="−"
              label="Bills still due this month"
              cents={math.billsStillDueUsdCents}
            />
            <MathLine
              sign="−"
              label="Living money left this month"
              cents={math.livingMoneyLeftUsdCents}
            />
            <MathLine
              sign="+"
              label="Income still expected"
              cents={math.incomeStillExpectedUsdCents}
            />
          </dl>
          <p
            className={cn(
              "border-t pt-3 text-2xl leading-tight font-semibold tabular-nums",
              short ? RED : GREEN,
            )}
          >
            {short
              ? `You need to earn ${formatMoney(-math.resultUsdCents)} more this month`
              : `You'll have ${formatMoney(math.resultUsdCents)} left`}
          </p>
        </section>

        <section
          aria-label="Expected income"
          className="space-y-2 border-t pt-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Expected paychecks</h3>
            <ExpectedIncomeSheet defaultDate={addDefaultDate} />
          </div>
          {data.expectedIncome.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              None added. Add a paycheck to count it in the math.
            </p>
          ) : (
            <ul className="space-y-2">
              {data.expectedIncome.map((item) => (
                <li
                  key={item.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2",
                    item.received && "bg-muted/50 text-muted-foreground",
                  )}
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <span className="tabular-nums">
                        {formatMoney(item.amountUsdCents)}
                      </span>
                      {item.received ? (
                        <Badge variant="secondary">Received</Badge>
                      ) : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatShortDate(item.date)}
                      {item.date.slice(0, 7) !== data.month
                        ? ` · ${nextName}`
                        : ""}
                      {item.note ? ` · ${item.note}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={item.received ? "outline" : "default"}
                      className="h-11"
                      disabled={pending}
                      onClick={() =>
                        run(
                          () =>
                            setFinExpectedIncomeReceived({
                              id: item.id,
                              received: !item.received,
                            }),
                          item.received ? "Back to expected" : "Marked received",
                        )
                      }
                    >
                      {item.received ? "Undo" : "Mark received"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-11"
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => deleteFinExpectedIncome({ id: item.id }),
                          "Paycheck deleted",
                        )
                      }
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Mark a paycheck received once the real income is logged so it isn&apos;t
            counted twice.
          </p>
        </section>

        <section
          aria-label={`${nextName} preview`}
          className="space-y-3 border-t pt-4"
        >
          <h3 className="text-sm font-medium">{nextName} preview</h3>
          <dl className="space-y-2">
            <MathLine
              sign=""
              label={`Start (${monthName(data.month)} result)`}
              cents={next.startUsdCents}
            />
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-sm text-muted-foreground">
                <span className="mr-1.5 inline-block w-3">+</span>
                Expected income
              </dt>
              <dd className="text-lg font-semibold tabular-nums">
                {formatMoney(next.expectedIncomeUsdCents)}
              </dd>
            </div>
            <PreviewGroup
              label="Rent and bills"
              cents={next.billsUsdCents}
              lines={next.bills}
            />
            <PreviewGroup
              label="Card installments"
              cents={next.installmentsUsdCents}
              lines={next.installments}
            />
            <PreviewGroup
              label="Loan payments"
              cents={next.loansUsdCents}
              lines={next.loans}
            />
            <PreviewGroup
              label="Budgets"
              cents={next.budgetsUsdCents}
              lines={[]}
            />
          </dl>
          <p
            className={cn(
              "border-t pt-3 text-2xl leading-tight font-semibold tabular-nums",
              nextShort ? RED : GREEN,
            )}
          >
            {nextShort
              ? `Short in ${nextName}: ${formatMoney(-next.resultUsdCents)}`
              : `Cash left for ${nextName}: ${formatMoney(next.resultUsdCents)}`}
          </p>
        </section>

        <div className="border-t pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-11"
            aria-expanded={showDetails}
            onClick={() => setShowDetails((open) => !open)}
          >
            Details {showDetails ? "▴" : "▾"}
          </Button>
          {showDetails ? <div className="mt-2">{details}</div> : null}
        </div>
      </CardContent>
    </Card>
  );
}
