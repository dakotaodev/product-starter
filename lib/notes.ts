import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
export const title = z.string().trim().min(1).max(100);
export async function addNote(db: SupabaseClient<Database>, value: unknown) {
  const parsed = title.safeParse(value);
  if (!parsed.success) return "Enter a title between 1 and 100 characters.";
  const { data } = await db
    .from("memberships")
    .select("organization_id")
    .single();
  if (!data) return "Ask your administrator to assign a workspace.";
  const { error } = await db
    .from("notes")
    .insert({ ...data, title: parsed.data });
  return error ? "Could not save. Try again." : "Saved.";
}
