-- Cloud-backed unfinished invoice drafts. Draft ownership is tied to the
-- authenticated Supabase user, never to a client-supplied profile ID.
create table if not exists public.invoice_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  draft_key text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, draft_key)
);
create index if not exists invoice_drafts_user_updated_idx
  on public.invoice_drafts(user_id, updated_at desc);
alter table public.invoice_drafts enable row level security;
drop policy if exists "Users can read own invoice drafts" on public.invoice_drafts;
create policy "Users can read own invoice drafts"
  on public.invoice_drafts for select to authenticated
  using (auth.uid() = user_id);
drop policy if exists "Users can insert own invoice drafts" on public.invoice_drafts;
create policy "Users can insert own invoice drafts"
  on public.invoice_drafts for insert to authenticated
  with check (auth.uid() = user_id);
drop policy if exists "Users can update own invoice drafts" on public.invoice_drafts;
create policy "Users can update own invoice drafts"
  on public.invoice_drafts for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users can delete own invoice drafts" on public.invoice_drafts;
create policy "Users can delete own invoice drafts"
  on public.invoice_drafts for delete to authenticated
  using (auth.uid() = user_id);
