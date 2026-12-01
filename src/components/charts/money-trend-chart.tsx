"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { EmptyState } from "@/components/ui/empty-state";
import type { TrendPoint } from "@/lib/money/dashboard";
import { formatMoney } from "@/lib/money/format";

type MoneyTrendChartProps = {
  data: TrendPoint[];
};

export function MoneyTrendChart({ data }: MoneyTrendChartProps) {
  const hasData = data.some(
    (p) => p.incomeUsdCents > 0 || p.spentUsdCents > 0,
  );
  if (!hasData) {
    return (
      <EmptyState className="border-0 py-8">No trend data yet</EmptyState>
    );
  }

  const chartData = data.map((p) => ({
    label: p.label,
    income: p.incomeUsdCents / 100,
    spent: p.spentUsdCents / 100,
  }));

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <LineChart
          data={chartData}
          margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
        >
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="label" tick={{ fontSize: 12 }} />
          <YAxis
            tick={{ fontSize: 12 }}
            width={44}
            tickFormatter={(v) => `$${v}`}
          />
          <Tooltip
            formatter={(value) =>
              typeof value === "number"
                ? formatMoney(Math.round(value * 100))
                : String(value ?? "")
            }
          />
          <Legend />
          <Line
            type="monotone"
            dataKey="income"
            name="Income"
            stroke="var(--chart-2, #16a34a)"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
          <Line
            type="monotone"
            dataKey="spent"
            name="Spent"
            stroke="var(--chart-1, #dc2626)"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
