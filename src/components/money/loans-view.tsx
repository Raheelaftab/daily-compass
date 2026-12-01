"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";

import { LoanFormSheet } from "@/components/money/loan-form-sheet";
import { MoneySubnav } from "@/components/money/money-subnav";
import { ProgressBar } from "@/components/money/progress-bar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatMoney } from "@/lib/money/format";
import {
  formatPayoffMonth,
  type FinLoanRow,
} from "@/lib/money/loan-queries";

type LoansViewProps = {
  loans: FinLoanRow[];
};

export function LoansView({ loans }: LoansViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FinLoanRow | null>(null);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <MoneySubnav />
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Loans</h1>
          <p className="text-sm text-muted-foreground">
            Balances, payments, and payoff projections
          </p>
        </div>
        <Button
          type="button"
          className="h-11"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <Plus className="size-4" />
          Add
        </Button>
      </div>

      {loans.length === 0 ? (
        <EmptyState>No loans yet. Add one to track repayments.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {loans.map((loan) => (
            <li key={loan.id}>
              <Link
                href={`/money/loans/${loan.id}`}
                className="block rounded-xl border bg-card p-4 ring-1 ring-foreground/5 transition-colors hover:bg-muted/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{loan.name}</p>
                      {!loan.active ? (
                        <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          Inactive
                        </span>
                      ) : null}
                      <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {loan.direction === "i_owe" ? "I owe" : "Owed to me"}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Remaining{" "}
                      {formatMoney(loan.derived.remainingCents, loan.currency)}{" "}
                      · {loan.derived.paidPercent}% paid
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Payoff {formatPayoffMonth(loan.derived.projectedPayoffMonth)}
                    </p>
                  </div>
                </div>
                <ProgressBar
                  className="mt-3"
                  percent={loan.derived.paidPercent}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <LoanFormSheet
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
      />
    </div>
  );
}
