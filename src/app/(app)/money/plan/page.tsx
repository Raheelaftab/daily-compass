import { connection } from "next/server";
import { Suspense } from "react";

import { MonthPlanView } from "@/components/money/month-plan-view";
import { isMonthKey } from "@/lib/dates";
import { getClearCards } from "@/lib/money/clear-cards-queries";
import { getMonthPlan } from "@/lib/money/plan-queries";
import { getSavedMonthPlan } from "@/lib/money/saved-plan-queries";

type PageProps = {
  searchParams: Promise<{ month?: string }>;
};

async function MonthPlanContent({ searchParams }: PageProps) {
  await connection();
  const params = await searchParams;
  const month =
    params.month && isMonthKey(params.month) ? params.month : undefined;
  const data = await getMonthPlan(month);
  // Written plan is optional; never let it break the plan page (e.g. before
  // the fin_month_plans migration has been applied).
  const savedPlan = await getSavedMonthPlan(data.month).catch(() => null);
  const clearCards = await getClearCards(data);
  return (
    <MonthPlanView
      data={data}
      savedPlan={savedPlan}
      clearCards={clearCards}
    />
  );
}

export default function MoneyPlanPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-8 w-40 animate-pulse rounded-md bg-muted" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="h-20 animate-pulse rounded-lg bg-muted" />
            <div className="h-20 animate-pulse rounded-lg bg-muted" />
            <div className="h-20 animate-pulse rounded-lg bg-muted" />
            <div className="h-20 animate-pulse rounded-lg bg-muted" />
          </div>
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
        </div>
      }
    >
      <MonthPlanContent {...props} />
    </Suspense>
  );
}
