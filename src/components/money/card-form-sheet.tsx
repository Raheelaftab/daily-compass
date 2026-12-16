"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createFinCard, updateFinCard } from "@/actions/finance";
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
import type { CreditCardRow } from "@/lib/money/card-queries";
import { MONEY_CURRENCIES, type MoneyCurrency } from "@/lib/money/types";

type CardFormSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing?: CreditCardRow | null;
};

export function CardFormSheet(props: CardFormSheetProps) {
  const formKey = props.editing ? `edit-${props.editing.id}` : "create";
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{props.editing ? "Edit card" : "Add card"}</DrawerTitle>
        </DrawerHeader>
        {props.open ? <CardForm key={formKey} {...props} /> : null}
      </DrawerContent>
    </Drawer>
  );
}

function CardForm({
  onOpenChange,
  editing = null,
}: CardFormSheetProps) {
  const [name, setName] = useState(editing?.name ?? "");
  const [last4, setLast4] = useState(editing?.last4 ?? "");
  const [creditLimit, setCreditLimit] = useState(
    editing?.creditLimitCents != null
      ? centsToDollarInput(editing.creditLimitCents)
      : "",
  );
  const [minPayment, setMinPayment] = useState(
    editing?.minPaymentCents != null
      ? centsToDollarInput(editing.minPaymentCents)
      : "",
  );
  const [plannedPayment, setPlannedPayment] = useState(
    editing?.plannedPaymentCents != null
      ? centsToDollarInput(editing.plannedPaymentCents)
      : "",
  );
  const [nextPaymentDueDate, setNextPaymentDueDate] = useState(
    editing?.nextPaymentDueDate ?? "",
  );
  const [statementDay, setStatementDay] = useState(
    editing?.statementDay != null ? String(editing.statementDay) : "",
  );
  const [dueDay, setDueDay] = useState(
    editing?.dueDay != null ? String(editing.dueDay) : "",
  );
  const [aprPct, setAprPct] = useState(
    editing?.aprPct != null ? String(editing.aprPct) : "",
  );
  const [currency, setCurrency] = useState<MoneyCurrency>(
    editing &&
      (MONEY_CURRENCIES as readonly string[]).includes(editing.currency)
      ? (editing.currency as MoneyCurrency)
      : "USD",
  );
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const payload = {
        name,
        last4: last4 || null,
        creditLimit: creditLimit || null,
        minPayment: minPayment || null,
        plannedPayment: plannedPayment.trim() === "" ? null : plannedPayment,
        nextPaymentDueDate: nextPaymentDueDate || null,
        statementDay: statementDay || null,
        dueDay: dueDay || null,
        aprPct: aprPct || null,
        currency,
        ...(editing ? { id: editing.id } : {}),
      };
      const result = editing
        ? await updateFinCard(payload)
        : await createFinCard(payload);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(editing ? "Card updated" : "Card added");
      onOpenChange(false);
    });
  }

  return (
    <>
      <div className="space-y-3 px-4 pb-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (e.g. Amex)"
          className="h-11"
          maxLength={120}
        />
        <Input
          value={last4}
          onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
          placeholder="Last 4 digits (optional)"
          className="h-11"
          inputMode="numeric"
        />
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Input
            inputMode="decimal"
            value={creditLimit}
            onChange={(e) => setCreditLimit(e.target.value)}
            placeholder="Credit limit"
            className="h-11"
          />
          <Select
            items={selectItems(
              MONEY_CURRENCIES.map((c) => ({ value: c, label: c })),
            )}
            value={currency}
            onValueChange={(v) => {
              if (v) setCurrency(v as MoneyCurrency);
            }}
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
        <div className="grid grid-cols-2 gap-2">
          <Input
            inputMode="decimal"
            value={minPayment}
            onChange={(e) => setMinPayment(e.target.value)}
            placeholder="Minimum payment"
            className="h-11"
          />
          <Input
            inputMode="decimal"
            value={plannedPayment}
            onChange={(e) => setPlannedPayment(e.target.value)}
            placeholder="Planned (0 = none)"
            className="h-11"
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Input
            inputMode="numeric"
            value={statementDay}
            onChange={(e) => setStatementDay(e.target.value)}
            placeholder="Stmt day"
            className="h-11"
          />
          <Input
            inputMode="numeric"
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
            placeholder="Due day"
            className="h-11"
          />
          <Input
            inputMode="decimal"
            value={aprPct}
            onChange={(e) => setAprPct(e.target.value)}
            placeholder="APR %"
            className="h-11"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="card-next-due" className="text-sm font-medium">
            Next payment due
          </label>
          <Input
            id="card-next-due"
            type="date"
            value={nextPaymentDueDate}
            onChange={(e) => setNextPaymentDueDate(e.target.value)}
            className="h-11"
          />
          <p className="text-xs text-muted-foreground">
            Optional. A card is due only in the month of this date; it moves
            forward a month each time you log a payment. Leave empty to use the
            due day.
          </p>
        </div>
      </div>
      <DrawerFooter>
        <Button
          type="button"
          className="h-11 w-full"
          disabled={pending || !name.trim()}
          onClick={submit}
        >
          {editing ? "Save" : "Add"}
        </Button>
      </DrawerFooter>
    </>
  );
}
