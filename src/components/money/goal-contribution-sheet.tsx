"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createFinGoalContribution } from "@/actions/finance";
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
  selectIdItems,
  selectItems,
} from "@/components/ui/select";
import { todayStr } from "@/lib/dates";
import type { FinAccountOption } from "@/lib/money/transaction-queries";
import { MONEY_CURRENCIES, type MoneyCurrency } from "@/lib/money/types";

type GoalContributionSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goalId: number;
  defaultCurrency: string;
  accounts: FinAccountOption[];
};

export function GoalContributionSheet(props: GoalContributionSheetProps) {
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Add contribution</DrawerTitle>
        </DrawerHeader>
        {props.open ? (
          <GoalContributionForm key={`contrib-${props.goalId}`} {...props} />
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

function GoalContributionForm({
  onOpenChange,
  goalId,
  defaultCurrency,
  accounts,
}: GoalContributionSheetProps) {
  const checking =
    accounts.find((a) => a.type === "checking") ?? accounts[0] ?? null;
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<MoneyCurrency>(
    (defaultCurrency as MoneyCurrency) || "USD",
  );
  const [accountId, setAccountId] = useState(
    checking ? String(checking.id) : "",
  );
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await createFinGoalContribution({
        goalId,
        amount,
        currency,
        accountId: Number(accountId),
        date,
        note: note || null,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Contribution recorded");
      onOpenChange(false);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 px-4 pb-2">
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount"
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
      <Select
        items={selectIdItems(accounts)}
        value={accountId}
        onValueChange={(v) => {
          if (v != null) setAccountId(v);
        }}
      >
        <SelectTrigger className="h-11 w-full">
          <SelectValue placeholder="Account" />
        </SelectTrigger>
        <SelectContent>
          {accounts.map((a) => (
            <SelectItem key={a.id} value={String(a.id)}>
              {a.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className="h-11"
        required
      />
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)"
        className="h-11"
      />
      <DrawerFooter className="px-0">
        <Button type="submit" className="h-11" disabled={pending}>
          {pending ? "Saving…" : "Add contribution"}
        </Button>
      </DrawerFooter>
    </form>
  );
}
