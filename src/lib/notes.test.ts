import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectQueue, insertReturning, updateWhere, getTasksMock } = vi.hoisted(
  () => ({
    selectQueue: [] as unknown[][],
    insertReturning: vi.fn(),
    updateWhere: vi.fn(),
    getTasksMock: vi.fn(),
  }),
);

function makeSelectBuilder(rows: unknown[]) {
  const result = Promise.resolve(rows);
  const builder: Record<string, unknown> = {
    from: () => builder,
    leftJoin: () => builder,
    where: () => builder,
    orderBy: () => builder,
    limit: () => result,
    then: result.then.bind(result),
    catch: result.catch.bind(result),
    finally: result.finally.bind(result),
  };
  return builder;
}

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(() => {
      const next = selectQueue.shift() ?? [];
      return makeSelectBuilder(next);
    }),
    insert: vi.fn(() => ({
      values: vi.fn(() => ({
        returning: insertReturning,
      })),
    })),
    update: vi.fn(() => ({
      set: vi.fn(() => ({
        where: updateWhere,
      })),
    })),
  },
}));

vi.mock("@/lib/queries", () => ({
  getTasks: getTasksMock,
}));

import * as notesService from "./notes";
import {
  createNote,
  createNoteSchema,
  escapeLikePattern,
  formatNoteRow,
  getAreaContext,
  listNotes,
  listNotesSchema,
  mergePinnedAndLatest,
  NoteServiceError,
  type NoteStatus,
  type NoteType,
  updateNote,
  updateNoteSchema,
} from "./notes";

const SAMPLE_AREA = {
  id: 3,
  name: "Rinoviy",
  slug: "rinoviy",
  color: "purple",
  weeklyTargetMinutes: 600,
  isActive: true,
};

type RawNoteFixture = {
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
  createdAt: Date;
  updatedAt: Date;
};

function makeRawNote(overrides: Partial<RawNoteFixture> = {}): RawNoteFixture {
  return {
    id: 10,
    areaId: 3,
    areaSlug: "rinoviy",
    areaName: "Rinoviy",
    areaColor: "purple",
    title: "Use Drizzle + Neon",
    body: "Keep migrations in drizzle/.",
    type: "decision",
    status: "open",
    pinned: true,
    createdAt: new Date("2026-12-09T15:00:00.000Z"),
    updatedAt: new Date("2026-12-09T15:00:00.000Z"),
    ...overrides,
  };
}

describe("notes service contracts", () => {
  beforeEach(() => {
    selectQueue.length = 0;
    insertReturning.mockReset();
    updateWhere.mockReset();
    getTasksMock.mockReset();
  });

  it("does not expose a delete function in lib/notes", () => {
    expect("deleteNote" in notesService).toBe(false);
  });

  it("escapes LIKE wildcards for search", () => {
    expect(escapeLikePattern("100%_done\\now")).toBe("100\\%\\_done\\\\now");
  });

  it("merges pinned + latest without duplicates", () => {
    const pinned = [formatNoteRow(makeRawNote({ id: 1, pinned: true }))];
    const latest = [
      formatNoteRow(makeRawNote({ id: 1, pinned: true })),
      formatNoteRow(makeRawNote({ id: 2, pinned: false })),
      formatNoteRow(makeRawNote({ id: 3, pinned: false })),
    ];
    const merged = mergePinnedAndLatest(pinned, latest, 1);
    expect(merged.map((n) => n.id)).toEqual([1, 2]);
  });

  describe("Zod validation", () => {
    it("defaults type to context and pinned to false on create", () => {
      const parsed = createNoteSchema.parse({
        title: "  Pricing decision  ",
        body: "  Start at $29/mo  ",
      });
      expect(parsed).toEqual({
        title: "Pricing decision",
        body: "Start at $29/mo",
        areaSlug: null,
        type: "context",
        pinned: false,
      });
    });

    it("rejects empty title or body on create", () => {
      expect(createNoteSchema.safeParse({ title: "", body: "x" }).success).toBe(
        false,
      );
      expect(
        createNoteSchema.safeParse({ title: "x", body: "   " }).success,
      ).toBe(false);
    });

    it("clamps/validates limit <= 100 on list", () => {
      expect(listNotesSchema.parse({}).limit).toBe(50);
      expect(listNotesSchema.parse({ limit: 100 }).limit).toBe(100);
      expect(listNotesSchema.safeParse({ limit: 101 }).success).toBe(false);
      expect(listNotesSchema.safeParse({ limit: 0 }).success).toBe(false);
    });

    it("requires at least one updatable field on update", () => {
      expect(updateNoteSchema.safeParse({ id: 5 }).success).toBe(false);
      expect(
        updateNoteSchema.parse({ id: "5", status: "done", areaSlug: "" }),
      ).toEqual({
        id: 5,
        status: "done",
        areaSlug: null,
      });
    });
  });

  describe("CRUD and filters", () => {
    it("creates a note linked to an areaSlug", async () => {
      selectQueue.push([SAMPLE_AREA], [makeRawNote({ id: 42 })]);
      insertReturning.mockResolvedValueOnce([{ id: 42 }]);

      const created = await createNote({
        title: "Use Drizzle + Neon",
        body: "Keep migrations in drizzle/.",
        areaSlug: "rinoviy",
        type: "decision",
        pinned: true,
      });

      expect(created.id).toBe(42);
      expect(created.areaSlug).toBe("rinoviy");
      expect(created.type).toBe("decision");
      expect(created.pinned).toBe(true);
      expect(created.createdAt).toBe("2026-12-09T15:00:00.000Z");
    });

    it("creates a general note when areaSlug is omitted", async () => {
      selectQueue.push([
        makeRawNote({
          id: 43,
          areaId: null,
          areaSlug: null,
          areaName: null,
          areaColor: null,
          type: "context",
          pinned: false,
        }),
      ]);
      insertReturning.mockResolvedValueOnce([{ id: 43 }]);

      const created = await createNote({
        title: "General thought",
        body: "Applies across all areas",
      });

      expect(created.areaId).toBeNull();
      expect(created.areaSlug).toBeNull();
      expect(created.type).toBe("context");
    });

    it("throws NoteServiceError when areaSlug does not exist", async () => {
      selectQueue.push([]);
      await expect(
        createNote({ title: "Hi", body: "Body", areaSlug: "missing" }),
      ).rejects.toThrow(NoteServiceError);
    });

    it("lists notes with filters (areaSlug, type, status, pinned, search, limit)", async () => {
      selectQueue.push(
        [SAMPLE_AREA],
        [
          makeRawNote({ id: 11, pinned: true, title: "Pinned decision" }),
          makeRawNote({ id: 10, pinned: false, title: "Newer context" }),
        ],
      );

      const rows = await listNotes({
        areaSlug: "rinoviy",
        type: "decision",
        status: "open",
        pinned: true,
        search: "decision",
        limit: 20,
      });

      expect(rows).toHaveLength(2);
      expect(rows[0]?.id).toBe(11);
      expect(rows[0]?.pinned).toBe(true);
    });

    it("updates a note and returns the updated row", async () => {
      selectQueue.push(
        [{ id: 10 }],
        [makeRawNote({ id: 10, status: "done", pinned: false })],
      );
      updateWhere.mockResolvedValueOnce(undefined);

      const updated = await updateNote({
        id: 10,
        status: "done",
        pinned: false,
      });

      expect(updated.status).toBe("done");
      expect(updated.pinned).toBe(false);
    });

    it("throws NoteServiceError when updating a missing note", async () => {
      selectQueue.push([]);
      await expect(updateNote({ id: 999, status: "done" })).rejects.toThrow(
        "Note #999 not found",
      );
    });
  });

  describe("getAreaContext", () => {
    it("returns area info + openTasks + pinnedNotes + recentNotes", async () => {
      selectQueue.push(
        [SAMPLE_AREA],
        [makeRawNote({ id: 1, pinned: true, title: "Pinned" })],
        [
          makeRawNote({ id: 2, pinned: false, title: "Recent 1" }),
          makeRawNote({ id: 1, pinned: true, title: "Pinned" }),
        ],
      );
      getTasksMock.mockResolvedValueOnce([
        {
          id: 7,
          title: "Ship notes feature",
          status: "in_progress",
          priority: "high",
          dueDate: "2026-12-10",
          top3For: "2026-12-09",
          notes: "Include MCP tools",
          areaId: 3,
          areaName: "Rinoviy",
          areaColor: "purple",
          completedAt: null,
          createdAt: new Date("2026-12-09T10:00:00.000Z"),
          recurrence: null,
        },
      ]);

      const ctx = await getAreaContext("rinoviy");

      expect(ctx.area).toEqual({
        id: 3,
        name: "Rinoviy",
        slug: "rinoviy",
        color: "purple",
        weeklyTargetHours: 10,
        weeklyTargetMinutes: 600,
        isActive: true,
      });
      expect(ctx.openTasks).toEqual([
        {
          id: 7,
          title: "Ship notes feature",
          status: "in_progress",
          priority: "high",
          dueDate: "2026-12-10",
          top3For: "2026-12-09",
          notes: "Include MCP tools",
        },
      ]);
      expect(ctx.pinnedNotes).toHaveLength(1);
      expect(ctx.pinnedNotes[0]?.id).toBe(1);
      expect(ctx.recentNotes).toHaveLength(2);
      expect(ctx.recentNotes.map((n) => n.id)).toEqual([2, 1]);
    });

    it("throws NoteServiceError for unknown areaSlug", async () => {
      selectQueue.push([]);
      await expect(getAreaContext("unknown")).rejects.toThrow(
        'Area not found for slug "unknown"',
      );
    });
  });
});
