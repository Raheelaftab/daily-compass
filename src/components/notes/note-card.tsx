"use client";

import { useState, useTransition } from "react";
import {
  CheckCircle2,
  Pencil,
  Pin,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { deleteNoteAction, updateNoteAction } from "@/actions/notes";
import { Badge } from "@/components/ui/badge";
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
import { areaDotClass } from "@/lib/areas";
import { formatShortDate } from "@/lib/dates";
import {
  NOTE_STATUSES,
  NOTE_TYPE_LABELS,
  NOTE_TYPES,
  type NoteRow,
  type NoteStatus,
  type NoteType,
} from "@/lib/notes";
import type { AreaRow } from "@/lib/queries";
import { cn } from "@/lib/utils";

const GENERAL_VALUE = "__general__";

const TYPE_BADGE_CLASSES: Record<NoteType, string> = {
  decision:
    "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  idea: "border-purple-500/30 bg-purple-500/10 text-purple-700 dark:text-purple-300",
  follow_up:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  context: "border-border bg-muted/60 text-muted-foreground",
};

function formatNoteDate(iso: string): string {
  const ymd = iso.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    return formatShortDate(ymd);
  }
  return iso;
}

type NoteCardProps = {
  note: NoteRow;
  areas: AreaRow[];
};

export function NoteCard({ note, areas }: NoteCardProps) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [areaSlug, setAreaSlug] = useState<string>(
    note.areaSlug ?? GENERAL_VALUE,
  );
  const [type, setType] = useState<NoteType>(note.type);
  const [status, setStatus] = useState<NoteStatus>(note.status);
  const [pinned, setPinned] = useState(note.pinned);

  const areaOptions = selectItems([
    { value: GENERAL_VALUE, label: "General (no area)" },
    ...areas.map((area) => ({ value: area.slug, label: area.name })),
  ]);

  const typeOptions = selectItems(
    NOTE_TYPES.map((value) => ({ value, label: NOTE_TYPE_LABELS[value] })),
  );

  const statusOptions = selectItems(
    NOTE_STATUSES.map((value) => ({
      value,
      label: value === "open" ? "Open" : "Done",
    })),
  );

  function startEdit() {
    setTitle(note.title);
    setBody(note.body);
    setAreaSlug(note.areaSlug ?? GENERAL_VALUE);
    setType(note.type);
    setStatus(note.status);
    setPinned(note.pinned);
    setConfirmDelete(false);
    setEditing(true);
  }

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await updateNoteAction({
        id: note.id,
        title,
        body,
        areaSlug: areaSlug === GENERAL_VALUE ? null : areaSlug,
        type,
        status,
        pinned,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Note updated");
      setEditing(false);
    });
  }

  function handleTogglePin() {
    startTransition(async () => {
      const result = await updateNoteAction({
        id: note.id,
        pinned: !note.pinned,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(note.pinned ? "Unpinned" : "Pinned");
    });
  }

  function handleToggleStatus() {
    const nextStatus: NoteStatus = note.status === "done" ? "open" : "done";
    startTransition(async () => {
      const result = await updateNoteAction({
        id: note.id,
        status: nextStatus,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(nextStatus === "done" ? "Marked done" : "Reopened");
    });
  }

  function handleDelete() {
    startTransition(async () => {
      const result = await deleteNoteAction({ id: note.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Note deleted");
    });
  }

  if (editing) {
    return (
      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-lg border bg-card p-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor={`note-title-${note.id}`}
            className="text-xs font-medium text-muted-foreground"
          >
            Title
          </label>
          <Input
            id={`note-title-${note.id}`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            required
            className="h-11"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={`note-body-${note.id}`}
            className="text-xs font-medium text-muted-foreground"
          >
            Body
          </label>
          <Textarea
            id={`note-body-${note.id}`}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={4}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Area
            </span>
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
            <span className="text-xs font-medium text-muted-foreground">
              Type
            </span>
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

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Status
            </span>
            <Select
              items={statusOptions}
              value={status}
              onValueChange={(value) => {
                if (value === "open" || value === "done") {
                  setStatus(value);
                }
              }}
            >
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="done">Done</SelectItem>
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
            <span>Pinned</span>
          </label>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setEditing(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" className="h-11" disabled={pending}>
              {pending ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </form>
    );
  }

  const isDone = note.status === "done";

  return (
    <article
      className={cn(
        "rounded-lg border bg-card p-4 transition-colors",
        note.pinned && "border-primary/40",
        isDone && "bg-muted/40",
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {note.pinned ? (
              <Pin
                className="size-3.5 shrink-0 text-primary"
                aria-label="Pinned"
              />
            ) : null}
            <h3
              className={cn(
                "text-base font-medium leading-snug",
                isDone && "text-muted-foreground line-through",
              )}
            >
              {note.title}
            </h3>
            <Badge
              variant="outline"
              className={cn("text-xs", TYPE_BADGE_CLASSES[note.type])}
            >
              {NOTE_TYPE_LABELS[note.type]}
            </Badge>
            {isDone ? (
              <Badge variant="secondary" className="text-xs">
                Done
              </Badge>
            ) : null}
          </div>

          <p
            className={cn(
              "whitespace-pre-wrap text-sm leading-relaxed",
              isDone ? "text-muted-foreground" : "text-foreground/90",
            )}
          >
            {note.body}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              {note.areaColor ? (
                <span className={areaDotClass(note.areaColor)} />
              ) : null}
              {note.areaName ?? "General"}
            </span>
            <span>#{note.id}</span>
            <span>{formatNoteDate(note.createdAt)}</span>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1">
          <Button
            type="button"
            variant={note.pinned ? "secondary" : "ghost"}
            size="icon"
            className="size-11"
            onClick={handleTogglePin}
            disabled={pending}
            aria-label={note.pinned ? "Unpin note" : "Pin note"}
            title={note.pinned ? "Unpin" : "Pin"}
          >
            <Pin className="size-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={handleToggleStatus}
            disabled={pending}
            aria-label={isDone ? "Reopen note" : "Mark note done"}
            title={isDone ? "Reopen" : "Mark done"}
          >
            {isDone ? (
              <RotateCcw className="size-4" />
            ) : (
              <CheckCircle2 className="size-4" />
            )}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={startEdit}
            disabled={pending}
            aria-label="Edit note"
            title="Edit"
          >
            <Pencil className="size-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 text-muted-foreground hover:text-destructive"
            onClick={() => setConfirmDelete((prev) => !prev)}
            disabled={pending}
            aria-label="Delete note"
            title="Delete"
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      {confirmDelete ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2">
          <p className="text-sm text-destructive">
            Delete this note? This cannot be undone.
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11"
              onClick={() => setConfirmDelete(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-11"
              onClick={handleDelete}
              disabled={pending}
            >
              {pending ? "Deleting..." : "Confirm delete"}
            </Button>
          </div>
        </div>
      ) : null}
    </article>
  );
}
