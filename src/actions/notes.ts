"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { notes } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { requireSession } from "@/lib/auth";
import {
  createNote,
  createNoteSchema,
  NoteServiceError,
  updateNote,
  updateNoteSchema,
} from "@/lib/notes";

const deleteNoteSchema = z.object({
  id: z.coerce.number().int().positive(),
});

function revalidateNotePaths() {
  revalidatePath("/notes");
  revalidatePath("/tasks");
}

export async function createNoteAction(input: unknown): Promise<ActionResult> {
  await requireSession();

  const parsed = createNoteSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid note");
  }

  try {
    await createNote(parsed.data);
    revalidateNotePaths();
    return ok();
  } catch (error) {
    if (error instanceof NoteServiceError) {
      return fail(error.message);
    }
    return fail("Could not create note");
  }
}

export async function updateNoteAction(input: unknown): Promise<ActionResult> {
  await requireSession();

  const parsed = updateNoteSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid note update");
  }

  try {
    await updateNote(parsed.data);
    revalidateNotePaths();
    return ok();
  } catch (error) {
    if (error instanceof NoteServiceError) {
      return fail(error.message);
    }
    return fail("Could not update note");
  }
}

/** Delete is allowed in UI only — never exposed in lib/notes or MCP. */
export async function deleteNoteAction(input: unknown): Promise<ActionResult> {
  await requireSession();

  const parsed = deleteNoteSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Invalid note id");
  }

  const deleted = await db
    .delete(notes)
    .where(eq(notes.id, parsed.data.id))
    .returning({ id: notes.id });

  if (deleted.length === 0) {
    return fail("Note not found");
  }

  revalidateNotePaths();
  return ok();
}
