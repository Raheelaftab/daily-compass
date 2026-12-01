import { connection } from "next/server";
import { Suspense } from "react";

import { MoneyDashboardView } from "@/components/money/money-dashboard-view";
import { isMonthKey } from "@/lib/dates";
import { getMoneyDashboard } from "@/lib/money/dashboard-queries";

type PageProps = {
  searchParams: Promise<{ month?: string }>;
};

async function MoneyDashboardContent({ searchParams }: PageProps) {
  await connection();
  const params = await searchParams;
  const month =
    params.month && isMonthKey(params.month) ? params.month : undefined;
  const data = await getMoneyDashboard(month);
  return <MoneyDashboardView data={data} />;
}

export default function MoneyIndexPage(props: PageProps) {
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
      <MoneyDashboardContent {...props} />
    </Suspense>
  );
}
