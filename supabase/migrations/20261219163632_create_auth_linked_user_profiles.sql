-- Create the legacy profile server-side at Auth signup so email-confirmation users
-- do not need an authenticated browser session to create their profile.
create or replace function vsbil_invoice_private.create_profile_for_auth_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_username text;
  v_phone text;
  v_full_name text;
  v_avatar text;
begin
  v_username := nullif(lower(trim(coalesce(new.raw_user_meta_data ->> 'username',''))),'');
  v_phone := nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone','')),'');
  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'),''),
    nullif(split_part(coalesce(new.email,''),'@',1),''),'Vsbil User');
  v_avatar := nullif(new.raw_user_meta_data ->> 'avatar','');

  if v_username is not null and exists(select 1 from public.users u where lower(u.username)=v_username) then
    v_username := null;
  end if;
  if v_phone is not null and exists(select 1 from public.users u where u.phone=v_phone) then
    v_phone := null;
  end if;

  insert into public.users(auth_user_id,email,full_name,username,phone,logo_url,signup_method)
  values(new.id,lower(new.email),v_full_name,v_username,v_phone,
    coalesce(v_avatar,'https://ui-avatars.com/api/?name='||replace(v_full_name,' ','+')||'&background=0086ca&color=fff&size=128'),
    coalesce(nullif(new.raw_user_meta_data ->> 'signup_method',''),'email'))
  on conflict(auth_user_id) do update set email=excluded.email,full_name=excluded.full_name,updated_at=now();
  return new;
end;
$$;
revoke all on function vsbil_invoice_private.create_profile_for_auth_user() from public,anon,authenticated;
drop trigger if exists vsbil_create_profile_after_auth_signup on auth.users;
create trigger vsbil_create_profile_after_auth_signup after insert on auth.users
for each row execute function vsbil_invoice_private.create_profile_for_auth_user();
