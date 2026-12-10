import { describe, expect, it } from "vitest";

import {
  addNoteMcpSchema,
  createAreaMcpSchema,
  createTaskMcpSchema,
  getAreaContextMcpSchema,
  getWeekSummarySchema,
  listAreasSchema,
  listNotesMcpSchema,
  listTasksSchema,
  logTimeMcpSchema,
  setTop3Schema,
  startTimerMcpSchema,
  stopTimerMcpSchema,
  updateAreaMcpSchema,
  updateNoteMcpSchema,
  updateTaskMcpSchema,
} from "./schemas";

describe("list_areas schema", () => {
  it("accepts an empty object", () => {
    expect(listAreasSchema.safeParse({}).success).toBe(true);
  });
});

describe("list_tasks schema", () => {
  it("defaults status to open", () => {
    const parsed = listTasksSchema.parse({});
    expect(parsed.status).toBe("open");
  });

  it("accepts areaSlug, status, and dueBefore", () => {
    const parsed = listTasksSchema.parse({
      areaSlug: "rinoviy",
      status: "all",
      dueBefore: "2026-11-21",
    });
    expect(parsed).toEqual({
      areaSlug: "rinoviy",
      status: "all",
      dueBefore: "2026-11-21",
    });
  });

  it("rejects invalid status", () => {
    expect(listTasksSchema.safeParse({ status: "pending" }).success).toBe(
      false,
    );
  });

  it("rejects invalid dueBefore", () => {
    expect(
      listTasksSchema.safeParse({ dueBefore: "11/21/2026" }).success,
    ).toBe(false);
  });
});

describe("create_task schema", () => {
  it("requires title and areaSlug", () => {
    expect(createTaskMcpSchema.safeParse({}).success).toBe(false);
    expect(
      createTaskMcpSchema.safeParse({ title: "Ship MCP" }).success,
    ).toBe(false);
  });

  it("accepts a valid payload and defaults priority", () => {
    const parsed = createTaskMcpSchema.parse({
      title: "Ship MCP",
      areaSlug: "rinoviy",
    });
    expect(parsed.priority).toBe("medium");
  });

  it("rejects invalid dueDate", () => {
    expect(
      createTaskMcpSchema.safeParse({
        title: "x",
        areaSlug: "rinoviy",
        dueDate: "tomorrow",
      }).success,
    ).toBe(false);
  });

  it("accepts and normalizes recurrence", () => {
    const parsed = createTaskMcpSchema.parse({
      title: "Standup",
      areaSlug: "rinoviy",
      recurrence: "weekly:WED,MON",
    });
    expect(parsed.recurrence).toBe("weekly:MON,WED");
  });

  it("rejects invalid recurrence", () => {
    expect(
      createTaskMcpSchema.safeParse({
        title: "x",
        areaSlug: "rinoviy",
        recurrence: "yearly",
      }).success,
    ).toBe(false);
  });
});

describe("update_task schema", () => {
  it("requires id and at least one field", () => {
    expect(updateTaskMcpSchema.safeParse({ id: 1 }).success).toBe(false);
  });

  it("accepts partial updates", () => {
    const parsed = updateTaskMcpSchema.parse({
      id: 3,
      status: "done",
      dueDate: null,
    });
    expect(parsed.status).toBe("done");
    expect(parsed.dueDate).toBeNull();
  });

  it("rejects invalid status", () => {
    expect(
      updateTaskMcpSchema.safeParse({ id: 1, status: "finished" }).success,
    ).toBe(false);
  });

  it("accepts clearing recurrence", () => {
    const parsed = updateTaskMcpSchema.parse({
      id: 3,
      recurrence: null,
    });
    expect(parsed.recurrence).toBeNull();
  });
});

describe("set_top3 schema", () => {
  it("requires taskId", () => {
    expect(setTop3Schema.safeParse({}).success).toBe(false);
  });

  it("accepts taskId without date", () => {
    expect(setTop3Schema.parse({ taskId: 9 })).toEqual({ taskId: 9 });
  });

  it("rejects invalid date", () => {
    expect(
      setTop3Schema.safeParse({ taskId: 1, date: "2026/11/21" }).success,
    ).toBe(false);
  });
});

describe("log_time schema", () => {
  it("requires areaSlug and minutes", () => {
    expect(logTimeMcpSchema.safeParse({ minutes: 30 }).success).toBe(false);
    expect(
      logTimeMcpSchema.safeParse({ areaSlug: "rinoviy" }).success,
    ).toBe(false);
  });

  it("rejects minutes outside 1–720", () => {
    expect(
      logTimeMcpSchema.safeParse({ areaSlug: "rinoviy", minutes: 0 }).success,
    ).toBe(false);
    expect(
      logTimeMcpSchema.safeParse({ areaSlug: "rinoviy", minutes: 721 }).success,
    ).toBe(false);
  });

  it("accepts a full valid payload", () => {
    const parsed = logTimeMcpSchema.parse({
      areaSlug: "rinoviy",
      minutes: 45,
      note: "standup",
      date: "2026-11-21",
      taskId: 12,
    });
    expect(parsed.minutes).toBe(45);
    expect(parsed.taskId).toBe(12);
  });
});

describe("get_week_summary schema", () => {
  it("accepts an empty object", () => {
    expect(getWeekSummarySchema.safeParse({}).success).toBe(true);
  });

  it("accepts weekStart", () => {
    expect(
      getWeekSummarySchema.parse({ weekStart: "2026-11-17" }).weekStart,
    ).toBe("2026-11-17");
  });

  it("rejects invalid weekStart", () => {
    expect(
      getWeekSummarySchema.safeParse({ weekStart: "not-a-date" }).success,
    ).toBe(false);
  });
});

describe("update_area schema", () => {
  it("requires slug and at least one field", () => {
    expect(updateAreaMcpSchema.safeParse({}).success).toBe(false);
    expect(updateAreaMcpSchema.safeParse({ slug: "personal" }).success).toBe(
      false,
    );
  });

  it("accepts weeklyTargetHours as a number", () => {
    const parsed = updateAreaMcpSchema.parse({
      slug: "personal",
      weeklyTargetHours: 2.5,
    });
    expect(parsed.weeklyTargetHours).toBe(2.5);
  });

  it("clears weeklyTargetHours when null or empty string", () => {
    expect(
      updateAreaMcpSchema.parse({
        slug: "personal",
        weeklyTargetHours: null,
      }).weeklyTargetHours,
    ).toBeNull();
    expect(
      updateAreaMcpSchema.parse({
        slug: "personal",
        weeklyTargetHours: "",
      }).weeklyTargetHours,
    ).toBeNull();
  });

  it("accepts name, color, and isActive", () => {
    const parsed = updateAreaMcpSchema.parse({
      slug: "personal",
      name: "Personal",
      color: "gray",
      isActive: true,
    });
    expect(parsed.color).toBe("gray");
    expect(parsed.isActive).toBe(true);
  });

  it("rejects invalid color", () => {
    expect(
      updateAreaMcpSchema.safeParse({
        slug: "personal",
        color: "pink",
      }).success,
    ).toBe(false);
  });
});

describe("start_timer schema", () => {
  it("requires areaSlug or taskId", () => {
    expect(startTimerMcpSchema.safeParse({}).success).toBe(false);
  });

  it("accepts areaSlug alone", () => {
    expect(
      startTimerMcpSchema.parse({ areaSlug: "rinoviy" }).areaSlug,
    ).toBe("rinoviy");
  });

  it("accepts taskId alone", () => {
    expect(startTimerMcpSchema.parse({ taskId: 12 }).taskId).toBe(12);
  });
});

describe("stop_timer schema", () => {
  it("accepts an empty object", () => {
    expect(stopTimerMcpSchema.safeParse({}).success).toBe(true);
  });

  it("accepts minutes override", () => {
    expect(stopTimerMcpSchema.parse({ minutes: 90 }).minutes).toBe(90);
  });

  it("rejects out-of-range minutes", () => {
    expect(stopTimerMcpSchema.safeParse({ minutes: 0 }).success).toBe(false);
    expect(stopTimerMcpSchema.safeParse({ minutes: 721 }).success).toBe(false);
  });
});

describe("add_note schema", () => {
  it("requires title and body and applies defaults", () => {
    expect(addNoteMcpSchema.safeParse({}).success).toBe(false);
    expect(addNoteMcpSchema.safeParse({ title: "Only title" }).success).toBe(
      false,
    );
    const parsed = addNoteMcpSchema.parse({
      title: "Architecture",
      body: "Use Drizzle",
      areaSlug: "Rinoviy",
    });
    expect(parsed).toEqual({
      title: "Architecture",
      body: "Use Drizzle",
      areaSlug: "rinoviy",
      type: "context",
      pinned: false,
    });
  });

  it("rejects invalid type", () => {
    expect(
      addNoteMcpSchema.safeParse({
        title: "x",
        body: "y",
        type: "memo",
      }).success,
    ).toBe(false);
  });
});

describe("list_notes schema", () => {
  it("accepts empty object with default limit 50", () => {
    expect(listNotesMcpSchema.parse({})).toEqual({
      areaSlug: undefined,
      type: undefined,
      status: undefined,
      pinned: undefined,
      search: undefined,
      limit: 50,
    });
  });

  it("accepts filters and enforces limit <= 100", () => {
    const parsed = listNotesMcpSchema.parse({
      areaSlug: "work",
      type: "follow_up",
      status: "open",
      pinned: true,
      search: "invoice",
      limit: 25,
    });
    expect(parsed).toMatchObject({
      areaSlug: "work",
      type: "follow_up",
      status: "open",
      pinned: true,
      search: "invoice",
      limit: 25,
    });
    expect(listNotesMcpSchema.safeParse({ limit: 101 }).success).toBe(false);
  });
});

describe("update_note schema", () => {
  it("requires id and at least one field", () => {
    expect(updateNoteMcpSchema.safeParse({ id: 1 }).success).toBe(false);
    expect(
      updateNoteMcpSchema.parse({ id: "4", pinned: true, areaSlug: null }),
    ).toEqual({
      id: 4,
      pinned: true,
      areaSlug: null,
    });
  });
});

describe("get_area_context schema", () => {
  it("requires non-empty areaSlug", () => {
    expect(getAreaContextMcpSchema.safeParse({}).success).toBe(false);
    expect(
      getAreaContextMcpSchema.safeParse({ areaSlug: "   " }).success,
    ).toBe(false);
    expect(getAreaContextMcpSchema.parse({ areaSlug: "rinoviy" })).toEqual({
      areaSlug: "rinoviy",
    });
  });
});

describe("create_area schema", () => {
  it("auto-generates slug and defaults color", () => {
    expect(createAreaMcpSchema.parse({ name: "Money" })).toEqual({
      name: "Money",
      slug: "money",
      color: "blue",
      weeklyTargetHours: null,
    });
  });

  it("rejects invalid slug or color", () => {
    expect(
      createAreaMcpSchema.safeParse({ name: "Money", slug: "bad slug" })
        .success,
    ).toBe(false);
    expect(
      createAreaMcpSchema.safeParse({ name: "Money", color: "pink" }).success,
    ).toBe(false);
  });
});
