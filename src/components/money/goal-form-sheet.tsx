"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createFinGoal, updateFinGoal } from "@/actions/finance";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  selectItems,
} from "@/components/ui/select";
import { centsToDollarInput } from "@/lib/money/amount";
import type { FinGoalRow } from "@/lib/money/goal-queries";
import { MONEY_CURRENCIES, type MoneyCurrency } from "@/lib/money/types";

type GoalFormSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: FinGoalRow | null;
};

export function GoalFormSheet(props: GoalFormSheetProps) {
  const formKey = props.editing ? `edit-${props.editing.id}` : "create";
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{props.editing ? "Edit goal" : "Add goal"}</DrawerTitle>
        </DrawerHeader>
        {props.open ? <GoalForm key={formKey} {...props} /> : null}
      </DrawerContent>
    </Drawer>
  );
}

function GoalForm({ onOpenChange, editing }: GoalFormSheetProps) {
  const [name, setName] = useState(editing?.name ?? "");
  const [target, setTarget] = useState(
    editing ? centsToDollarInput(editing.targetCents) : "",
  );
  const [currency, setCurrency] = useState<MoneyCurrency>(
    (editing?.currency as MoneyCurrency) ?? "USD",
  );
  const [targetDate, setTargetDate] = useState(editing?.targetDate ?? "");
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const payload = {
        ...(editing ? { id: editing.id, active: editing.active } : {}),
        name,
        target,
        currency,
        targetDate: targetDate || null,
      };
      const result = editing
        ? await updateFinGoal(payload)
        : await createFinGoal(payload);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(editing ? "Goal updated" : "Goal added");
      onOpenChange(false);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 px-4 pb-2">
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Name (e.g. Emergency fund)"
        className="h-11"
        required
      />
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Input
          inputMode="decimal"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder="Target amount"
          className="h-11"
          required
        />
        <Select
          items={selectItems(
            MONEY_CURRENCIES.map((c) => ({ value: c, label: c })),
          )}
          value={currency}
          onValueChange={(v) => setCurrency(v as MoneyCurrency)}
        >
          <SelectTrigger className="h-11 w-24">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MONEY_CURRENCIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Input
        type="date"
        value={targetDate}
        onChange={(e) => setTargetDate(e.target.value)}
        className="h-11"
      />
      <DrawerFooter className="px-0">
        <Button type="submit" className="h-11" disabled={pending}>
          {pending ? "Saving…" : editing ? "Save" : "Add"}
        </Button>
      </DrawerFooter>
    </form>
  );
}
