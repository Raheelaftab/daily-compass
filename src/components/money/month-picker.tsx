"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { addMonths, formatMonthLabel } from "@/lib/dates";

type MonthPickerProps = {
  month: string;
  basePath?: string;
};

export function MonthPicker({
  month,
  basePath = "/money",
}: MonthPickerProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function go(nextMonth: string) {
    startTransition(() => {
      router.push(`${basePath}?month=${nextMonth}`);
    });
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11"
        disabled={pending}
        aria-label="Previous month"
        onClick={() => go(addMonths(month, -1))}
      >
        <ChevronLeft className="size-4" />
      </Button>
      <p className="min-w-[9.5rem] text-center text-sm font-medium">
        {formatMonthLabel(month)}
      </p>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11"
        disabled={pending}
        aria-label="Next month"
        onClick={() => go(addMonths(month, 1))}
      >
        <ChevronRight className="size-4" />
      </Button>
    </div>
  );
}
