import { connection } from "next/server";
import { Suspense } from "react";

import { LoansView } from "@/components/money/loans-view";
import { listFinLoans } from "@/lib/money/loan-queries";

async function LoansPageContent() {
  await connection();
  const loans = await listFinLoans();
  return <LoansView loans={loans} />;
}

export default function MoneyLoansPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
        </div>
      }
    >
      <LoansPageContent />
    </Suspense>
  );
}
