"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { saveFinMonthPlan } from "@/actions/finance";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Textarea } from "@/components/ui/textarea";
import { formatMonthLabel } from "@/lib/dates";

type SavedPlanEditorProps = {
  month: string;
  initialContent: string;
};

/** "Write plan" / "Edit plan" button + drawer with a markdown textarea. */
export function SavedPlanEditor({ month, initialContent }: SavedPlanEditorProps) {
  const [open, setOpen] = useState(false);
  const hasPlan = initialContent.trim().length > 0;

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={hasPlan ? "outline" : "default"}
        className="h-9"
        onClick={() => setOpen(true)}
      >
        {hasPlan ? "Edit plan" : "Write plan"}
      </Button>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Plan · {formatMonthLabel(month)}</DrawerTitle>
          </DrawerHeader>
          {open ? (
            <PlanForm
              key={month}
              month={month}
              initialContent={initialContent}
              onDone={() => setOpen(false)}
            />
          ) : null}
        </DrawerContent>
      </Drawer>
    </>
  );
}

function PlanForm({
  month,
  initialContent,
  onDone,
}: {
  month: string;
  initialContent: string;
  onDone: () => void;
}) {
  const [content, setContent] = useState(initialContent);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await saveFinMonthPlan({ month, content });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Plan saved");
      onDone();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 px-4 pb-2">
      <Textarea
        name="plan"
        aria-label="Plan (markdown)"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={"# Plan\n- Pay bills first\n| Date | Pay | Amount |\n|---|---|---|"}
        className="max-h-[60vh] min-h-48 font-mono text-sm"
      />
      <p className="text-xs text-muted-foreground">
        Supports # headings, - bullets, 1. lists, **bold**, and | tables |.
      </p>
      <DrawerFooter className="px-0">
        <Button type="submit" className="h-11" disabled={pending}>
          {pending ? "Saving…" : "Save plan"}
        </Button>
      </DrawerFooter>
    </form>
  );
}
