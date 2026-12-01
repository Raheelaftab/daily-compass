import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LoanDetailView } from "@/components/money/loan-detail-view";
import { getFinLoanDetail } from "@/lib/money/loan-queries";
import { listFinAccounts } from "@/lib/money/transaction-queries";

type PageProps = {
  params: Promise<{ id: string }>;
};

async function LoanDetailContent({ params }: PageProps) {
  await connection();
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) notFound();

  const [detail, accounts] = await Promise.all([
    getFinLoanDetail(id),
    listFinAccounts(),
  ]);
  if (!detail) notFound();

  return (
    <LoanDetailView
      loan={detail.loan}
      payments={detail.payments}
      accounts={accounts}
    />
  );
}

export default function MoneyLoanDetailPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
        </div>
      }
    >
      <LoanDetailContent {...props} />
    </Suspense>
  );
}
