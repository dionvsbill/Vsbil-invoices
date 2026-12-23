drop policy if exists help_article_bookmarks_owner_update on public.help_article_bookmarks;
create policy help_article_bookmarks_owner_update on public.help_article_bookmarks
for update to authenticated
using (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())))
with check (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));