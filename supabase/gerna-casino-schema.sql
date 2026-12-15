-- Gerna casino username/password accounts. Initial wallet credit is issued by the auth.users trigger once.
create table if not exists public.player_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  username_normalized text generated always as (lower(trim(username))) stored,
  created_at timestamptz not null default now()
);
create unique index if not exists player_profiles_username_unique on public.player_profiles(username_normalized);
create table if not exists public.player_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance numeric(14,2) not null default 20.00 check (balance >= 0),
  created_at timestamptz not null default now()
);
create table if not exists public.player_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  game_state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create or replace function public.handle_new_casino_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_username text;
begin
  v_username := lower(trim(coalesce(new.raw_user_meta_data ->> 'username','')));
  if v_username !~ '^[a-z0-9_]{3,20}$' then raise exception 'Invalid username'; end if;
  insert into public.player_profiles(user_id, username) values(new.id, v_username);
  insert into public.player_wallets(user_id, balance) values(new.id, 20.00);
  insert into public.player_saves(user_id, game_state) values(new.id, '{}'::jsonb);
  return new;
end;
$$;
drop trigger if exists on_auth_user_created_casino on auth.users;
create trigger on_auth_user_created_casino after insert on auth.users
for each row execute function public.handle_new_casino_user();
alter table public.player_profiles enable row level security;
alter table public.player_wallets enable row level security;
alter table public.player_saves enable row level security;
drop policy if exists "read own casino profile" on public.player_profiles;
create policy "read own casino profile" on public.player_profiles for select to authenticated using ((select auth.uid()) = user_id and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true');
drop policy if exists "read own casino wallet" on public.player_wallets;
create policy "read own casino wallet" on public.player_wallets for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "read own casino save" on public.player_saves;
create policy "read own casino save" on public.player_saves for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "insert own casino save" on public.player_saves;
create policy "insert own casino save" on public.player_saves for insert to authenticated with check ((select auth.uid()) = user_id and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true');
drop policy if exists "update own casino save" on public.player_saves;
create policy "update own casino save" on public.player_saves for update to authenticated using ((select auth.uid()) = user_id and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true') with check ((select auth.uid()) = user_id and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true');
revoke all on public.player_profiles, public.player_wallets from anon, authenticated;
grant select on public.player_profiles, public.player_wallets to authenticated;
revoke all on public.player_saves from anon, authenticated;
grant select, insert, update on public.player_saves to authenticated;

revoke all on function public.handle_new_casino_user() from public, anon, authenticated;


-- Server-managed verification badges. Writes are performed only by skebob-auth after checking username=official.
create table if not exists public.player_profile_badges (
  user_id uuid primary key references auth.users(id) on delete cascade,
  color text not null check (color in ('blue','green','yellow','black')),
  updated_at timestamptz not null default now()
);
alter table public.player_profile_badges enable row level security;
revoke all on public.player_profile_badges from anon, authenticated;
