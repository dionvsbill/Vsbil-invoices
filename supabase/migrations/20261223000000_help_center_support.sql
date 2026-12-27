-- Vsbil Help Center, Support Inbox and private attachment storage.
alter table public.contact_submissions add column if not exists notification_sent_at timestamptz;
alter table public.contact_submissions add column if not exists notification_error text;

create table if not exists public.help_article_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  article_id uuid not null references public.help_articles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, article_id)
);
alter table public.help_article_bookmarks enable row level security;
grant select, insert, update, delete on public.help_article_bookmarks to authenticated;
drop policy if exists help_article_bookmarks_owner_select on public.help_article_bookmarks;
create policy help_article_bookmarks_owner_select on public.help_article_bookmarks for select to authenticated
using (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));
drop policy if exists help_article_bookmarks_owner_insert on public.help_article_bookmarks;
create policy help_article_bookmarks_owner_insert on public.help_article_bookmarks for insert to authenticated
with check (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));
drop policy if exists help_article_bookmarks_owner_delete on public.help_article_bookmarks;
create policy help_article_bookmarks_owner_delete on public.help_article_bookmarks for delete to authenticated
using (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));

create table if not exists public.help_tutorial_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  tutorial_id uuid not null references public.help_tutorials(id) on delete cascade,
  completed_steps jsonb not null default '[]'::jsonb,
  is_completed boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, tutorial_id)
);
alter table public.help_tutorial_progress enable row level security;
grant select, insert, update, delete on public.help_tutorial_progress to authenticated;
drop policy if exists help_tutorial_progress_owner_select on public.help_tutorial_progress;
create policy help_tutorial_progress_owner_select on public.help_tutorial_progress for select to authenticated
using (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));
drop policy if exists help_tutorial_progress_owner_insert on public.help_tutorial_progress;
create policy help_tutorial_progress_owner_insert on public.help_tutorial_progress for insert to authenticated
with check (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));
drop policy if exists help_tutorial_progress_owner_update on public.help_tutorial_progress;
create policy help_tutorial_progress_owner_update on public.help_tutorial_progress for update to authenticated
using (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())))
with check (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));
drop policy if exists help_tutorial_progress_owner_delete on public.help_tutorial_progress;
create policy help_tutorial_progress_owner_delete on public.help_tutorial_progress for delete to authenticated
using (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));

create table if not exists public.help_article_views (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.help_articles(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  viewed_at timestamptz not null default now()
);
alter table public.help_article_views enable row level security;
grant insert on public.help_article_views to authenticated;
drop policy if exists help_article_views_owner_insert on public.help_article_views;
create policy help_article_views_owner_insert on public.help_article_views for insert to authenticated
with check (user_id is null or exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));

create table if not exists public.help_article_feedback (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.help_articles(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  helpful boolean not null,
  created_at timestamptz not null default now(),
  unique(article_id,user_id)
);
alter table public.help_article_feedback enable row level security;
grant select, insert, update on public.help_article_feedback to authenticated;
drop policy if exists help_article_feedback_owner_select on public.help_article_feedback;
create policy help_article_feedback_owner_select on public.help_article_feedback for select to authenticated
using (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));
drop policy if exists help_article_feedback_owner_insert on public.help_article_feedback;
create policy help_article_feedback_owner_insert on public.help_article_feedback for insert to authenticated
with check (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));
drop policy if exists help_article_feedback_owner_update on public.help_article_feedback;
create policy help_article_feedback_owner_update on public.help_article_feedback for update to authenticated
using (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())))
with check (exists (select 1 from public.users u where u.id=user_id and u.auth_user_id=(select auth.uid())));

insert into storage.buckets (id,name,public) values ('support-attachments','support-attachments',false)
on conflict (id) do update set public=false;
drop policy if exists support_attachments_owner_insert on storage.objects;
create policy support_attachments_owner_insert on storage.objects for insert to authenticated
with check (bucket_id='support-attachments' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists support_attachments_owner_select on storage.objects;
create policy support_attachments_owner_select on storage.objects for select to authenticated
using (bucket_id='support-attachments' and ((storage.foldername(name))[1]=(select auth.uid())::text or vsbil_invoice_private.is_admin()));
drop policy if exists support_attachments_owner_update on storage.objects;
create policy support_attachments_owner_update on storage.objects for update to authenticated
using (bucket_id='support-attachments' and ((storage.foldername(name))[1]=(select auth.uid())::text or vsbil_invoice_private.is_admin()))
with check (bucket_id='support-attachments' and ((storage.foldername(name))[1]=(select auth.uid())::text or vsbil_invoice_private.is_admin()));
drop policy if exists support_attachments_owner_delete on storage.objects;
create policy support_attachments_owner_delete on storage.objects for delete to authenticated
using (bucket_id='support-attachments' and ((storage.foldername(name))[1]=(select auth.uid())::text or vsbil_invoice_private.is_admin()));

insert into public.help_categories (name,description,icon,sort_order,is_active)
select v.name,v.description,v.icon,v.sort_order,true from (values
 ('Getting Started','Set up your business profile and learn the dashboard.','rocket',1),
 ('Invoicing','Create, import, edit and manage customer invoices.','file-invoice',2),
 ('Reports & Insights','Understand your invoice totals and business performance.','chart-line',3),
 ('Account & Support','Manage your profile and get help when you need it.','headset',4)
) v(name,description,icon,sort_order)
where not exists (select 1 from public.help_categories c where lower(c.name)=lower(v.name));

insert into public.help_articles (title,content,category,read_time,is_featured,is_published)
select v.title,v.content,v.category,v.read_time,v.featured,true from (values
 ('Create your first Vsbil invoice','Start from your dashboard and choose New Invoice. Select Create Manually, enter the customer name and invoice date, then add each item with its quantity, unit and unit price. Check the calculated amounts and total before choosing Save Invoice. If the save fails, read the error message and confirm that you are online and signed in to the correct account.','Invoicing',4,true),
 ('Import invoice items from CSV or PDF','Choose New Invoice and select Import CSV or Import PDF. Use a clear table with item description, quantity or unit, and price columns. Text-based PDFs work best; scanned image-only PDFs may not contain selectable text. Imported rows are placed into the editable invoice form so you can correct descriptions, quantities and prices before saving.','Invoicing',5,true),
 ('Add many invoice items by pasting a list','Open the manual invoice form and use Paste multiple items. Paste one item per line with description, quantity or unit, and price separated by tabs or aligned spaces. Select Add pasted items to table. Review every generated row, especially any missing prices, before saving the invoice.','Invoicing',3,true),
 ('Set up your business profile and invoice branding','Open your dashboard profile and complete your business name and contact details. Add your logo and choose your invoice colours from Customize Colors. Preview an invoice after making changes to confirm the branding is readable on a phone and when printed.','Getting Started',4,false),
 ('Read your invoice dashboard and reports','Use the dashboard summary cards to review invoice count, revenue and recent activity. Open Reports for more detailed views. Compare the reporting period before drawing conclusions, and remember that totals depend on the invoices currently saved to your account.','Reports & Insights',4,false),
 ('Get help from Vsbil support','The Help Center contains searchable articles, FAQs and guided tutorials. For an issue that needs follow-up, open Support and create a ticket with a clear subject, category and description. You can also start the AI support chat and request a human teammate when needed.','Account & Support',3,false)
) v(title,content,category,read_time,featured)
where not exists (select 1 from public.help_articles a where lower(a.title)=lower(v.title));

insert into public.help_tutorials (title,description,steps,duration,difficulty,is_published)
select v.title,v.description,v.steps::jsonb,v.duration,v.difficulty,true from (values
 ('Build and save an invoice','Walk through a complete manual invoice from customer details to saving.','["Open the dashboard and select New Invoice.","Choose Create Manually.","Enter the customer name and invoice date.","Add a description, quantity and unit price for each item.","Review the subtotal, workmanship and discount values.","Select Save Invoice and confirm it appears in your invoice list."]',8,'Beginner'),
 ('Import an item list','Learn how to bring an existing spreadsheet or text-based PDF into an invoice.','["Choose New Invoice from the dashboard.","Select Import CSV or Import PDF.","Choose a file with item, quantity and price columns.","Review the imported rows in the invoice form.","Correct any missing descriptions, units or prices.","Save the invoice after checking the final total."]',7,'Intermediate'),
 ('Use bulk paste for materials','Turn a copied materials estimate into separate editable invoice rows.','["Open New Invoice and choose Create Manually.","Find the Paste multiple items field in the Items section.","Paste one item per line with description, quantity or unit, and price.","Select Add pasted items to table.","Check that every line became a separate row.","Enter any prices shown as zero or blank, then save."]',6,'Beginner'),
 ('Contact support and track a ticket','Create a support ticket and follow its replies from the Support Center.','["Open Support from the dashboard or Help Center.","Choose Support Tickets, then New Ticket.","Enter a short subject and detailed description.","Add an attachment if it helps explain the issue.","Submit the ticket and note its ticket number.","Return to My Support Tickets to read replies and send a follow-up."]',6,'Beginner')
) v(title,description,steps,duration,difficulty)
where not exists (select 1 from public.help_tutorials t where lower(t.title)=lower(v.title));

insert into public.help_faqs (question,answer,category,is_popular,sort_order,is_active)
select v.question,v.answer,v.category,v.popular,v.sort_order,true from (values
 ('How do I create an invoice?','Select New Invoice on the dashboard, choose Create Manually, enter the customer details and add your items. Review the totals and select Save Invoice.','Invoicing',true,1),
 ('Can I import an invoice item list?','Yes. Choose Import CSV or Import PDF from the New Invoice window. You can also paste a multi-line item list into the bulk-paste field in the manual invoice form. Review all imported values before saving.','Invoicing',true,2),
 ('Why is my invoice not saving?','Check that you are signed in, have an internet connection, entered a customer name and at least one item, and used valid quantities and prices. Vsbil now displays the returned save error so you can identify the cause.','Invoicing',true,3),
 ('Can I edit an invoice after saving it?','Open the invoice from your recent invoices list and choose Edit. Make your changes and save again.','Invoicing',false,4),
 ('How do I add my business logo?','Open your profile or branding settings, upload your logo and save. Preview an invoice to check how the logo appears before sharing or printing.','Getting Started',false,5),
 ('Where can I find my reports?','Open Reports from the dashboard navigation. Choose the reporting period you want to review and compare the figures with your saved invoices.','Reports & Insights',false,6),
 ('How do I contact a real support person?','Open Support and start a chat, then choose the option to request a human teammate. You can also create a support ticket for issues that need follow-up.','Account & Support',true,7),
 ('Can I contact Vsbil without signing in?','Yes. Use the Contact page to send your name, email address, subject and message. Public contact messages are saved to the Vsbil contact inbox.','Account & Support',false,8)
) v(question,answer,category,popular,sort_order)
where not exists (select 1 from public.help_faqs f where lower(f.question)=lower(v.question));
