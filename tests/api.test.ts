import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { Database } from "../lib/database.types";
const env = parseEnv(readFileSync(".env.development.local", "utf8"));
const url = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) throw Error("Local tests only");
async function client(email: string) {
  const db = createClient<Database>(
    url,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error } = await db.auth.signInWithPassword({
    email,
    password: "Local-only-123!",
  });
  if (error) throw error;
  return db;
}
it("isolates notes through the API", async () => {
  const a = await client("ada@example.com"),
    b = await client("lin@example.com");
  const { data: org } = await a
    .from("memberships")
    .select("organization_id")
    .single()
    .throwOnError();
  const { data: note } = await a
    .from("notes")
    .insert({ ...org!, title: "test" })
    .select()
    .single()
    .throwOnError();
  const id = note!.id;
  try {
    expect(
      (await b.from("notes").select().eq("id", id).throwOnError()).data,
    ).toEqual([]);
    expect(
      (
        await b
          .from("notes")
          .update({ title: "wrong" })
          .eq("id", id)
          .select()
          .throwOnError()
      ).data,
    ).toEqual([]);
    expect(
      (await b.from("notes").insert({ ...org!, title: "wrong" })).error?.code,
    ).toBe("42501");
    expect(
      (
        await a
          .from("notes")
          .update({ title: "ok" })
          .eq("id", id)
          .select()
          .single()
          .throwOnError()
      ).data?.title,
    ).toBe("ok");
  } finally {
    await a.from("notes").delete().eq("id", id).throwOnError();
  }
});
