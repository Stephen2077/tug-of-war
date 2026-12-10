create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  winner text check (winner in ('red', 'blue')),
  mode text,
  taps int,
  duration_ms int,
  created_at timestamptz not null default now()
);

alter table public.matches enable row level security;

create policy "matches are readable by everyone"
  on public.matches for select
  to anon, authenticated
  using (true);

create policy "users insert their own matches"
  on public.matches for insert
  to authenticated
  with check (auth.uid() = user_id);

-- No update/delete policies: with RLS on, nobody can change or remove rows.
