-- PearGram / Telegram Mini App identity and server-side Stars ledger.
-- Client roles receive no direct table access; only the Edge Function service role may mutate balances.

create table if not exists public.peargram_players (
  telegram_user_id bigint primary key,
  username text,
  first_name text,
  last_name text,
  photo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.peargram_wallets (
  telegram_user_id bigint primary key references public.peargram_players(telegram_user_id) on delete cascade,
  available_stars bigint not null default 0 check (available_stars >= 0),
  reserved_stars bigint not null default 0 check (reserved_stars >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.peargram_ledger (
  id bigint generated always as identity primary key,
  telegram_user_id bigint not null references public.peargram_players(telegram_user_id),
  amount_stars bigint not null check (amount_stars <> 0),
  entry_type text not null check (entry_type in ('admin_credit','withdrawal_reserve','withdrawal_release','withdrawal_paid')),
  reference_id uuid,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.peargram_withdrawals (
  id uuid primary key default gen_random_uuid(),
  telegram_user_id bigint not null references public.peargram_players(telegram_user_id),
  amount_stars bigint not null check (amount_stars >= 2500),
  status text not null default 'pending_manual' check (status in ('pending_manual','approved','paid','rejected')),
  payout_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.peargram_players enable row level security;
alter table public.peargram_wallets enable row level security;
alter table public.peargram_ledger enable row level security;
alter table public.peargram_withdrawals enable row level security;
revoke all on public.peargram_players, public.peargram_wallets, public.peargram_ledger, public.peargram_withdrawals from anon, authenticated;

create or replace function public.request_peargram_withdrawal(p_telegram_user_id bigint, p_amount bigint)
returns public.peargram_withdrawals
language plpgsql
security invoker
set search_path = public
as $$
declare
  w public.peargram_wallets;
  req public.peargram_withdrawals;
begin
  if p_amount is null or p_amount < 2500 then
    raise exception 'Минимальный вывод — 2500 ⭐';
  end if;
  select * into w from public.peargram_wallets
    where telegram_user_id = p_telegram_user_id for update;
  if not found then raise exception 'Баланс Stars ещё не начислен'; end if;
  if w.available_stars < p_amount then raise exception 'Недостаточно подтверждённых ⭐'; end if;

  update public.peargram_wallets
    set available_stars = available_stars - p_amount,
        reserved_stars = reserved_stars + p_amount,
        updated_at = now()
    where telegram_user_id = p_telegram_user_id;

  insert into public.peargram_withdrawals(telegram_user_id, amount_stars)
    values (p_telegram_user_id, p_amount) returning * into req;
  insert into public.peargram_ledger(telegram_user_id, amount_stars, entry_type, reference_id, note)
    values (p_telegram_user_id, -p_amount, 'withdrawal_reserve', req.id, 'Withdrawal request reserved');
  return req;
end;
$$;

create or replace function public.admin_credit_peargram_stars(
  p_telegram_user_id bigint, p_amount bigint, p_note text default null
) returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  insert into public.peargram_wallets(telegram_user_id, available_stars)
    values (p_telegram_user_id, p_amount)
    on conflict (telegram_user_id) do update
      set available_stars = public.peargram_wallets.available_stars + excluded.available_stars,
          updated_at = now();
  insert into public.peargram_ledger(telegram_user_id, amount_stars, entry_type, note)
    values (p_telegram_user_id, p_amount, 'admin_credit', p_note);
end;
$$;

revoke all on function public.request_peargram_withdrawal(bigint,bigint) from public, anon, authenticated;
revoke all on function public.admin_credit_peargram_stars(bigint,bigint,text) from public, anon, authenticated;
grant execute on function public.request_peargram_withdrawal(bigint,bigint) to service_role;
grant execute on function public.admin_credit_peargram_stars(bigint,bigint,text) to service_role;

-- The service role is the only caller; client roles have no table or RPC privileges.
grant all on public.peargram_players, public.peargram_wallets, public.peargram_ledger, public.peargram_withdrawals to service_role;
