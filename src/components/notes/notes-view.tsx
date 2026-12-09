"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Pin, Plus, Search, X } from "lucide-react";

import { NoteCard } from "@/components/notes/note-card";
import { NoteForm } from "@/components/notes/note-form";
import { Button } from "@/components/ui/button";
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
import {
  NOTE_TYPE_LABELS,
  NOTE_TYPES,
  type NoteRow,
  type NoteStatus,
  type NoteType,
} from "@/lib/notes";
import type { AreaRow } from "@/lib/queries";

type NotesViewProps = {
  notes: NoteRow[];
  areas: AreaRow[];
  areaFilter: string;
  typeFilter: NoteType | "all";
  statusFilter: NoteStatus | "all";
  pinnedOnly: boolean;
  searchQuery: string;
};

export function NotesView({
  notes,
  areas,
  areaFilter,
  typeFilter,
  statusFilter,
  pinnedOnly,
  searchQuery,
}: NotesViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const [showAddForm, setShowAddForm] = useState(false);
  const [searchText, setSearchText] = useState(searchQuery);

  const areaOptions = selectItems([
    { value: "all", label: "All areas" },
    { value: "general", label: "General (no area)" },
    ...areas.map((area) => ({ value: area.slug, label: area.name })),
  ]);

  const typeOptions = selectItems([
    { value: "all", label: "All types" },
    ...NOTE_TYPES.map((value) => ({ value, label: NOTE_TYPE_LABELS[value] })),
  ]);

  const statusOptions = selectItems([
    { value: "all", label: "All statuses" },
    { value: "open", label: "Open" },
    { value: "done", label: "Done" },
  ]);

  function pushParams(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    const query = params.toString();
    startTransition(() => {
      router.push(query ? `/notes?${query}` : "/notes");
    });
  }

  function updateFilter(key: "area" | "type" | "status", value: string) {
    pushParams((params) => {
      if (value === "all") params.delete(key);
      else params.set(key, value);
    });
  }

  function togglePinnedOnly() {
    pushParams((params) => {
      if (pinnedOnly) params.delete("pinned");
      else params.set("pinned", "1");
    });
  }

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchText.trim();
    pushParams((params) => {
      if (!trimmed) params.delete("q");
      else params.set("q", trimmed);
    });
  }

  function clearSearch() {
    setSearchText("");
    pushParams((params) => {
      params.delete("q");
    });
  }

  const defaultAreaSlug =
    areaFilter !== "all" && areaFilter !== "general" ? areaFilter : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Notes</h1>
        <Button
          type="button"
          className="h-11 gap-1.5"
          onClick={() => setShowAddForm((prev) => !prev)}
        >
          <Plus className="size-4" />
          {showAddForm ? "Close form" : "Add note"}
        </Button>
      </div>

      {showAddForm ? (
        <NoteForm
          areas={areas}
          defaultAreaSlug={defaultAreaSlug}
          onCreated={() => setShowAddForm(false)}
          onCancel={() => setShowAddForm(false)}
        />
      ) : null}

      <div className="space-y-3 rounded-lg border bg-card/50 p-3">
        <form onSubmit={submitSearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search title or body..."
              aria-label="Search notes"
              className="h-11 pl-9 pr-9"
            />
            {searchText ? (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear search"
                className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
          <Button type="submit" variant="secondary" className="h-11 shrink-0">
            Search
          </Button>
        </form>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Area
            </span>
            <Select
              items={areaOptions}
              value={areaFilter}
              onValueChange={(value) => {
                if (value) updateFilter("area", value);
              }}
            >
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All areas</SelectItem>
                <SelectItem value="general">General (no area)</SelectItem>
                {areas.map((area) => (
                  <SelectItem key={area.id} value={area.slug}>
                    {area.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Type
            </span>
            <Select
              items={typeOptions}
              value={typeFilter}
              onValueChange={(value) => {
                if (value) updateFilter("type", value);
              }}
            >
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {NOTE_TYPES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {NOTE_TYPE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Status
            </span>
            <Select
              items={statusOptions}
              value={statusFilter}
              onValueChange={(value) => {
                if (value) updateFilter("status", value);
              }}
            >
              <SelectTrigger className="h-11 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="done">Done</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              Pinned
            </span>
            <Button
              type="button"
              variant={pinnedOnly ? "default" : "outline"}
              className="h-11 w-full gap-1.5"
              onClick={togglePinnedOnly}
            >
              <Pin className="size-4" />
              {pinnedOnly ? "Pinned only" : "All notes"}
            </Button>
          </div>
        </div>
      </div>

      {notes.length === 0 ? (
        <EmptyState className="py-10">
          No notes yet — capture decisions, ideas, follow-ups, or context to
          remember across chats.
        </EmptyState>
      ) : (
        <div className="space-y-3">
          {notes.map((note) => (
            <NoteCard key={note.id} note={note} areas={areas} />
          ))}
        </div>
      )}
    </div>
  );
}
