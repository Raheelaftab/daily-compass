"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import { toggleFinGoalActive } from "@/actions/finance";
import { GoalContributionSheet } from "@/components/money/goal-contribution-sheet";
import { GoalFormSheet } from "@/components/money/goal-form-sheet";
import { MoneySubnav } from "@/components/money/money-subnav";
import { ProgressBar } from "@/components/money/progress-bar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatShortDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money/format";
import type { FinGoalRow } from "@/lib/money/goal-queries";
import type { FinAccountOption } from "@/lib/money/transaction-queries";

type GoalsViewProps = {
  goals: FinGoalRow[];
  accounts: FinAccountOption[];
};

export function GoalsView({ goals, accounts }: GoalsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FinGoalRow | null>(null);
  const [contribGoal, setContribGoal] = useState<FinGoalRow | null>(null);
  const [, startTransition] = useTransition();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <MoneySubnav />
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Goals</h1>
          <p className="text-sm text-muted-foreground">
            Savings targets and contributions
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

      {goals.length === 0 ? (
        <EmptyState>No goals yet. Add a savings target to track.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {goals.map((goal) => (
            <li
              key={goal.id}
              className="rounded-xl border bg-card p-4 ring-1 ring-foreground/5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{goal.name}</p>
                    {!goal.active ? (
                      <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        Inactive
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {formatMoney(goal.derived.contributedCents, goal.currency)}{" "}
                    of {formatMoney(goal.targetCents, goal.currency)} ·{" "}
                    {goal.derived.progressPercent}%
                  </p>
                  {goal.targetDate ? (
                    <p className="text-xs text-muted-foreground">
                      Target {formatShortDate(goal.targetDate)}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {goal.active ? (
                    <Button
                      type="button"
                      className="h-11"
                      onClick={() => setContribGoal(goal)}
                    >
                      Contribute
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="size-11"
                    aria-label="Edit"
                    onClick={() => {
                      setEditing(goal);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await toggleFinGoalActive({
                          id: goal.id,
                        });
                        if (!result.ok) {
                          toast.error(result.error);
                          return;
                        }
                        toast.success(
                          goal.active ? "Marked inactive" : "Marked active",
                        );
                      });
                    }}
                  >
                    {goal.active ? "Pause" : "Resume"}
                  </Button>
                </div>
              </div>
              <ProgressBar
                className="mt-3"
                percent={goal.derived.progressPercent}
              />
            </li>
          ))}
        </ul>
      )}

      <GoalFormSheet
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
      />
      {contribGoal ? (
        <GoalContributionSheet
          open={!!contribGoal}
          onOpenChange={(open) => {
            if (!open) setContribGoal(null);
          }}
          goalId={contribGoal.id}
          defaultCurrency={contribGoal.currency}
          accounts={accounts}
        />
      ) : null}
    </div>
  );
}
