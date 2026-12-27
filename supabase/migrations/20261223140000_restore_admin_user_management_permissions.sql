-- Restore administrator access to the legacy users management table.
-- Existing self-service policies remain in place; these policies add admin-only writes.
DROP POLICY IF EXISTS users_admin_update_all ON public.users;
CREATE POLICY users_admin_update_all
ON public.users
FOR UPDATE
TO authenticated
USING (vsbil_invoice_private.is_admin())
WITH CHECK (vsbil_invoice_private.is_admin());

DROP POLICY IF EXISTS users_admin_insert_all ON public.users;
CREATE POLICY users_admin_insert_all
ON public.users
FOR INSERT
TO authenticated
WITH CHECK (vsbil_invoice_private.is_admin());

DROP POLICY IF EXISTS users_admin_delete_all ON public.users;
CREATE POLICY users_admin_delete_all
ON public.users
FOR DELETE
TO authenticated
USING (vsbil_invoice_private.is_admin());
