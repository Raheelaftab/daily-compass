"use client";

import { useMemo, useState, useTransition } from "react";
import { Archive, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import {
  archiveFinCategory,
  createFinCategory,
  updateFinCategory,
} from "@/actions/finance";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { EmptyState } from "@/components/ui/empty-state";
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
import { formatMoney } from "@/lib/money/format";
import type { FinCategorySettingsRow } from "@/lib/money/category-settings-queries";
import { cn } from "@/lib/utils";

type CategoriesSettingsPanelProps = {
  categories: FinCategorySettingsRow[];
};

type FormState = {
  name: string;
  kind: "income" | "expense";
  costType: "fixed" | "variable";
  monthlyBudget: string;
};

const emptyForm: FormState = {
  name: "",
  kind: "expense",
  costType: "variable",
  monthlyBudget: "",
};

export function CategoriesSettingsPanel({
  categories,
}: CategoriesSettingsPanelProps) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FinCategorySettingsRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [pending, startTransition] = useTransition();
  const [showArchived, setShowArchived] = useState(false);

  const visible = useMemo(
    () =>
      categories.filter((c) => (showArchived ? true : !c.archived)),
    [categories, showArchived],
  );

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  }

  function openEdit(row: FinCategorySettingsRow) {
    setEditing(row);
    setForm({
      name: row.name,
      kind: row.kind === "income" ? "income" : "expense",
      costType: row.costType === "fixed" ? "fixed" : "variable",
      monthlyBudget:
        row.monthlyBudgetCents != null
          ? centsToDollarInput(row.monthlyBudgetCents)
          : "",
    });
    setOpen(true);
  }

  function submit() {
    startTransition(async () => {
      const payload = {
        name: form.name,
        kind: form.kind,
        costType: form.kind === "expense" ? form.costType : null,
        monthlyBudget:
          form.kind === "expense" ? form.monthlyBudget || null : null,
        ...(editing ? { id: editing.id } : {}),
      };
      const result = editing
        ? await updateFinCategory(payload)
        : await createFinCategory(payload);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(editing ? "Category updated" : "Category added");
      setOpen(false);
    });
  }

  function onArchive(row: FinCategorySettingsRow) {
    startTransition(async () => {
      const result = await archiveFinCategory({ id: row.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Archived ${row.name}`);
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" className="h-11 gap-1.5" onClick={openCreate}>
          <Plus className="size-4" />
          Add category
        </Button>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="size-4"
          />
          Show archived
        </label>
      </div>

      {visible.length === 0 ? (
        <EmptyState>No categories yet</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {visible.map((row) => (
            <li
              key={row.id}
              className={cn(
                "flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between",
                row.archived && "opacity-60",
              )}
            >
              <div className="min-w-0">
                <p className="font-medium">
                  {row.name}
                  {row.archived ? (
                    <span className="ml-2 text-xs text-muted-foreground">
                      archived
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.kind}
                  {row.costType ? ` · ${row.costType}` : ""}
                  {row.monthlyBudgetCents != null
                    ? ` · budget ${formatMoney(row.monthlyBudgetCents)}`
                    : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-11"
                  onClick={() => openEdit(row)}
                >
                  <Pencil className="size-4" />
                  Edit
                </Button>
                {!row.archived ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-11"
                    disabled={pending}
                    onClick={() => onArchive(row)}
                  >
                    <Archive className="size-4" />
                    Archive
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>
              {editing ? "Edit category" : "Add category"}
            </DrawerTitle>
          </DrawerHeader>
          <div className="space-y-3 px-4 pb-2">
            <Input
              value={form.name}
              onChange={(e) =>
                setForm((f) => ({ ...f, name: e.target.value }))
              }
              placeholder="Name"
              className="h-11"
              maxLength={120}
            />
            <Select
              items={selectItems([
                { value: "expense", label: "Expense" },
                { value: "income", label: "Income" },
              ])}
              value={form.kind}
              onValueChange={(v) => {
                if (v === "income" || v === "expense") {
                  setForm((f) => ({ ...f, kind: v }));
                }
              }}
            >
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="expense">Expense</SelectItem>
                <SelectItem value="income">Income</SelectItem>
              </SelectContent>
            </Select>
            {form.kind === "expense" ? (
              <>
                <Select
                  items={selectItems([
                    { value: "variable", label: "Variable" },
                    { value: "fixed", label: "Fixed" },
                  ])}
                  value={form.costType}
                  onValueChange={(v) => {
                    if (v === "fixed" || v === "variable") {
                      setForm((f) => ({ ...f, costType: v }));
                    }
                  }}
                >
                  <SelectTrigger className="h-11 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="variable">Variable</SelectItem>
                    <SelectItem value="fixed">Fixed</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  inputMode="decimal"
                  value={form.monthlyBudget}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, monthlyBudget: e.target.value }))
                  }
                  placeholder="Monthly budget (optional)"
                  className="h-11"
                />
              </>
            ) : null}
          </div>
          <DrawerFooter>
            <Button
              type="button"
              className="h-11 w-full"
              disabled={pending || !form.name.trim()}
              onClick={submit}
            >
              {editing ? "Save" : "Add"}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
