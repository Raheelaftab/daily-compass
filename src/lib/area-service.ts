import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { areas } from "@/db/schema";
import {
  AREA_COLOR_OPTIONS,
  AREA_SLUG_REGEX,
  slugifyAreaName,
  type AreaColorName,
} from "@/lib/areas";
import { minutesToHours } from "@/lib/dates";

export class AreaServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AreaServiceError";
  }
}

export const createAreaSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(60),
    slug: z
      .union([z.null(), z.literal(""), z.string().trim().max(60)])
      .optional(),
    color: z.enum(AREA_COLOR_OPTIONS).default("blue"),
    weeklyTargetHours: z
      .union([z.null(), z.literal(""), z.coerce.number().min(0).max(168)])
      .optional()
      .transform((value) => {
        if (value === undefined || value === null || value === "") return null;
        return value;
      }),
  })
  .transform((data, ctx) => {
    const rawSlug =
      data.slug == null || data.slug === ""
        ? slugifyAreaName(data.name)
        : data.slug.toLowerCase();

    if (!rawSlug || !AREA_SLUG_REGEX.test(rawSlug)) {
      ctx.addIssue({
        code: "custom",
        path: ["slug"],
        message:
          "Slug must use lowercase letters, numbers, and hyphens (e.g. daily-compass)",
      });
      return z.NEVER;
    }

    return {
      name: data.name,
      slug: rawSlug,
      color: data.color as AreaColorName,
      weeklyTargetHours: data.weeklyTargetHours,
    };
  });

export type CreateAreaInput = z.input<typeof createAreaSchema>;

export type CreatedArea = {
  id: number;
  name: string;
  slug: string;
  color: string;
  weeklyTargetHours: number | null;
  weeklyTargetMinutes: number | null;
  sortOrder: number;
  isActive: boolean;
};

export async function createAreaRecord(
  rawInput: CreateAreaInput,
): Promise<CreatedArea> {
  const parsed = createAreaSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AreaServiceError(
      parsed.error.issues[0]?.message ?? "Invalid area",
    );
  }

  const { name, slug, color, weeklyTargetHours } = parsed.data;

  const [existing] = await db
    .select({ id: areas.id })
    .from(areas)
    .where(eq(areas.slug, slug))
    .limit(1);

  if (existing) {
    throw new AreaServiceError(`Area slug "${slug}" already exists`);
  }

  const [maxRow] = await db
    .select({
      maxOrder: sql<number | null>`max(${areas.sortOrder})`,
    })
    .from(areas);

  const sortOrder = (maxRow?.maxOrder ?? -1) + 1;
  const weeklyTargetMinutes =
    weeklyTargetHours == null ? null : Math.round(weeklyTargetHours * 60);

  const [created] = await db
    .insert(areas)
    .values({
      name,
      slug,
      color,
      weeklyTargetMinutes,
      sortOrder,
      isActive: true,
    })
    .returning({
      id: areas.id,
      name: areas.name,
      slug: areas.slug,
      color: areas.color,
      weeklyTargetMinutes: areas.weeklyTargetMinutes,
      sortOrder: areas.sortOrder,
      isActive: areas.isActive,
    });

  return {
    ...created,
    weeklyTargetHours:
      created.weeklyTargetMinutes != null
        ? minutesToHours(created.weeklyTargetMinutes)
        : null,
  };
}
