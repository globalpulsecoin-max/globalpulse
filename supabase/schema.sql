-- GlobalPulse database schema for Supabase (PostgreSQL)
-- Run this whole file once in Supabase → SQL Editor → New query → Run.

-- ── Categories ──────────────────────────────────────────────
create table if not exists public.categories (
  id          serial primary key,
  name        text not null unique,
  slug        text not null unique,
  description text,
  color       text default '#007bff',
  sort_order  int  default 0,
  created_at  timestamptz default now()
);

-- ── Articles ────────────────────────────────────────────────
create table if not exists public.articles (
  id            bigserial primary key,
  title         text not null,
  slug          text not null unique,
  excerpt       text,
  content       text,                       -- HTML (<p>…</p>)
  cover_image   text,                       -- image URL (source image or Supabase Storage)
  status        text not null default 'draft'
                check (status in ('draft','published','scheduled')),
  category_id   int references public.categories(id) on delete set null,
  author_id     uuid references auth.users(id) on delete set null,
  is_featured   boolean default false,
  is_breaking   boolean default false,
  source_name   text,                       -- e.g. "BBC News"
  source_url    text unique,                -- original link (used to skip duplicates)
  published_at  timestamptz,
  scheduled_at  timestamptz,
  view_count    int default 0,
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

create index if not exists articles_status_pub_idx on public.articles (status, published_at desc);
create index if not exists articles_category_idx   on public.articles (category_id, published_at desc);

-- ── Tags ────────────────────────────────────────────────────
create table if not exists public.tags (
  id   serial primary key,
  name text not null unique,
  slug text not null unique
);
create table if not exists public.article_tags (
  article_id bigint references public.articles(id) on delete cascade,
  tag_id     int    references public.tags(id)     on delete cascade,
  primary key (article_id, tag_id)
);

-- ── Admins (who may use the admin panel) ────────────────────
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Keep updated_at fresh
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists articles_touch on public.articles;
create trigger articles_touch before update on public.articles
  for each row execute function public.touch_updated_at();

-- Count a view (callable by anyone, only increments)
create or replace function public.increment_view(p_slug text) returns void
language sql security definer set search_path = public as $$
  update public.articles set view_count = view_count + 1 where slug = p_slug;
$$;

-- ── Row Level Security ──────────────────────────────────────
alter table public.categories   enable row level security;
alter table public.articles     enable row level security;
alter table public.tags         enable row level security;
alter table public.article_tags enable row level security;
alter table public.admins       enable row level security;

-- Public can read categories/tags
drop policy if exists "public read categories" on public.categories;
create policy "public read categories" on public.categories for select using (true);
drop policy if exists "public read tags" on public.tags;
create policy "public read tags" on public.tags for select using (true);
drop policy if exists "public read article_tags" on public.article_tags;
create policy "public read article_tags" on public.article_tags for select using (true);

-- Public can read live articles (published, or scheduled whose time has come)
drop policy if exists "public read live articles" on public.articles;
create policy "public read live articles" on public.articles for select using (
  (status = 'published' and (published_at is null or published_at <= now()))
  or (status = 'scheduled' and scheduled_at <= now())
);

-- Admins can do everything
drop policy if exists "admin all articles" on public.articles;
create policy "admin all articles" on public.articles for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin all categories" on public.categories;
create policy "admin all categories" on public.categories for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin all tags" on public.tags;
create policy "admin all tags" on public.tags for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin all article_tags" on public.article_tags;
create policy "admin all article_tags" on public.article_tags for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins read self" on public.admins;
create policy "admins read self" on public.admins for select using (user_id = auth.uid());

-- ── Image storage bucket (cover images uploaded from admin) ─
insert into storage.buckets (id, name, public)
values ('covers', 'covers', true)
on conflict (id) do nothing;

drop policy if exists "public read covers" on storage.objects;
create policy "public read covers" on storage.objects for select using (bucket_id = 'covers');
drop policy if exists "admin write covers" on storage.objects;
create policy "admin write covers" on storage.objects for insert with check (bucket_id = 'covers' and public.is_admin());
drop policy if exists "admin delete covers" on storage.objects;
create policy "admin delete covers" on storage.objects for delete using (bucket_id = 'covers' and public.is_admin());

-- ── Starter categories ──────────────────────────────────────
insert into public.categories (name, slug, color, sort_order) values
  ('World',         'world',         '#dc2626', 1),
  ('India',         'india',         '#ea580c', 2),
  ('Business',      'business',      '#1d4ed8', 3),
  ('Technology',    'technology',    '#2563eb', 4),
  ('Science',       'science',       '#7c3aed', 5),
  ('Environment',   'environment',   '#16a34a', 6),
  ('Sports',        'sports',        '#0891b2', 7),
  ('Entertainment', 'entertainment', '#db2777', 8),
  ('Health',        'health',        '#059669', 9)
on conflict (slug) do nothing;

-- ── Make yourself admin ─────────────────────────────────────
-- 1) Supabase → Authentication → Users → Add user (your email + password)
-- 2) Then run (replace the email):
-- insert into public.admins (user_id)
--   select id from auth.users where email = 'you@example.com';

-- ── Reader accounts: saved stories ──────────────────────────
-- Anyone can sign up from the website (Sign In / Join Free).
-- Reader accounts can ONLY save stories; admin access still needs the admins table.
create table if not exists public.bookmarks (
  user_id    uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  article_id bigint not null references public.articles(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (user_id, article_id)
);
alter table public.bookmarks enable row level security;
drop policy if exists "own bookmarks read" on public.bookmarks;
create policy "own bookmarks read" on public.bookmarks for select using (user_id = auth.uid());
drop policy if exists "own bookmarks add" on public.bookmarks;
create policy "own bookmarks add" on public.bookmarks for insert with check (user_id = auth.uid());
drop policy if exists "own bookmarks remove" on public.bookmarks;
create policy "own bookmarks remove" on public.bookmarks for delete using (user_id = auth.uid());

-- ── Archive: story count per month (respects the same visibility rules) ─
create or replace function public.archive_months(p_category int default null)
returns table (month date, stories bigint)
language sql stable security invoker set search_path = public as $$
  select date_trunc('month', published_at at time zone 'Asia/Kolkata')::date as month, count(*) as stories
  from public.articles
  where published_at is not null and published_at <= now() and status <> 'draft'
    and (p_category is null or category_id = p_category)
  group by 1 order by 1 desc;
$$;
grant execute on function public.archive_months(int) to anon, authenticated;

-- ── Newsletter subscribers ──────────────────────────────────
-- Written only by the server (Netlify function / GitHub Action, service key).
-- Visitors can't read or change this table; admins can read and remove.
create table if not exists public.subscribers (
  id           bigserial primary key,
  email        text not null unique,
  token        uuid not null default gen_random_uuid(),
  confirmed    boolean not null default false,
  created_at   timestamptz default now(),
  confirmed_at timestamptz,
  last_sent_at timestamptz
);
alter table public.subscribers enable row level security;
drop policy if exists "admin read subscribers" on public.subscribers;
create policy "admin read subscribers" on public.subscribers for select using (public.is_admin());
drop policy if exists "admin delete subscribers" on public.subscribers;
create policy "admin delete subscribers" on public.subscribers for delete using (public.is_admin());

-- ── Comments ────────────────────────────────────────────────
-- Signed-in readers can comment on live articles; admins can hide or delete.
create table if not exists public.comments (
  id          bigserial primary key,
  article_id  bigint not null references public.articles(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 60),
  body        text not null check (char_length(body) between 2 and 2000),
  status      text not null default 'visible' check (status in ('visible','hidden')),
  created_at  timestamptz default now()
);
create index if not exists comments_article_idx on public.comments (article_id, created_at);
alter table public.comments enable row level security;
drop policy if exists "read visible comments" on public.comments;
create policy "read visible comments" on public.comments for select
  using (status = 'visible' or user_id = auth.uid() or public.is_admin());
drop policy if exists "readers add comments" on public.comments;
create policy "readers add comments" on public.comments for insert with check (
  user_id = auth.uid() and status = 'visible'
  and exists (select 1 from public.articles a where a.id = article_id)   -- only live articles (article rules apply)
);
drop policy if exists "delete own or admin" on public.comments;
create policy "delete own or admin" on public.comments for delete using (user_id = auth.uid() or public.is_admin());
drop policy if exists "admin moderate comments" on public.comments;
create policy "admin moderate comments" on public.comments for update using (public.is_admin()) with check (public.is_admin());

-- Spam brake: max 5 comments per person per 10 minutes
create or replace function public.comment_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.comments where user_id = new.user_id and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'You are commenting too fast — please wait a few minutes.';
  end if;
  return new;
end $$;
drop trigger if exists comments_rate on public.comments;
create trigger comments_rate before insert on public.comments for each row execute function public.comment_rate_limit();

-- ── Social auto-posting: remember what was already posted ───
alter table public.articles add column if not exists social_posted_at timestamptz;

-- ── Instagram auto-posting ──────────────────────────────────
alter table public.articles add column if not exists ig_posted_at timestamptz;
-- Private settings (e.g. the Instagram access token, refreshed automatically).
-- No policies = no visitor or reader can read it; only the server (service key) can.
create table if not exists public.app_settings (
  key        text primary key,
  value      text not null,
  updated_at timestamptz default now()
);
alter table public.app_settings enable row level security;

-- ── API access (security is still enforced by the Row Level Security rules above) ─
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- (added Dec 2026) Newspaper editions edited in Admin → Newspaper — see supabase/newspaper.sql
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
