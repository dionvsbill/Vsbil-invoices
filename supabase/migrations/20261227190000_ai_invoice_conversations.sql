-- Persistent, per-user conversational invoice drafts.
-- RLS ensures each signed-in user can access only their own conversations.
create table if not exists public.ai_invoice_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New invoice chat',
  messages jsonb not null default '[]'::jsonb,
  invoice_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_invoice_conversations_messages_array check (jsonb_typeof(messages) = 'array')
);
create index if not exists ai_invoice_conversations_user_updated_idx
  on public.ai_invoice_conversations(user_id, updated_at desc);
alter table public.ai_invoice_conversations enable row level security;
grant select, insert, update, delete on public.ai_invoice_conversations to authenticated;
drop policy if exists "Users manage their own AI invoice conversations" on public.ai_invoice_conversations;
create policy "Users manage their own AI invoice conversations"
  on public.ai_invoice_conversations
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
