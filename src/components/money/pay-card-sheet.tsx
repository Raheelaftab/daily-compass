"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { payCreditCard } from "@/actions/finance";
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
} from "@/components/ui/select";
import { todayStr } from "@/lib/dates";
import type { CreditCardRow } from "@/lib/money/card-queries";
import { formatMoney } from "@/lib/money/format";
import type { FinAccountOption } from "@/lib/money/transaction-queries";

type PayCardSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  card: CreditCardRow | null;
  accounts: FinAccountOption[];
};

export function PayCardSheet({
  open,
  onOpenChange,
  card,
  accounts,
}: PayCardSheetProps) {
  const fundingAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          a.id !== card?.id &&
          (a.type === "checking" || a.type === "savings" || a.type === "cash"),
      ),
    [accounts, card?.id],
  );
  const defaultFrom = fundingAccounts[0] ? String(fundingAccounts[0].id) : "";
  const [fromAccountId, setFromAccountId] = useState(defaultFrom);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayStr());
  const [pending, startTransition] = useTransition();

  const resolvedFrom =
    fromAccountId ||
    (fundingAccounts[0] ? String(fundingAccounts[0].id) : "");

  function submit() {
    if (!card) return;
    startTransition(async () => {
      const result = await payCreditCard({
        cardAccountId: card.id,
        fromAccountId: Number(resolvedFrom),
        amount,
        date,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Card payment recorded");
      onOpenChange(false);
      setAmount("");
    });
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>
            Pay {card?.name ?? "card"}
            {card?.last4 ? ` ····${card.last4}` : ""}
          </DrawerTitle>
        </DrawerHeader>
        <div className="space-y-3 px-4 pb-2">
          {card ? (
            <p className="text-sm text-muted-foreground">
              Balance {formatMoney(card.balanceOwedCents, card.currency)} ·
              transfer from checking (not an expense)
            </p>
          ) : null}
          <Select
            items={selectIdItems(fundingAccounts)}
            value={resolvedFrom}
            onValueChange={(v) => {
              if (v) setFromAccountId(v);
            }}
          >
            <SelectTrigger className="h-11 w-full">
              <SelectValue placeholder="From account" />
            </SelectTrigger>
            <SelectContent>
              {fundingAccounts.map((a) => (
                <SelectItem key={a.id} value={String(a.id)}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount"
            className="h-11"
          />
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11"
          />
        </div>
        <DrawerFooter>
          <Button
            type="button"
            className="h-11 w-full"
            disabled={pending || !card || !resolvedFrom || !amount.trim()}
            onClick={submit}
          >
            Pay card
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
