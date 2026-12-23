-- AI request allowances, paid-credit wallet, and Paystack-ready order records.
create table if not exists public.ai_usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  operation text not null default 'generate',
  charge_source text not null default 'daily_allowance' check (charge_source in ('daily_allowance','purchased_credit')),
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_events_user_created_idx on public.ai_usage_events(user_id, created_at desc);
alter table public.ai_usage_events enable row level security;
drop policy if exists "Users can read own AI usage" on public.ai_usage_events;
create policy "Users can read own AI usage" on public.ai_usage_events
  for select to authenticated using (auth.uid() = user_id);
grant select on public.ai_usage_events to authenticated;

create table if not exists public.ai_credit_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  purchased_credits integer not null default 0 check (purchased_credits >= 0),
  updated_at timestamptz not null default now()
);
alter table public.ai_credit_wallets enable row level security;
drop policy if exists "Users can read own AI credit wallet" on public.ai_credit_wallets;
create policy "Users can read own AI credit wallet" on public.ai_credit_wallets
  for select to authenticated using (auth.uid() = user_id);
grant select on public.ai_credit_wallets to authenticated;

-- Payment orders are deliberately pending-only infrastructure until a verified Paystack
-- initialize + webhook flow is added. Browsers cannot mark orders paid or add credits.
create table if not exists public.ai_payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'paystack',
  reference text not null unique,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null default 'GHS',
  credits integer not null check (credits > 0),
  status text not null default 'pending' check (status in ('pending','paid','failed','cancelled')),
  provider_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
alter table public.ai_payment_orders enable row level security;
drop policy if exists "Users can read own AI payment orders" on public.ai_payment_orders;
create policy "Users can read own AI payment orders" on public.ai_payment_orders
  for select to authenticated using (auth.uid() = user_id);
grant select on public.ai_payment_orders to authenticated;

create schema if not exists vsbil_invoice_private;
revoke all on schema vsbil_invoice_private from public, anon, authenticated;
grant usage on schema vsbil_invoice_private to service_role;

create or replace function vsbil_invoice_private.consume_ai_request(
  p_user_id uuid,
  p_operation text default 'generate',
  p_daily_limit integer default 10
)
returns table (allowed boolean, remaining integer, reason text, unlimited boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_used integer;
  v_credits integer;
begin
  select a.role into v_role
  from public.vsbil_app_admins a
  where a.user_id = p_user_id and a.active = true
  limit 1;

  if v_role = 'superadmin' then
    return query select true, -1, 'superadmin_unlimited', true;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select count(*)::integer into v_used
  from public.ai_usage_events e
  where e.user_id = p_user_id
    and e.charge_source = 'daily_allowance'
    and e.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';

  if v_used < greatest(1, least(p_daily_limit, 1000)) then
    insert into public.ai_usage_events(user_id, operation, charge_source)
    values (p_user_id, left(coalesce(p_operation, 'generate'), 40), 'daily_allowance');
    return query select true, greatest(0, p_daily_limit - v_used - 1), 'daily_allowance', false;
    return;
  end if;

  insert into public.ai_credit_wallets(user_id, purchased_credits)
  values (p_user_id, 0)
  on conflict (user_id) do nothing;

  select w.purchased_credits into v_credits
  from public.ai_credit_wallets w
  where w.user_id = p_user_id
  for update;

  if coalesce(v_credits, 0) > 0 then
    update public.ai_credit_wallets
    set purchased_credits = purchased_credits - 1, updated_at = now()
    where user_id = p_user_id;
    insert into public.ai_usage_events(user_id, operation, charge_source)
    values (p_user_id, left(coalesce(p_operation, 'generate'), 40), 'purchased_credit');
    return query select true, 0, 'purchased_credit', false;
    return;
  end if;

  return query select false, 0, 'daily_limit_reached', false;
end;
$$;

revoke all on function vsbil_invoice_private.consume_ai_request(uuid,text,integer) from public, anon, authenticated;
grant execute on function vsbil_invoice_private.consume_ai_request(uuid,text,integer) to service_role;
