-- This trigger function is invoked by auth.users INSERT through on_auth_user_created.
-- It is not an RPC endpoint; prevent anon and authenticated clients from invoking it directly.
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
