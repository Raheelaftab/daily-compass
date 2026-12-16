"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  createFinTransaction,
  updateFinTransaction,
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
import type {
  FinAccountOption,
  FinCategoryOption,
  FinTransactionRow,
} from "@/lib/money/transaction-queries";
import { MONEY_CURRENCIES, type MoneyCurrency } from "@/lib/money/types";

type TransactionFormSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: FinAccountOption[];
  expenseCategories: FinCategoryOption[];
  incomeCategories: FinCategoryOption[];
  editing: FinTransactionRow | null;
};

export function TransactionFormSheet(props: TransactionFormSheetProps) {
  const formKey = props.editing ? `edit-${props.editing.id}` : "create";
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>
            {props.editing ? "Edit transaction" : "Add transaction"}
          </DrawerTitle>
        </DrawerHeader>
        {props.open ? <TransactionForm key={formKey} {...props} /> : null}
      </DrawerContent>
    </Drawer>
  );
}

function TransactionForm({
  onOpenChange,
  accounts,
  expenseCategories,
  incomeCategories,
  editing,
}: TransactionFormSheetProps) {
  const isEdit = editing != null;
  const checking =
    accounts.find((a) => a.type === "checking") ?? accounts[0] ?? null;

  const initialKind: "expense" | "income" =
    editing?.kind === "income" || editing?.kind === "expense"
      ? editing.kind
      : "expense";

  const [kind, setKind] = useState<"expense" | "income">(initialKind);
  const [amount, setAmount] = useState(
    editing ? centsToDollarInput(editing.amountCents) : "",
  );
  const [accountId, setAccountId] = useState(
    editing?.accountId != null
      ? String(editing.accountId)
      : checking
        ? String(checking.id)
        : "",
  );
  const [categoryId, setCategoryId] = useState(
    editing?.categoryId != null
      ? String(editing.categoryId)
      : expenseCategories[0]
        ? String(expenseCategories[0].id)
        : "",
  );
  const [date, setDate] = useState(editing?.date ?? todayStr());
  const [note, setNote] = useState(editing?.note ?? "");
  const [currency, setCurrency] = useState<MoneyCurrency>(
    editing &&
      (MONEY_CURRENCIES as readonly string[]).includes(editing.currency)
      ? (editing.currency as MoneyCurrency)
      : "USD",
  );
  const [isOpeningBalance, setIsOpeningBalance] = useState(
    editing?.isOpeningBalance ?? false,
  );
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
    if (!amount.trim() || !accountId || !resolvedCategoryId) {
      toast.error("Amount, account, and category are required");
      return;
    }

    startTransition(async () => {
      const payload = {
        date,
        kind,
        amount,
        currency,
        accountId: Number(accountId),
        categoryId: Number(resolvedCategoryId),
        note,
        isOpeningBalance,
      };
      const result = isEdit
        ? await updateFinTransaction({ id: editing.id, ...payload })
        : await createFinTransaction(payload);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(isEdit ? "Transaction updated" : "Transaction added");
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
          <label htmlFor="tx-amount" className="text-sm font-medium">
            Amount
          </label>
          <Input
            id="tx-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-11"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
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
                <SelectValue />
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
                <SelectValue />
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
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="tx-date" className="text-sm font-medium">
              Date
            </label>
            <Input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-11"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Currency</span>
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
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="tx-note" className="text-sm font-medium">
            Note
          </label>
          <Input
            id="tx-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="h-11"
            maxLength={500}
          />
        </div>

        <label
          htmlFor="tx-opening"
          className="flex min-h-11 items-start gap-2 text-sm"
        >
          <input
            id="tx-opening"
            type="checkbox"
            checked={isOpeningBalance}
            onChange={(e) => setIsOpeningBalance(e.target.checked)}
            className="mt-1 size-4"
          />
          <span>
            Opening balance
            <span className="block text-xs text-muted-foreground">
              Sets the starting balance. Not counted as income or spending.
            </span>
          </span>
        </label>
      </div>

      <DrawerFooter>
        <Button
          type="button"
          className="h-11 w-full"
          disabled={pending}
          onClick={submit}
        >
          {pending ? "Saving…" : isEdit ? "Save changes" : "Add"}
        </Button>
      </DrawerFooter>
    </>
  );
}
