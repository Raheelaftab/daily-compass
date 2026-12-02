"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  createFinRecurring,
  updateFinRecurring,
} from "@/actions/finance";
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
import { centsToDollarInput } from "@/lib/money/amount";
import type { FinRecurringRow } from "@/lib/money/recurring-queries";
import type {
  FinAccountOption,
  FinCategoryOption,
} from "@/lib/money/transaction-queries";
import { MONEY_CURRENCIES, type MoneyCurrency } from "@/lib/money/types";

type RecurringFormSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: FinAccountOption[];
  expenseCategories: FinCategoryOption[];
  incomeCategories: FinCategoryOption[];
  editing: FinRecurringRow | null;
};

export function RecurringFormSheet(props: RecurringFormSheetProps) {
  const formKey = props.editing ? `edit-${props.editing.id}` : "create";
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>
            {props.editing ? "Edit recurring" : "Add recurring"}
          </DrawerTitle>
        </DrawerHeader>
        {props.open ? (
          <RecurringForm key={formKey} {...props} />
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

function RecurringForm({
  onOpenChange,
  accounts,
  expenseCategories,
  incomeCategories,
  editing,
}: RecurringFormSheetProps) {
  const [name, setName] = useState(editing?.name ?? "");
  const [type, setType] = useState<"subscription" | "bill" | "income">(
    editing?.type ?? "subscription",
  );
  const [amount, setAmount] = useState(
    editing ? centsToDollarInput(editing.amountCents) : "",
  );
  const [currency, setCurrency] = useState<MoneyCurrency>(
    (editing?.currency as MoneyCurrency) ?? "USD",
  );
  const [cycle, setCycle] = useState(editing?.cycle ?? "monthly");
  const [nextDate, setNextDate] = useState(editing?.nextDate ?? todayStr());
  const [accountId, setAccountId] = useState(
    editing?.accountId != null
      ? String(editing.accountId)
      : accounts.find((a) => a.type === "checking")
        ? String(accounts.find((a) => a.type === "checking")!.id)
        : accounts[0]
          ? String(accounts[0].id)
          : "",
  );
  const categories = useMemo(
    () => (type === "income" ? incomeCategories : expenseCategories),
    [type, incomeCategories, expenseCategories],
  );
  const [categoryId, setCategoryId] = useState(
    editing?.categoryId != null
      ? String(editing.categoryId)
      : categories[0]
        ? String(categories[0].id)
        : "",
  );
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [pending, startTransition] = useTransition();

  function onTypeChange(next: "subscription" | "bill" | "income") {
    setType(next);
    const list = next === "income" ? incomeCategories : expenseCategories;
    setCategoryId(list[0] ? String(list[0].id) : "");
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const payload = {
        ...(editing ? { id: editing.id, active: editing.active } : {}),
        name,
        type,
        amount,
        currency,
        cycle,
        nextDate,
        accountId: accountId ? Number(accountId) : null,
        categoryId: categoryId ? Number(categoryId) : null,
        remindDaysBefore: editing?.remindDaysBefore ?? 3,
        autoLog: editing?.autoLog ?? false,
        notes: notes || null,
      };
      const result = editing
        ? await updateFinRecurring(payload)
        : await createFinRecurring(payload);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(editing ? "Recurring updated" : "Recurring added");
      onOpenChange(false);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 px-4 pb-2">
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Name (e.g. Netflix)"
        className="h-11"
        required
      />
      <div className="grid grid-cols-2 gap-2">
        <Select
          items={selectItems([
            { value: "subscription", label: "Subscription" },
            { value: "bill", label: "Bill" },
            { value: "income", label: "Income" },
          ])}
          value={type}
          onValueChange={(v) =>
            onTypeChange(v as "subscription" | "bill" | "income")
          }
        >
          <SelectTrigger className="h-11 w-full">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="subscription">Subscription</SelectItem>
            <SelectItem value="bill">Bill</SelectItem>
            <SelectItem value="income">Income</SelectItem>
          </SelectContent>
        </Select>
        <Select
          items={selectItems([
            { value: "weekly", label: "Weekly" },
            { value: "monthly", label: "Monthly" },
            { value: "quarterly", label: "Quarterly" },
            { value: "yearly", label: "Yearly" },
          ])}
          value={cycle}
          onValueChange={(v) =>
            setCycle(v as "weekly" | "monthly" | "quarterly" | "yearly")
          }
        >
          <SelectTrigger className="h-11 w-full">
            <SelectValue placeholder="Cycle" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="weekly">Weekly</SelectItem>
            <SelectItem value="monthly">Monthly</SelectItem>
            <SelectItem value="quarterly">Quarterly</SelectItem>
            <SelectItem value="yearly">Yearly</SelectItem>
          </SelectContent>
        </Select>
      </div>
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
      <Input
        type="date"
        value={nextDate}
        onChange={(e) => setNextDate(e.target.value)}
        className="h-11"
        required
      />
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
      <Select
        items={selectIdItems(categories)}
        value={categoryId}
        onValueChange={(v) => {
          if (v != null) setCategoryId(v);
        }}
      >
        <SelectTrigger className="h-11 w-full">
          <SelectValue placeholder="Category" />
        </SelectTrigger>
        <SelectContent>
          {categories.map((c) => (
            <SelectItem key={c.id} value={String(c.id)}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes (optional)"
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
