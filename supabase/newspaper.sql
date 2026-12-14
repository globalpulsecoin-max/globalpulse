-- Newspaper editions edited in the admin panel (Admin → Newspaper).
-- One row per day (India date). article_ids = the stories in order; the first is the lead.
-- No row for a day = the newspaper is picked automatically.
create table if not exists public.newspaper_editions (
  day          date primary key,
  article_ids  bigint[] not null default '{}',
  updated_at   timestamptz not null default now(),
  updated_by   uuid
);
alter table public.newspaper_editions enable row level security;
drop policy if exists "public read editions" on public.newspaper_editions;
create policy "public read editions" on public.newspaper_editions for select using (true);
drop policy if exists "admin write editions" on public.newspaper_editions;
create policy "admin write editions" on public.newspaper_editions for all using (public.is_admin()) with check (public.is_admin());
grant select on public.newspaper_editions to anon, authenticated;
grant insert, update, delete on public.newspaper_editions to authenticated;
