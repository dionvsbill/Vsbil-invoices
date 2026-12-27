CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  -- A server-verified legacy migration invitation must be linked to the
  -- existing public.users row by legacy-account-migration. Do not create a
  -- second profile for the same Auth user from this signup trigger.
  IF new.raw_user_meta_data->>'migration' = 'legacy-account'
     AND EXISTS (
       SELECT 1
       FROM public.users AS legacy_profile
       WHERE legacy_profile.id::text = new.raw_user_meta_data->>'legacy_profile_id'
         AND legacy_profile.auth_user_id IS NULL
     ) THEN
    RETURN new;
  END IF;

  INSERT INTO public.users (
    auth_user_id,
    email,
    username,
    full_name,
    phone,
    is_legacy,
    must_change_password,
    signup_method
  )
  VALUES (
    new.id,
    new.email,
    new.raw_user_meta_data->>'username',
    new.raw_user_meta_data->>'full_name',
    nullif(new.raw_user_meta_data->>'phone', ''),
    false,
    false,
    new.raw_user_meta_data->>'signup_method'
  );

  RETURN new;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
