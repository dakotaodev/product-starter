import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it("enforces tenant isolation for authenticated SQL", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`create role authenticated; create role anon; create role service_role;
 create schema auth; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
 grant usage on schema auth to authenticated;`);
    await pg.exec(
      readFileSync("supabase/migrations/20261220000000_workspace.sql", "utf8"),
    );
    await pg.exec(`insert into auth.users values(auth.uid());
 insert into memberships values(auth.uid(),auth.uid());
 insert into notes(organization_id,title) values(gen_random_uuid(),'hidden');
 set role authenticated;
 insert into notes(organization_id,title) values(auth.uid(),'visible');`);
    expect((await pg.query("select title from notes")).rows).toEqual([
      { title: "visible" },
    ]);
    expect(
      (await pg.query("delete from notes where title='hidden' returning id"))
        .rows,
    ).toHaveLength(0);
    await expect(
      pg.exec("update notes set organization_id=gen_random_uuid()"),
    ).rejects.toThrow(/row-level security/);
    await expect(
      pg.exec(
        "insert into notes(organization_id,title) values(gen_random_uuid(),'bad')",
      ),
    ).rejects.toThrow(/row-level security/);
  } finally {
    await pg.close();
  }
}, 30000);
