"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus, StickyNote } from "lucide-react";

import { NoteCard } from "@/components/notes/note-card";
import { NoteForm } from "@/components/notes/note-form";
import { Button } from "@/components/ui/button";
import type { NoteRow } from "@/lib/notes";
import type { AreaRow } from "@/lib/queries";

type AreaNotesSectionProps = {
  area: AreaRow;
  areas: AreaRow[];
  notes: NoteRow[];
};

export function AreaNotesSection({
  area,
  areas,
  notes,
}: AreaNotesSectionProps) {
  const [showAdd, setShowAdd] = useState(false);

  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StickyNote className="size-4 text-muted-foreground" />
          <h2 className="text-lg font-semibold tracking-tight">
            {area.name} Notes
          </h2>
          <span className="text-xs text-muted-foreground">
            (pinned + latest 5)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11 gap-1.5"
            onClick={() => setShowAdd((prev) => !prev)}
          >
            <Plus className="size-4" />
            {showAdd ? "Close" : "Add note"}
          </Button>
          <Link
            href={`/notes?area=${encodeURIComponent(area.slug)}`}
            className="inline-flex h-11 items-center rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            All notes
          </Link>
        </div>
      </div>

      {showAdd ? (
        <NoteForm
          areas={areas}
          defaultAreaSlug={area.slug}
          onCreated={() => setShowAdd(false)}
          onCancel={() => setShowAdd(false)}
        />
      ) : null}

      {notes.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          No notes for {area.name} yet.
        </p>
      ) : (
        <div className="space-y-3">
          {notes.map((note) => (
            <NoteCard key={note.id} note={note} areas={areas} />
          ))}
        </div>
      )}
    </section>
  );
}
