"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { createNoteAction } from "@/actions/notes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  selectItems,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  NOTE_TYPE_LABELS,
  NOTE_TYPES,
  type NoteType,
} from "@/lib/notes";
import type { AreaRow } from "@/lib/queries";

const GENERAL_VALUE = "__general__";

type NoteFormProps = {
  areas: AreaRow[];
  defaultAreaSlug?: string | null;
  onCreated?: () => void;
  onCancel?: () => void;
};

export function NoteForm({
  areas,
  defaultAreaSlug = null,
  onCreated,
  onCancel,
}: NoteFormProps) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [areaSlug, setAreaSlug] = useState<string>(
    defaultAreaSlug ?? GENERAL_VALUE,
  );
  const [type, setType] = useState<NoteType>("context");
  const [pinned, setPinned] = useState(false);
  const [pending, startTransition] = useTransition();

  const areaOptions = selectItems([
    { value: GENERAL_VALUE, label: "General (no area)" },
    ...areas.map((area) => ({ value: area.slug, label: area.name })),
  ]);

  const typeOptions = selectItems(
    NOTE_TYPES.map((value) => ({ value, label: NOTE_TYPE_LABELS[value] })),
  );

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await createNoteAction({
        title,
        body,
        areaSlug: areaSlug === GENERAL_VALUE ? null : areaSlug,
        type,
        pinned,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Note saved");
      setTitle("");
      setBody("");
      setType("context");
      setPinned(false);
      onCreated?.();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-lg border bg-card p-4"
    >
      <div className="space-y-1.5">
        <label
          htmlFor="new-note-title"
          className="text-xs font-medium text-muted-foreground"
        >
          Title
        </label>
        <Input
          id="new-note-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Decision, idea, follow-up, or context..."
          maxLength={200}
          required
          className="h-11"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="new-note-body"
          className="text-xs font-medium text-muted-foreground"
        >
          Body
        </label>
        <Textarea
          id="new-note-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Details, rationale, next steps..."
          rows={4}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Area</span>
          <Select
            items={areaOptions}
            value={areaSlug}
            onValueChange={(value) => {
              if (value) setAreaSlug(value);
            }}
          >
            <SelectTrigger className="h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={GENERAL_VALUE}>General (no area)</SelectItem>
              {areas.map((area) => (
                <SelectItem key={area.id} value={area.slug}>
                  {area.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Type</span>
          <Select
            items={typeOptions}
            value={type}
            onValueChange={(value) => {
              if (
                value === "decision" ||
                value === "idea" ||
                value === "follow_up" ||
                value === "context"
              ) {
                setType(value);
              }
            }}
          >
            <SelectTrigger className="h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {NOTE_TYPES.map((value) => (
                <SelectItem key={value} value={value}>
                  {NOTE_TYPE_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <Checkbox
            checked={pinned}
            onCheckedChange={(checked) => setPinned(Boolean(checked))}
          />
          <span>Pin note</span>
        </label>

        <div className="flex items-center gap-2">
          {onCancel ? (
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={onCancel}
              disabled={pending}
            >
              Cancel
            </Button>
          ) : null}
          <Button type="submit" className="h-11" disabled={pending}>
            {pending ? "Saving..." : "Save note"}
          </Button>
        </div>
      </div>
    </form>
  );
}
