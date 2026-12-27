-- Expose the service-role-only quota RPC through the public Data API schema.
-- Execution remains revoked from browser roles; only the Edge Function service key can call it.
create or replace function public.consume_ai_request(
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

revoke all on function public.consume_ai_request(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.consume_ai_request(uuid,text,integer) to service_role;
