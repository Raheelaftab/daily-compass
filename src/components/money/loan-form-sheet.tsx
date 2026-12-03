"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createFinLoan, updateFinLoan } from "@/actions/finance";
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
import type { FinLoanRow } from "@/lib/money/loan-queries";
import { MONEY_CURRENCIES, type MoneyCurrency } from "@/lib/money/types";

type LoanFormSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: FinLoanRow | null;
};

export function LoanFormSheet(props: LoanFormSheetProps) {
  const formKey = props.editing ? `edit-${props.editing.id}` : "create";
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{props.editing ? "Edit loan" : "Add loan"}</DrawerTitle>
        </DrawerHeader>
        {props.open ? <LoanForm key={formKey} {...props} /> : null}
      </DrawerContent>
    </Drawer>
  );
}

function LoanForm({ onOpenChange, editing }: LoanFormSheetProps) {
  const [name, setName] = useState(editing?.name ?? "");
  const [lender, setLender] = useState(editing?.lender ?? "");
  const [direction, setDirection] = useState<"i_owe" | "owed_to_me">(
    editing?.direction ?? "i_owe",
  );
  const [principal, setPrincipal] = useState(
    editing ? centsToDollarInput(editing.principalCents) : "",
  );
  const [currency, setCurrency] = useState<MoneyCurrency>(
    (editing?.currency as MoneyCurrency) ?? "USD",
  );
  const [startDate, setStartDate] = useState(editing?.startDate ?? "");
  const [interest, setInterest] = useState(
    editing?.interestRatePct != null ? String(editing.interestRatePct) : "",
  );
  const [planned, setPlanned] = useState(
    editing?.plannedMonthlyPaymentCents != null
      ? centsToDollarInput(editing.plannedMonthlyPaymentCents)
      : "",
  );
  const [dueDay, setDueDay] = useState(
    editing?.dueDay != null ? String(editing.dueDay) : "",
  );
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const payload = {
        ...(editing ? { id: editing.id, active: editing.active } : {}),
        name,
        lender: lender || null,
        direction,
        principal,
        currency,
        startDate: startDate || null,
        interestRatePct: interest || null,
        plannedMonthlyPayment: planned || null,
        dueDay: dueDay || null,
        notes: notes || null,
      };
      const result = editing
        ? await updateFinLoan(payload)
        : await createFinLoan(payload);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(editing ? "Loan updated" : "Loan added");
      onOpenChange(false);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 px-4 pb-2">
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Name (e.g. Car loan)"
        className="h-11"
        required
      />
      <Input
        value={lender}
        onChange={(e) => setLender(e.target.value)}
        placeholder="Lender (optional)"
        className="h-11"
      />
      <Select
        items={selectItems([
          { value: "i_owe", label: "I owe" },
          { value: "owed_to_me", label: "Owed to me" },
        ])}
        value={direction}
        onValueChange={(v) => setDirection(v as "i_owe" | "owed_to_me")}
      >
        <SelectTrigger className="h-11 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="i_owe">I owe</SelectItem>
          <SelectItem value="owed_to_me">Owed to me</SelectItem>
        </SelectContent>
      </Select>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Input
          inputMode="decimal"
          value={principal}
          onChange={(e) => setPrincipal(e.target.value)}
          placeholder="Principal"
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
        value={startDate}
        onChange={(e) => setStartDate(e.target.value)}
        className="h-11"
      />
      <Input
        inputMode="decimal"
        value={interest}
        onChange={(e) => setInterest(e.target.value)}
        placeholder="Interest % (optional)"
        className="h-11"
      />
      <Input
        inputMode="decimal"
        value={planned}
        onChange={(e) => setPlanned(e.target.value)}
        placeholder="Planned monthly payment (optional)"
        className="h-11"
      />
      <Input
        inputMode="numeric"
        value={dueDay}
        onChange={(e) => setDueDay(e.target.value)}
        placeholder="Due day of month, 1–31 (optional)"
        className="h-11"
      />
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
