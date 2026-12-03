import { connection } from "next/server";
import { Suspense } from "react";

import { CardsView } from "@/components/money/cards-view";
import { listCreditCards } from "@/lib/money/card-queries";
import { listFinAccounts } from "@/lib/money/transaction-queries";

async function CardsPageContent() {
  await connection();
  const [data, accounts] = await Promise.all([
    listCreditCards(),
    listFinAccounts(),
  ]);
  return <CardsView data={data} accounts={accounts} />;
}

export default function MoneyCardsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
        </div>
      }
    >
      <CardsPageContent />
    </Suspense>
  );
}
