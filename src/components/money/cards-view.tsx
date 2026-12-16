"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";

import { CardFormSheet } from "@/components/money/card-form-sheet";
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
  CreditCardRow,
  CreditCardsDashboard,
} from "@/lib/money/card-queries";
import { formatMoney } from "@/lib/money/format";
import type { FinAccountOption } from "@/lib/money/transaction-queries";
import { cn } from "@/lib/utils";

type CardsViewProps = {
  data: CreditCardsDashboard;
  accounts: FinAccountOption[];
};

export function CardsView({ data, accounts }: CardsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CreditCardRow | null>(null);
  const [payCard, setPayCard] = useState<CreditCardRow | null>(null);

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-8">
      <MoneySubnav />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cards</h1>
          <p className="text-sm text-muted-foreground">
            {data.totalUtilizationPercent != null
              ? `${data.totalUtilizationPercent}% utilized · ${formatMoney(data.totalBalanceOwedCents)} balance`
              : "Credit cards"}
          </p>
        </div>
        <Button
          type="button"
          className="h-11 gap-1.5"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <Plus className="size-4" />
          Add card
        </Button>
      </div>

      {data.cards.length === 0 ? (
        <EmptyState>No credit cards yet</EmptyState>
      ) : (
        <ul className="space-y-3">
          {data.cards.map((card) => (
            <li key={card.id}>
              <Card>
                <CardHeader className="gap-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle>
                        <Link
                          href={`/money/cards/${card.id}`}
                          className="hover:underline"
                        >
                          {card.name}
                          {card.last4 ? (
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              ····{card.last4}
                            </span>
                          ) : null}
                        </Link>
                      </CardTitle>
                      <CardDescription>
                        Balance{" "}
                        {formatMoney(card.balanceOwedCents, card.currency)}
                        {card.creditLimitCents != null
                          ? ` · limit ${formatMoney(card.creditLimitCents, card.currency)}`
                          : ""}
                        {card.availableCents != null
                          ? ` · available ${formatMoney(card.availableCents, card.currency)}`
                          : ""}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-11"
                        onClick={() => {
                          setEditing(card);
                          setFormOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-11"
                        onClick={() => setPayCard(card)}
                      >
                        Pay card
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {card.utilizationPercent != null ? (
                    <div className="space-y-1">
                      <p
                        className={cn(
                          "text-xs tabular-nums",
                          card.utilizationPercent > 50
                            ? "text-red-600 dark:text-red-400"
                            : card.utilizationPercent >= 30
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-muted-foreground",
                        )}
                      >
                        {card.utilizationPercent}% utilized
                      </p>
                      <ProgressBar
                        percent={card.utilizationPercent}
                        tone="utilization"
                      />
                    </div>
                  ) : null}
                  <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-xs text-muted-foreground">APR</dt>
                      <dd className="tabular-nums">
                        {card.aprPct != null ? `${card.aprPct}%` : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Statement day
                      </dt>
                      <dd className="tabular-nums">
                        {card.statementDay ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Due day</dt>
                      <dd className="tabular-nums">
                        {card.dueDay ?? "—"}
                        {card.nextDueDate
                          ? ` · ${formatShortDate(card.nextDueDate)}`
                          : ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Next payment due
                      </dt>
                      <dd className="tabular-nums">
                        {card.nextPaymentDueDate
                          ? formatShortDate(card.nextPaymentDueDate)
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Minimum</dt>
                      <dd className="tabular-nums">
                        {card.minPaymentCents != null
                          ? formatMoney(card.minPaymentCents, card.currency)
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Planned</dt>
                      <dd className="tabular-nums">
                        {formatMoney(
                          card.effectivePlannedPaymentCents,
                          card.currency,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Due this month
                      </dt>
                      <dd className="tabular-nums">
                        {card.noPaymentDueThisMonth
                          ? "No payment due"
                          : formatMoney(card.paymentDueCents, card.currency)}
                      </dd>
                    </div>
                  </dl>
                  {card.installments.length > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {card.installments.length} installment
                      {card.installments.length === 1 ? "" : "s"} ·{" "}
                      {formatMoney(
                        card.installmentsMonthlyCents,
                        card.currency,
                      )}
                      /mo
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <CardFormSheet
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
      />
      <PayCardSheet
        open={payCard != null}
        onOpenChange={(open) => {
          if (!open) setPayCard(null);
        }}
        card={payCard}
        accounts={accounts}
      />
    </div>
  );
}
