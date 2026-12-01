"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { EmptyState } from "@/components/ui/empty-state";
import type { CategorySpendRow } from "@/lib/money/dashboard";
import { formatMoney } from "@/lib/money/format";

type MoneyCategoryChartProps = {
  data: CategorySpendRow[];
};

export function MoneyCategoryChart({ data }: MoneyCategoryChartProps) {
  const top = data.slice(0, 8);
  if (top.length === 0) {
    return (
      <EmptyState className="border-0 py-8">No spending this month</EmptyState>
    );
  }

  const chartData = top.map((row) => ({
    name: row.name.length > 12 ? `${row.name.slice(0, 11)}…` : row.name,
    fullName: row.name,
    spent: row.spentUsdCents / 100,
  }));

  const height = Math.max(200, chartData.length * 36);

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        <BarChart
          data={chartData}
          layout="vertical"
          margin={{ top: 4, right: 12, left: 4, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fontSize: 11 }}
            tickFormatter={(v) => `$${v}`}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={88}
            tick={{ fontSize: 11 }}
          />
          <Tooltip
            formatter={(value) =>
              typeof value === "number"
                ? formatMoney(Math.round(value * 100))
                : String(value ?? "")
            }
            labelFormatter={(_, payload) => {
              const item = payload?.[0]?.payload as
                | { fullName?: string }
                | undefined;
              return item?.fullName ?? "";
            }}
          />
          <Bar
            dataKey="spent"
            name="Spent"
            fill="var(--foreground)"
            radius={[0, 4, 4, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
