-- AI-first support workflow. This migration touches only the new vsbil support tables.

alter table public.vsbil_support_conversations
  add column if not exists is_premium boolean not null default false;
-- Legacy tables are intentionally not blanket-enabled here because their ownership model
-- must be mapped to Supabase Auth before RLS can be safely enforced.

create index if not exists vsbil_support_conversations_queue_idx
  on public.vsbil_support_conversations (needs_human, status, last_message_at desc);

create index if not exists vsbil_support_messages_conversation_created_idx
  on public.vsbil_support_messages (conversation_id, created_at asc);

alter table public.vsbil_support_conversations enable row level security;
alter table public.vsbil_support_messages enable row level security;
alter table public.vsbil_app_admins enable row level security;
alter table public.vsbil_help_articles enable row level security;

-- Conversation state is changed only through the authenticated Edge Function.
-- This prevents a customer from clearing their own human-handoff flag or assigning an admin.
drop policy if exists "support conversation owner update" on public.vsbil_support_conversations;
drop policy if exists "support conversations admin update" on public.vsbil_support_conversations;
create policy "support conversations admin update"
  on public.vsbil_support_conversations
  for update to authenticated
  using (vsbil_invoice_private.is_admin())
  with check (vsbil_invoice_private.is_admin());

-- Messages are written only by the Edge Function using a server-only key.
-- Existing SELECT policy limits message visibility to the conversation owner and admins.
-- Ensure Realtime can deliver message inserts to authenticated subscribers.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'vsbil_support_messages'
     ) then
    alter publication supabase_realtime add table public.vsbil_support_messages;
  end if;
end
$$;
