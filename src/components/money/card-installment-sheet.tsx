"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  createFinCardInstallment,
  updateFinCardInstallment,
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
import { todayStr } from "@/lib/dates";
import { centsToDollarInput } from "@/lib/money/amount";
import type { CardInstallmentRow } from "@/lib/money/card-queries";

type CardInstallmentSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cardId: number;
  editing?: CardInstallmentRow | null;
};

export function CardInstallmentSheet(props: CardInstallmentSheetProps) {
  const formKey = props.editing ? `edit-${props.editing.id}` : "create";
  return (
    <Drawer open={props.open} onOpenChange={props.onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>
            {props.editing ? "Edit installment" : "Add installment"}
          </DrawerTitle>
        </DrawerHeader>
        {props.open ? (
          <CardInstallmentForm key={formKey} {...props} />
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

function CardInstallmentForm({
  onOpenChange,
  cardId,
  editing = null,
}: CardInstallmentSheetProps) {
  const [name, setName] = useState(editing?.name ?? "");
  const [monthlyAmount, setMonthlyAmount] = useState(
    editing ? centsToDollarInput(editing.monthlyCents) : "",
  );
  const [monthsLeft, setMonthsLeft] = useState(
    editing ? String(editing.monthsLeft) : "",
  );
  const [startDate, setStartDate] = useState(
    editing?.startDate ?? todayStr(),
  );
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const result = editing
        ? await updateFinCardInstallment({
            id: editing.id,
            name,
            monthlyAmount,
            monthsLeft: Number(monthsLeft),
            startDate,
          })
        : await createFinCardInstallment({
            cardId,
            name,
            monthlyAmount,
            monthsLeft: Number(monthsLeft),
            startDate,
          });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(editing ? "Installment updated" : "Installment added");
      onOpenChange(false);
    });
  }

  return (
    <>
      <div className="space-y-3 px-4 pb-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (e.g. Laptop)"
          className="h-11"
          maxLength={120}
        />
        <Input
          inputMode="decimal"
          value={monthlyAmount}
          onChange={(e) => setMonthlyAmount(e.target.value)}
          placeholder="Monthly amount"
          className="h-11"
        />
        <Input
          inputMode="numeric"
          value={monthsLeft}
          onChange={(e) => setMonthsLeft(e.target.value)}
          placeholder="Months left"
          className="h-11"
        />
        <Input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="h-11"
        />
      </div>
      <DrawerFooter>
        <Button
          type="button"
          className="h-11 w-full"
          disabled={
            pending || !name.trim() || !monthlyAmount.trim() || !monthsLeft
          }
          onClick={submit}
        >
          {editing ? "Save" : "Add"}
        </Button>
      </DrawerFooter>
    </>
  );
}
