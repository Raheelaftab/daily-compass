import { beforeEach, describe, expect, it, vi } from "vitest";

const { selectQueue, insertReturning, insertedValues } = vi.hoisted(() => ({
  selectQueue: [] as unknown[][],
  insertReturning: vi.fn(),
  insertedValues: vi.fn(),
}));

function makeSelectBuilder(rows: unknown[]) {
  const result = Promise.resolve(rows);
  const builder: Record<string, unknown> = {
    from: () => builder,
    where: () => builder,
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
      values: vi.fn((vals: unknown) => {
        insertedValues(vals);
        return { returning: insertReturning };
      }),
    })),
  },
}));

import { slugifyAreaName } from "./areas";
import {
  AreaServiceError,
  createAreaRecord,
  createAreaSchema,
} from "./area-service";

describe("slugifyAreaName", () => {
  it("converts names to lowercase hyphenated slugs", () => {
    expect(slugifyAreaName("Daily Compass")).toBe("daily-compass");
    expect(slugifyAreaName("  Money & Finance!  ")).toBe("money-finance");
    expect(slugifyAreaName("Side   Project 2026")).toBe("side-project-2026");
  });

  it("returns empty string when name has no alphanumeric characters", () => {
    expect(slugifyAreaName("!!!")).toBe("");
  });
});

describe("createAreaSchema", () => {
  it("auto-generates slug from name when omitted or empty", () => {
    expect(
      createAreaSchema.parse({ name: "Daily Compass", color: "purple" }),
    ).toEqual({
      name: "Daily Compass",
      slug: "daily-compass",
      color: "purple",
      weeklyTargetHours: null,
    });

    expect(
      createAreaSchema.parse({ name: "Money", slug: "", color: "green" }),
    ).toEqual({
      name: "Money",
      slug: "money",
      color: "green",
      weeklyTargetHours: null,
    });
  });

  it("validates custom slugs and rejects invalid characters", () => {
    expect(
      createAreaSchema.parse({
        name: "My Area",
        slug: "Custom-Slug-1",
        color: "blue",
        weeklyTargetHours: 5.5,
      }),
    ).toEqual({
      name: "My Area",
      slug: "custom-slug-1",
      color: "blue",
      weeklyTargetHours: 5.5,
    });

    expect(
      createAreaSchema.safeParse({ name: "Bad", slug: "bad_slug" }).success,
    ).toBe(false);
    expect(
      createAreaSchema.safeParse({ name: "Bad", slug: "-leading" }).success,
    ).toBe(false);
    expect(
      createAreaSchema.safeParse({ name: "Bad", slug: "double--hyphen" })
        .success,
    ).toBe(false);
    expect(createAreaSchema.safeParse({ name: "!!!" }).success).toBe(false);
  });
});

describe("createAreaRecord", () => {
  beforeEach(() => {
    selectQueue.length = 0;
    insertReturning.mockReset();
    insertedValues.mockReset();
  });

  it("throws a clear AreaServiceError when the slug already exists", async () => {
    selectQueue.push([{ id: 1 }]);
    await expect(
      createAreaRecord({ name: "Money", slug: "money", color: "green" }),
    ).rejects.toThrow(AreaServiceError);

    selectQueue.push([{ id: 1 }]);
    await expect(
      createAreaRecord({ name: "Money", color: "green" }),
    ).rejects.toThrow('Area slug "money" already exists');
  });

  it("inserts with sortOrder = max + 1 and isActive = true", async () => {
    selectQueue.push([], [{ maxOrder: 5 }]);
    insertReturning.mockResolvedValueOnce([
      {
        id: 12,
        name: "Daily Compass",
        slug: "daily-compass",
        color: "purple",
        weeklyTargetMinutes: 180,
        sortOrder: 6,
        isActive: true,
      },
    ]);

    const created = await createAreaRecord({
      name: "Daily Compass",
      color: "purple",
      weeklyTargetHours: 3,
    });

    expect(insertedValues).toHaveBeenCalledWith({
      name: "Daily Compass",
      slug: "daily-compass",
      color: "purple",
      weeklyTargetMinutes: 180,
      sortOrder: 6,
      isActive: true,
    });
    expect(created).toEqual({
      id: 12,
      name: "Daily Compass",
      slug: "daily-compass",
      color: "purple",
      weeklyTargetMinutes: 180,
      weeklyTargetHours: 3,
      sortOrder: 6,
      isActive: true,
    });
  });
});
