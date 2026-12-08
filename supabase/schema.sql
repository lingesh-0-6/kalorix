-- Kalorix database schema.
-- Run this once: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Safe to run again (uses IF NOT EXISTS / DROP POLICY IF EXISTS).

-- ---------- Meals ----------
create table if not exists public.entries (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date             date not null,
  meal_type        text not null default 'snack'
                   check (meal_type in ('breakfast','lunch','snack','dinner')),
  name             text not null,
  grams            real not null default 0,
  calories         real not null default 0,
  protein_g        real not null default 0,
  carbs_g          real not null default 0,
  fat_g            real not null default 0,
  fiber_g          real not null default 0,
  iron_mg          real not null default 0,
  calcium_mg       real not null default 0,
  vitamin_c_mg     real not null default 0,
  vitamin_a_mcg    real not null default 0,
  vitamin_b12_mcg  real not null default 0,
  sodium_mg        real not null default 0,
  potassium_mg     real not null default 0,
  created_at       timestamptz not null default now()
);

create index if not exists entries_user_date_idx on public.entries (user_id, date);

-- ---------- Daily goals (one row per user) ----------
create table if not exists public.goals (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  calories    real not null default 2000,
  protein_g   real not null default 60,
  carbs_g     real not null default 250,
  fat_g       real not null default 65,
  fiber_g     real not null default 30,
  updated_at  timestamptz not null default now()
);

-- ---------- Security: every user can only see / change their own rows ----------
alter table public.entries enable row level security;
alter table public.goals   enable row level security;

drop policy if exists "own entries" on public.entries;
create policy "own entries" on public.entries
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own goals" on public.goals;
create policy "own goals" on public.goals
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.entries to authenticated;
grant select, insert, update, delete on public.goals   to authenticated;
