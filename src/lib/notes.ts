import {
  and,
  desc,
  eq,
  ilike,
  isNull,
  or,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { areas, notes } from "@/db/schema";
import { minutesToHours } from "@/lib/dates";
import { getTasks } from "@/lib/queries";

export const NOTE_TYPES = ["decision", "idea", "follow_up", "context"] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const NOTE_STATUSES = ["open", "done"] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

export const NOTE_TYPE_LABELS: Record<NoteType, string> = {
  decision: "Decision",
  idea: "Idea",
  follow_up: "Follow-up",
  context: "Context",
};

export const noteTypeSchema = z.enum(NOTE_TYPES);
export const noteStatusSchema = z.enum(NOTE_STATUSES);

const optionalNullableAreaSlug = z
  .union([z.null(), z.literal(""), z.string().trim().min(1).max(60)])
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value === "") return null;
    return value.toLowerCase();
  });

const optionalFilterAreaSlug = z
  .union([z.null(), z.literal(""), z.string().trim().min(1).max(60)])
  .optional()
  .transform((value) => {
    if (value === undefined || value === null || value === "") return undefined;
    return value.toLowerCase();
  });

const optionalSearch = z
  .union([z.literal(""), z.string().trim().max(200)])
  .optional()
  .transform((value) => (value === "" || value == null ? undefined : value));

export const createNoteSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  body: z.string().trim().min(1, "Body is required").max(20_000),
  areaSlug: optionalNullableAreaSlug.transform((v) => (v === undefined ? null : v)),
  type: noteTypeSchema.default("context"),
  pinned: z.boolean().default(false),
});

export const listNotesSchema = z.object({
  areaSlug: optionalFilterAreaSlug,
  generalOnly: z.boolean().optional(),
  type: noteTypeSchema.optional(),
  status: noteStatusSchema.optional(),
  pinned: z.boolean().optional(),
  search: optionalSearch,
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const updateNoteSchema = z
  .object({
    id: z.coerce.number().int().positive(),
    title: z.string().trim().min(1, "Title is required").max(200).optional(),
    body: z.string().trim().min(1, "Body is required").max(20_000).optional(),
    type: noteTypeSchema.optional(),
    status: noteStatusSchema.optional(),
    pinned: z.boolean().optional(),
    areaSlug: optionalNullableAreaSlug,
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.body !== undefined ||
      data.type !== undefined ||
      data.status !== undefined ||
      data.pinned !== undefined ||
      data.areaSlug !== undefined,
    { message: "Provide at least one field to update" },
  );

export type CreateNoteInput = z.input<typeof createNoteSchema>;
export type ListNotesInput = z.input<typeof listNotesSchema>;
export type UpdateNoteInput = z.input<typeof updateNoteSchema>;

export type NoteRow = {
  id: number;
  areaId: number | null;
  areaSlug: string | null;
  areaName: string | null;
  areaColor: string | null;
  title: string;
  body: string;
  type: NoteType;
  status: NoteStatus;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AreaContextTask = {
  id: number;
  title: string;
  status: "todo" | "in_progress" | "done";
  priority: "high" | "medium" | "low";
  dueDate: string | null;
  top3For: string | null;
  notes: string | null;
};

export type AreaContextResult = {
  area: {
    id: number;
    name: string;
    slug: string;
    color: string;
    weeklyTargetHours: number | null;
    weeklyTargetMinutes: number | null;
    isActive: boolean;
  };
  openTasks: AreaContextTask[];
  pinnedNotes: NoteRow[];
  recentNotes: NoteRow[];
};

export class NoteServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NoteServiceError";
  }
}

type RawJoinedNote = {
  id: number;
  areaId: number | null;
  areaSlug: string | null;
  areaName: string | null;
  areaColor: string | null;
  title: string;
  body: string;
  type: NoteType;
  status: NoteStatus;
  pinned: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
};

export function formatNoteRow(row: RawJoinedNote): NoteRow {
  return {
    id: row.id,
    areaId: row.areaId,
    areaSlug: row.areaSlug,
    areaName: row.areaName,
    areaColor: row.areaColor,
    title: row.title,
    body: row.body,
    type: row.type,
    status: row.status,
    pinned: row.pinned,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt),
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : String(row.updatedAt),
  };
}

/** Escape LIKE wildcards so user search text matches literally. */
export function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Combine pinned notes + latest non-pinned notes without duplicates. */
export function mergePinnedAndLatest(
  pinnedNotes: NoteRow[],
  latestNotes: NoteRow[],
  latestLimit: number,
): NoteRow[] {
  const seen = new Set<number>();
  const combined: NoteRow[] = [];
  for (const note of pinnedNotes) {
    if (!seen.has(note.id)) {
      seen.add(note.id);
      combined.push(note);
    }
  }
  let added = 0;
  for (const note of latestNotes) {
    if (added >= latestLimit) break;
    if (!seen.has(note.id)) {
      seen.add(note.id);
      combined.push(note);
      added += 1;
    }
  }
  return combined;
}

const noteSelectFields = {
  id: notes.id,
  areaId: notes.areaId,
  areaSlug: areas.slug,
  areaName: areas.name,
  areaColor: areas.color,
  title: notes.title,
  body: notes.body,
  type: notes.type,
  status: notes.status,
  pinned: notes.pinned,
  createdAt: notes.createdAt,
  updatedAt: notes.updatedAt,
};

async function resolveAreaBySlug(slug: string) {
  const [area] = await db
    .select({
      id: areas.id,
      name: areas.name,
      slug: areas.slug,
      color: areas.color,
      weeklyTargetMinutes: areas.weeklyTargetMinutes,
      isActive: areas.isActive,
    })
    .from(areas)
    .where(eq(areas.slug, slug))
    .limit(1);

  if (!area) {
    throw new NoteServiceError(`Area not found for slug "${slug}"`);
  }
  return area;
}

async function getNoteById(id: number): Promise<NoteRow | null> {
  const [row] = await db
    .select(noteSelectFields)
    .from(notes)
    .leftJoin(areas, eq(notes.areaId, areas.id))
    .where(eq(notes.id, id))
    .limit(1);

  return row ? formatNoteRow(row) : null;
}

export async function createNote(rawInput: CreateNoteInput): Promise<NoteRow> {
  const parsed = createNoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new NoteServiceError(
      parsed.error.issues[0]?.message ?? "Invalid note input",
    );
  }

  const data = parsed.data;
  let areaId: number | null = null;
  if (data.areaSlug) {
    const area = await resolveAreaBySlug(data.areaSlug);
    areaId = area.id;
  }

  const [inserted] = await db
    .insert(notes)
    .values({
      areaId,
      title: data.title,
      body: data.body,
      type: data.type,
      status: "open",
      pinned: data.pinned,
    })
    .returning({ id: notes.id });

  const created = await getNoteById(inserted.id);
  if (!created) {
    throw new NoteServiceError("Failed to load created note");
  }
  return created;
}

export async function listNotes(
  rawInput: ListNotesInput = {},
): Promise<NoteRow[]> {
  const parsed = listNotesSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new NoteServiceError(
      parsed.error.issues[0]?.message ?? "Invalid list_notes filter",
    );
  }

  const filter = parsed.data;
  const conditions: SQL[] = [];

  if (filter.generalOnly) {
    conditions.push(isNull(notes.areaId));
  } else if (filter.areaSlug) {
    const area = await resolveAreaBySlug(filter.areaSlug);
    conditions.push(eq(notes.areaId, area.id));
  }

  if (filter.type) {
    conditions.push(eq(notes.type, filter.type));
  }

  if (filter.status) {
    conditions.push(eq(notes.status, filter.status));
  }

  if (filter.pinned !== undefined) {
    conditions.push(eq(notes.pinned, filter.pinned));
  }

  if (filter.search) {
    const pattern = `%${escapeLikePattern(filter.search)}%`;
    const clause = or(ilike(notes.title, pattern), ilike(notes.body, pattern));
    if (clause) conditions.push(clause);
  }

  const rows = await db
    .select(noteSelectFields)
    .from(notes)
    .leftJoin(areas, eq(notes.areaId, areas.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(notes.pinned), desc(notes.createdAt), desc(notes.id))
    .limit(filter.limit);

  return rows.map(formatNoteRow);
}

export async function updateNote(rawInput: UpdateNoteInput): Promise<NoteRow> {
  const parsed = updateNoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new NoteServiceError(
      parsed.error.issues[0]?.message ?? "Invalid note update",
    );
  }

  const data = parsed.data;
  const [existing] = await db
    .select({ id: notes.id })
    .from(notes)
    .where(eq(notes.id, data.id))
    .limit(1);

  if (!existing) {
    throw new NoteServiceError(`Note #${data.id} not found`);
  }

  const patch: {
    title?: string;
    body?: string;
    type?: NoteType;
    status?: NoteStatus;
    pinned?: boolean;
    areaId?: number | null;
    updatedAt: Date;
  } = {
    updatedAt: new Date(),
  };

  if (data.title !== undefined) patch.title = data.title;
  if (data.body !== undefined) patch.body = data.body;
  if (data.type !== undefined) patch.type = data.type;
  if (data.status !== undefined) patch.status = data.status;
  if (data.pinned !== undefined) patch.pinned = data.pinned;
  if (data.areaSlug !== undefined) {
    if (data.areaSlug === null) {
      patch.areaId = null;
    } else {
      const area = await resolveAreaBySlug(data.areaSlug);
      patch.areaId = area.id;
    }
  }

  await db.update(notes).set(patch).where(eq(notes.id, data.id));

  const updated = await getNoteById(data.id);
  if (!updated) {
    throw new NoteServiceError(`Note #${data.id} not found`);
  }
  return updated;
}

/**
 * One-call area context for Claude at the start of a chat:
 * area info + open tasks + pinned notes + last 15 notes.
 */
export async function getAreaContext(
  areaSlug: string,
): Promise<AreaContextResult> {
  const slug = areaSlug.trim().toLowerCase();
  if (!slug) {
    throw new NoteServiceError("Area slug is required");
  }

  const area = await resolveAreaBySlug(slug);

  const [openTasksRaw, pinnedRows, recentRows] = await Promise.all([
    getTasks({ areaId: area.id, status: "open" }),
    db
      .select(noteSelectFields)
      .from(notes)
      .leftJoin(areas, eq(notes.areaId, areas.id))
      .where(and(eq(notes.areaId, area.id), eq(notes.pinned, true)))
      .orderBy(desc(notes.createdAt), desc(notes.id)),
    db
      .select(noteSelectFields)
      .from(notes)
      .leftJoin(areas, eq(notes.areaId, areas.id))
      .where(eq(notes.areaId, area.id))
      .orderBy(desc(notes.createdAt), desc(notes.id))
      .limit(15),
  ]);

  return {
    area: {
      id: area.id,
      name: area.name,
      slug: area.slug,
      color: area.color,
      weeklyTargetHours:
        area.weeklyTargetMinutes != null
          ? minutesToHours(area.weeklyTargetMinutes)
          : null,
      weeklyTargetMinutes: area.weeklyTargetMinutes,
      isActive: area.isActive,
    },
    openTasks: openTasksRaw.map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate,
      top3For: task.top3For,
      notes: task.notes,
    })),
    pinnedNotes: pinnedRows.map(formatNoteRow),
    recentNotes: recentRows.map(formatNoteRow),
  };
}

/** Pinned notes + latest 5 non-pinned notes for an area's UI section. */
export async function getAreaNotesForSection(
  areaId: number,
  latestLimit = 5,
): Promise<NoteRow[]> {
  const [pinnedRows, latestRows] = await Promise.all([
    db
      .select(noteSelectFields)
      .from(notes)
      .leftJoin(areas, eq(notes.areaId, areas.id))
      .where(and(eq(notes.areaId, areaId), eq(notes.pinned, true)))
      .orderBy(desc(notes.createdAt), desc(notes.id)),
    db
      .select(noteSelectFields)
      .from(notes)
      .leftJoin(areas, eq(notes.areaId, areas.id))
      .where(and(eq(notes.areaId, areaId), eq(notes.pinned, false)))
      .orderBy(desc(notes.createdAt), desc(notes.id))
      .limit(latestLimit),
  ]);

  return mergePinnedAndLatest(
    pinnedRows.map(formatNoteRow),
    latestRows.map(formatNoteRow),
    latestLimit,
  );
}
