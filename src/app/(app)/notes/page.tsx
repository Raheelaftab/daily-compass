import { connection } from "next/server";
import { Suspense } from "react";

import { NotesView } from "@/components/notes/notes-view";
import {
  listNotes,
  NOTE_STATUSES,
  NOTE_TYPES,
  type NoteStatus,
  type NoteType,
} from "@/lib/notes";
import { getActiveAreas } from "@/lib/queries";

import NotesLoading from "./loading";

type NotesPageProps = {
  searchParams: Promise<{
    area?: string;
    type?: string;
    status?: string;
    pinned?: string;
    q?: string;
  }>;
};

function parseType(value: string | undefined): NoteType | "all" {
  if (value && (NOTE_TYPES as readonly string[]).includes(value)) {
    return value as NoteType;
  }
  return "all";
}

function parseStatus(value: string | undefined): NoteStatus | "all" {
  if (value && (NOTE_STATUSES as readonly string[]).includes(value)) {
    return value as NoteStatus;
  }
  return "all";
}

async function NotesPageContent({ searchParams }: NotesPageProps) {
  await connection();

  const params = await searchParams;
  const areas = await getActiveAreas();
  const validSlugs = new Set(areas.map((a) => a.slug));

  const rawArea = params.area?.trim().toLowerCase();
  const areaFilter =
    rawArea === "general"
      ? "general"
      : rawArea && validSlugs.has(rawArea)
        ? rawArea
        : "all";

  const typeFilter = parseType(params.type);
  const statusFilter = parseStatus(params.status);
  const pinnedOnly = params.pinned === "1" || params.pinned === "true";
  const searchQuery = params.q?.trim() ?? "";

  const notes = await listNotes({
    generalOnly: areaFilter === "general" ? true : undefined,
    areaSlug:
      areaFilter !== "all" && areaFilter !== "general" ? areaFilter : undefined,
    type: typeFilter === "all" ? undefined : typeFilter,
    status: statusFilter === "all" ? undefined : statusFilter,
    pinned: pinnedOnly ? true : undefined,
    search: searchQuery || undefined,
    limit: 100,
  });

  return (
    <NotesView
      notes={notes}
      areas={areas}
      areaFilter={areaFilter}
      typeFilter={typeFilter}
      statusFilter={statusFilter}
      pinnedOnly={pinnedOnly}
      searchQuery={searchQuery}
    />
  );
}

export default function NotesPage(props: NotesPageProps) {
  return (
    <Suspense fallback={<NotesLoading />}>
      <NotesPageContent {...props} />
    </Suspense>
  );
}
