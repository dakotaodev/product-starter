create table public.memberships (
  user_id uuid primary key references auth.users on delete cascade,
  organization_id uuid not null
);
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  created_at timestamptz not null default now()
);
create index notes_feed on public.notes (organization_id, created_at desc);
alter table public.memberships enable row level security;
alter table public.notes enable row level security;
revoke all on public.memberships, public.notes from anon, authenticated;
grant select on public.memberships to authenticated;
grant select, insert, update, delete on public.notes to authenticated;
grant all on public.memberships, public.notes to service_role;
create policy own_membership on public.memberships for select to authenticated
  using (user_id = (select auth.uid()));
create policy organization_notes on public.notes for all to authenticated
  using (organization_id = (select organization_id from public.memberships where user_id = (select auth.uid())))
  with check (organization_id = (select organization_id from public.memberships where user_id = (select auth.uid())));
