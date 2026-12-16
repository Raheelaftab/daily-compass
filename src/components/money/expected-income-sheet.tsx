"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createFinExpectedIncome } from "@/actions/finance";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";

type ExpectedIncomeSheetProps = {
  /** Date the form starts on (YYYY-MM-DD). */
  defaultDate: string;
};

/** "Add paycheck" button + drawer (date, amount, note). */
export function ExpectedIncomeSheet({ defaultDate }: ExpectedIncomeSheetProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-11"
        onClick={() => setOpen(true)}
      >
        Add paycheck
      </Button>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Expected paycheck</DrawerTitle>
          </DrawerHeader>
          {open ? (
            <PaycheckForm
              defaultDate={defaultDate}
              onDone={() => setOpen(false)}
            />
          ) : null}
        </DrawerContent>
      </Drawer>
    </>
  );
}

function PaycheckForm({
  defaultDate,
  onDone,
}: {
  defaultDate: string;
  onDone: () => void;
}) {
  const [date, setDate] = useState(defaultDate);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await createFinExpectedIncome({ date, amount, note });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Paycheck added");
      onDone();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 px-4 pb-2">
      <Input
        type="date"
        aria-label="Date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className="h-11"
        required
      />
      <Input
        inputMode="decimal"
        aria-label="Amount"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="Amount (USD)"
        className="h-11"
        required
      />
      <Input
        aria-label="Note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)"
        className="h-11"
        maxLength={500}
      />
      <DrawerFooter className="px-0">
        <Button type="submit" className="h-11" disabled={pending}>
          {pending ? "Saving…" : "Add"}
        </Button>
      </DrawerFooter>
    </form>
  );
}
