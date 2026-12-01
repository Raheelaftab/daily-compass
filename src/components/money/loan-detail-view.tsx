"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { toast } from "sonner";

import { toggleFinLoanActive } from "@/actions/finance";
import { LoanFormSheet } from "@/components/money/loan-form-sheet";
import { LoanPaymentSheet } from "@/components/money/loan-payment-sheet";
import { MoneySubnav } from "@/components/money/money-subnav";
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
import { formatMoney } from "@/lib/money/format";
import {
  formatPayoffMonth,
  type FinLoanPaymentRow,
  type FinLoanRow,
} from "@/lib/money/loan-queries";
import type { FinAccountOption } from "@/lib/money/transaction-queries";

type LoanDetailViewProps = {
  loan: FinLoanRow;
  payments: FinLoanPaymentRow[];
  accounts: FinAccountOption[];
};

export function LoanDetailView({
  loan,
  payments,
  accounts,
}: LoanDetailViewProps) {
  const [payOpen, setPayOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [, startTransition] = useTransition();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <MoneySubnav />
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/money/loans"
          className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted"
          aria-label="Back to loans"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{loan.name}</h1>
          <p className="text-sm text-muted-foreground">
            {loan.lender ? `${loan.lender} · ` : ""}
            {loan.direction === "i_owe" ? "I owe" : "Owed to me"}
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
          <Plus className="size-4" />
          Payment
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="gap-1 py-4">
          <CardHeader className="gap-1 px-4">
            <CardDescription className="text-xs uppercase">
              Remaining
            </CardDescription>
            <CardTitle className="text-xl tabular-nums">
              {formatMoney(loan.derived.remainingCents, loan.currency)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="gap-1 py-4">
          <CardHeader className="gap-1 px-4">
            <CardDescription className="text-xs uppercase">Paid</CardDescription>
            <CardTitle className="text-xl tabular-nums">
              {loan.derived.paidPercent}%
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <ProgressBar percent={loan.derived.paidPercent} />
          </CardContent>
        </Card>
        <Card className="gap-1 py-4">
          <CardHeader className="gap-1 px-4">
            <CardDescription className="text-xs uppercase">
              Projected payoff
            </CardDescription>
            <CardTitle className="text-xl">
              {formatPayoffMonth(loan.derived.projectedPayoffMonth)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          onClick={() => {
            startTransition(async () => {
              const result = await toggleFinLoanActive({ id: loan.id });
              if (!result.ok) {
                toast.error(result.error);
                return;
              }
              toast.success(loan.active ? "Marked inactive" : "Marked active");
            });
          }}
        >
          {loan.active ? "Mark inactive" : "Mark active"}
        </Button>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
          Payment history
        </h2>
        {payments.length === 0 ? (
          <EmptyState>No payments yet.</EmptyState>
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
                    {p.accountName ?? "Account"}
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

      <LoanPaymentSheet
        open={payOpen}
        onOpenChange={setPayOpen}
        loanId={loan.id}
        defaultCurrency={loan.currency}
        accounts={accounts}
      />
      <LoanFormSheet
        open={editOpen}
        onOpenChange={setEditOpen}
        editing={loan}
      />
    </div>
  );
}
