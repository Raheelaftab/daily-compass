"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { createFinTransaction } from "@/actions/finance";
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
import type {
  FinAccountOption,
  FinCategoryOption,
} from "@/lib/money/transaction-queries";
import { MONEY_CURRENCIES, type MoneyCurrency } from "@/lib/money/types";

type QuickAddSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: FinAccountOption[];
  expenseCategories: FinCategoryOption[];
  incomeCategories: FinCategoryOption[];
  defaultAccountId?: number | null;
};

export function QuickAddSheet(props: QuickAddSheetProps) {
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Quick add</DrawerTitle>
        </DrawerHeader>
        {props.open ? (
          <QuickAddForm
            key="quick-add-open"
            {...props}
          />
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

function QuickAddForm({
  onOpenChange,
  accounts,
  expenseCategories,
  incomeCategories,
  defaultAccountId,
}: QuickAddSheetProps) {
  const checking =
    accounts.find((a) => a.type === "checking") ?? accounts[0] ?? null;
  const initialAccount =
    defaultAccountId != null
      ? String(defaultAccountId)
      : checking
        ? String(checking.id)
        : "";

  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState(initialAccount);
  const [categoryId, setCategoryId] = useState(
    expenseCategories[0] ? String(expenseCategories[0].id) : "",
  );
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState("");
  const [currency, setCurrency] = useState<MoneyCurrency>("USD");
  const [showCurrency, setShowCurrency] = useState(false);
  const [pending, startTransition] = useTransition();

  const categories = useMemo(
    () => (kind === "expense" ? expenseCategories : incomeCategories),
    [kind, expenseCategories, incomeCategories],
  );

  const resolvedCategoryId = categories.some((c) => String(c.id) === categoryId)
    ? categoryId
    : categories[0]
      ? String(categories[0].id)
      : "";

  function selectKind(next: "expense" | "income") {
    setKind(next);
    const nextCats = next === "expense" ? expenseCategories : incomeCategories;
    setCategoryId(nextCats[0] ? String(nextCats[0].id) : "");
  }

  function submit() {
    if (!amount.trim()) {
      toast.error("Enter an amount");
      return;
    }
    if (!accountId || !resolvedCategoryId) {
      toast.error("Choose an account and category");
      return;
    }

    startTransition(async () => {
      const result = await createFinTransaction({
        date,
        kind,
        amount,
        currency,
        accountId: Number(accountId),
        categoryId: Number(resolvedCategoryId),
        note,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(kind === "expense" ? "Expense logged" : "Income logged");
      if (result.alerts) {
        for (const alert of result.alerts) {
          toast.warning(alert, { duration: 8000 });
        }
      }
      onOpenChange(false);
    });
  }

  return (
    <>
      <div className="space-y-3 px-4 pb-2">
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant={kind === "expense" ? "default" : "outline"}
            className="h-11"
            onClick={() => selectKind("expense")}
          >
            Expense
          </Button>
          <Button
            type="button"
            variant={kind === "income" ? "default" : "outline"}
            className="h-11"
            onClick={() => selectKind("income")}
          >
            Income
          </Button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="qa-amount" className="text-sm font-medium">
            Amount
          </label>
          <Input
            id="qa-amount"
            inputMode="decimal"
            placeholder="25.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-11 text-lg"
            autoFocus
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Category</span>
          <Select
            items={selectIdItems(categories)}
            value={resolvedCategoryId}
            onValueChange={(value) => {
              if (value) setCategoryId(value);
            }}
          >
            <SelectTrigger className="h-11 w-full">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              {categories.map((cat) => (
                <SelectItem key={cat.id} value={String(cat.id)}>
                  {cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Account</span>
          <Select
            items={selectIdItems(accounts)}
            value={accountId}
            onValueChange={(value) => {
              if (value) setAccountId(value);
            }}
          >
            <SelectTrigger className="h-11 w-full">
              <SelectValue placeholder="Account" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((account) => (
                <SelectItem key={account.id} value={String(account.id)}>
                  {account.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="qa-date" className="text-sm font-medium">
            Date
          </label>
          <Input
            id="qa-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="qa-note" className="text-sm font-medium">
            Note
          </label>
          <Input
            id="qa-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional"
            className="h-11"
            maxLength={500}
          />
        </div>

        <button
          type="button"
          className="text-left text-sm text-muted-foreground underline-offset-2 hover:underline"
          onClick={() => setShowCurrency((v) => !v)}
        >
          {showCurrency ? "Hide currency" : `Currency: ${currency}`}
        </button>
        {showCurrency ? (
          <Select
            items={selectItems(
              MONEY_CURRENCIES.map((code) => ({ value: code, label: code })),
            )}
            value={currency}
            onValueChange={(value) => {
              if (value) setCurrency(value as MoneyCurrency);
            }}
          >
            <SelectTrigger className="h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONEY_CURRENCIES.map((code) => (
                <SelectItem key={code} value={code}>
                  {code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>

      <DrawerFooter>
        <Button
          type="button"
          className="h-11 w-full"
          disabled={pending}
          onClick={submit}
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </DrawerFooter>
    </>
  );
}
