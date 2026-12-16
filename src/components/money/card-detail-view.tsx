"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { toast } from "sonner";

import { archiveFinCardInstallment } from "@/actions/finance";
import { CardFormSheet } from "@/components/money/card-form-sheet";
import { CardInstallmentSheet } from "@/components/money/card-installment-sheet";
import { MoneySubnav } from "@/components/money/money-subnav";
import { PayCardSheet } from "@/components/money/pay-card-sheet";
import { ProgressBar } from "@/components/money/progress-bar";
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
import type {
  CardChargeRow,
  CardInstallmentRow,
  CardPaymentRow,
  CreditCardRow,
} from "@/lib/money/card-queries";
import { formatMoney } from "@/lib/money/format";
import type { FinAccountOption } from "@/lib/money/transaction-queries";
import { cn } from "@/lib/utils";

type CardDetailViewProps = {
  card: CreditCardRow;
  charges: CardChargeRow[];
  payments: CardPaymentRow[];
  accounts: FinAccountOption[];
};

export function CardDetailView({
  card,
  charges,
  payments,
  accounts,
}: CardDetailViewProps) {
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [installmentOpen, setInstallmentOpen] = useState(false);
  const [editingInstallment, setEditingInstallment] =
    useState<CardInstallmentRow | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-8">
      <MoneySubnav />
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/money/cards"
          className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted"
          aria-label="Back to cards"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {card.name}
            {card.last4 ? (
              <span className="font-normal text-muted-foreground">
                {" "}
                ····{card.last4}
              </span>
            ) : null}
          </h1>
          <p className="text-sm text-muted-foreground">
            Balance {formatMoney(card.balanceOwedCents, card.currency)}
            {card.creditLimitCents != null
              ? ` · limit ${formatMoney(card.creditLimitCents, card.currency)}`
              : ""}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => setEditOpen(true)}
        >
          Edit
        </Button>
        <Button type="button" className="h-11" onClick={() => setPayOpen(true)}>
          Pay card
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="gap-1 py-4">
          <CardHeader className="gap-1 px-4">
            <CardDescription className="text-xs uppercase">
              Available
            </CardDescription>
            <CardTitle className="text-xl tabular-nums">
              {card.availableCents != null
                ? formatMoney(card.availableCents, card.currency)
                : "—"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="gap-1 py-4">
          <CardHeader className="gap-1 px-4">
            <CardDescription className="text-xs uppercase">
              Utilization
            </CardDescription>
            <CardTitle
              className={cn(
                "text-xl tabular-nums",
                card.utilizationPercent != null &&
                  card.utilizationPercent > 50
                  ? "text-red-600 dark:text-red-400"
                  : card.utilizationPercent != null &&
                      card.utilizationPercent >= 30
                    ? "text-amber-600 dark:text-amber-400"
                    : undefined,
              )}
            >
              {card.utilizationPercent != null
                ? `${card.utilizationPercent}%`
                : "—"}
            </CardTitle>
          </CardHeader>
          {card.utilizationPercent != null ? (
            <CardContent className="px-4">
              <ProgressBar
                percent={card.utilizationPercent}
                tone="utilization"
              />
            </CardContent>
          ) : null}
        </Card>
        <Card className="gap-1 py-4">
          <CardHeader className="gap-1 px-4">
            <CardDescription className="text-xs uppercase">
              Due this month
            </CardDescription>
            <CardTitle className="text-xl tabular-nums">
              {card.noPaymentDueThisMonth
                ? "No payment due"
                : formatMoney(card.paymentDueCents, card.currency)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <p className="text-xs text-muted-foreground">
              Planned {formatMoney(card.effectivePlannedPaymentCents, card.currency)}
              {card.installmentsMonthlyCents > 0
                ? ` + installments ${formatMoney(card.installmentsMonthlyCents, card.currency)}`
                : ""}
              {card.nextDueDate
                ? ` · due ${formatShortDate(card.nextDueDate)}`
                : ""}
            </p>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
            Installment plans
          </h2>
          <Button
            type="button"
            size="sm"
            className="h-11 gap-1.5"
            onClick={() => {
              setEditingInstallment(null);
              setInstallmentOpen(true);
            }}
          >
            <Plus className="size-4" />
            Add
          </Button>
        </div>
        {card.installments.length === 0 ? (
          <EmptyState>No installment plans</EmptyState>
        ) : (
          <ul className="divide-y rounded-xl border">
            {card.installments.map((inst) => (
              <li
                key={inst.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {inst.name},{" "}
                    {formatMoney(inst.monthlyCents, card.currency)}/month,{" "}
                    {inst.monthsLeft} month{inst.monthsLeft === 1 ? "" : "s"}{" "}
                    left
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Started {formatShortDate(inst.startDate)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-11"
                    onClick={() => {
                      setEditingInstallment(inst);
                      setInstallmentOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-11"
                    disabled={pending}
                    onClick={() => {
                      startTransition(async () => {
                        const result = await archiveFinCardInstallment({
                          id: inst.id,
                        });
                        if (!result.ok) {
                          toast.error(result.error);
                          return;
                        }
                        toast.success("Installment archived");
                      });
                    }}
                  >
                    Archive
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
          Recent charges
        </h2>
        {charges.length === 0 ? (
          <EmptyState>No recent charges</EmptyState>
        ) : (
          <ul className="divide-y rounded-xl border">
            {charges.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    {formatShortDate(c.date)}
                    {c.categoryName ? ` · ${c.categoryName}` : ""}
                  </p>
                  {c.note ? (
                    <p className="text-xs text-muted-foreground">{c.note}</p>
                  ) : null}
                </div>
                <p className="tabular-nums font-medium">
                  {formatMoney(c.amountCents, c.currency)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
          Payment history
        </h2>
        {payments.length === 0 ? (
          <EmptyState>No payments yet</EmptyState>
        ) : (
          <ul className="divide-y rounded-xl border">
            {payments.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    {formatShortDate(p.date)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {p.fromAccountName ?? "Account"}
                    {p.note ? ` · ${p.note}` : ""}
                  </p>
                </div>
                <p className="tabular-nums font-medium">
                  {formatMoney(p.amountCents, p.currency)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CardFormSheet
        open={editOpen}
        onOpenChange={setEditOpen}
        editing={card}
      />
      <PayCardSheet
        open={payOpen}
        onOpenChange={setPayOpen}
        card={card}
        accounts={accounts}
      />
      <CardInstallmentSheet
        open={installmentOpen}
        onOpenChange={setInstallmentOpen}
        cardId={card.id}
        editing={editingInstallment}
      />
    </div>
  );
}
