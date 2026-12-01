import { connection } from "next/server";
import { Suspense } from "react";

import { GoalsView } from "@/components/money/goals-view";
import { listFinGoals } from "@/lib/money/goal-queries";
import { listFinAccounts } from "@/lib/money/transaction-queries";

async function GoalsPageContent() {
  await connection();
  const [goals, accounts] = await Promise.all([
    listFinGoals(),
    listFinAccounts(),
  ]);
  return <GoalsView goals={goals} accounts={accounts} />;
}

export default function MoneyGoalsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
        </div>
      }
    >
      <GoalsPageContent />
    </Suspense>
  );
}
