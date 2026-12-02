"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  createFinCategoryRule,
  deleteFinCategoryRule,
  updateFinCategoryRule,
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
  selectIdItems,
} from "@/components/ui/select";
import type { FinCategorySettingsRow } from "@/lib/money/category-settings-queries";

type RuleRow = {
  id: number;
  pattern: string;
  categoryId: number;
  categoryName: string;
};

type CategoryRulesPanelProps = {
  rules: RuleRow[];
  categories: FinCategorySettingsRow[];
};

export function CategoryRulesPanel({
  rules,
  categories,
}: CategoryRulesPanelProps) {
  const activeCategories = categories.filter((c) => !c.archived);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RuleRow | null>(null);
  const [pattern, setPattern] = useState("");
  const [categoryId, setCategoryId] = useState(
    activeCategories[0] ? String(activeCategories[0].id) : "",
  );
  const [pending, startTransition] = useTransition();

  function openCreate() {
    setEditing(null);
    setPattern("");
    setCategoryId(activeCategories[0] ? String(activeCategories[0].id) : "");
    setOpen(true);
  }

  function openEdit(row: RuleRow) {
    setEditing(row);
    setPattern(row.pattern);
    setCategoryId(String(row.categoryId));
    setOpen(true);
  }

  function submit() {
    startTransition(async () => {
      const payload = {
        pattern,
        categoryId: Number(categoryId),
        ...(editing ? { id: editing.id } : {}),
      };
      const result = editing
        ? await updateFinCategoryRule(payload)
        : await createFinCategoryRule(payload);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(editing ? "Rule updated" : "Rule added");
      setOpen(false);
    });
  }

  function onDelete(row: RuleRow) {
    startTransition(async () => {
      const result = await deleteFinCategoryRule({ id: row.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Rule deleted");
    });
  }

  return (
    <div className="space-y-3">
      <Button type="button" className="h-11 gap-1.5" onClick={openCreate}>
        <Plus className="size-4" />
        Add rule
      </Button>

      {rules.length === 0 ? (
        <EmptyState>No rules yet</EmptyState>
      ) : (
        <ul className="divide-y rounded-lg border">
          {rules.map((rule) => (
            <li
              key={rule.id}
              className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-medium">{rule.categoryName}</p>
                <p className="text-xs break-all text-muted-foreground">
                  {rule.pattern}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-11"
                  onClick={() => openEdit(rule)}
                >
                  <Pencil className="size-4" />
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-11"
                  disabled={pending}
                  onClick={() => onDelete(rule)}
                >
                  <Trash2 className="size-4" />
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{editing ? "Edit rule" : "Add rule"}</DrawerTitle>
          </DrawerHeader>
          <div className="space-y-3 px-4 pb-2">
            <Input
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder="Keywords (UBER EATS|DOORDASH)"
              className="h-11"
              maxLength={500}
            />
            <Select
              items={selectIdItems(activeCategories)}
              value={categoryId}
              onValueChange={(v) => {
                if (v) setCategoryId(v);
              }}
            >
              <SelectTrigger className="h-11 w-full">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                {activeCategories.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DrawerFooter>
            <Button
              type="button"
              className="h-11 w-full"
              disabled={pending || !pattern.trim() || !categoryId}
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
