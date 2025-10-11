-- Supabase Row Level Security setup
-- Function: check if current auth user is a member of the org
create or replace function public.is_org_member(org uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = org and m.user_id = auth.uid()
  );
$$;

-- Enable RLS on all tables and set policies
alter table public.organizations enable row level security;
alter table public.memberships  enable row level security;
alter table public.boards       enable row level security;
alter table public.columns      enable row level security;
alter table public.tasks        enable row level security;
alter table public.comments     enable row level security;
alter table public.audit_log    enable row level security;

-- Organizations
create policy org_read on public.organizations
  for select using (is_org_member(id));
create policy org_write on public.organizations
  for all using (is_org_member(id)) with check (is_org_member(id));

-- Memberships: a user can read their memberships; org admins/owners can manage
create policy memberships_read on public.memberships
  for select using (user_id = auth.uid() or is_org_member(org_id));
create policy memberships_write on public.memberships
  for all using (is_org_member(org_id)) with check (is_org_member(org_id));

-- Boards
create policy boards_read on public.boards
  for select using (is_org_member(org_id));
create policy boards_write on public.boards
  for all using (is_org_member(org_id)) with check (is_org_member(org_id));

-- Columns
create policy columns_read on public.columns
  for select using (
    exists(select 1 from public.boards b where b.id = board_id and is_org_member(b.org_id))
  );
create policy columns_write on public.columns
  for all using (
    exists(select 1 from public.boards b where b.id = board_id and is_org_member(b.org_id))
  ) with check (
    exists(select 1 from public.boards b where b.id = board_id and is_org_member(b.org_id))
  );

-- Tasks
create policy tasks_read on public.tasks
  for select using (is_org_member(org_id));
create policy tasks_write on public.tasks
  for all using (is_org_member(org_id)) with check (is_org_member(org_id));

-- Comments
create policy comments_read on public.comments
  for select using (
    exists(select 1 from public.tasks t where t.id = task_id and is_org_member(t.org_id))
  );
create policy comments_write on public.comments
  for all using (
    exists(select 1 from public.tasks t where t.id = task_id and is_org_member(t.org_id))
  ) with check (
    exists(select 1 from public.tasks t where t.id = task_id and is_org_member(t.org_id))
  );

-- Audit Log (read within org)
create policy audit_read on public.audit_log
  for select using (is_org_member(org_id));
create policy audit_write on public.audit_log
  for all using (is_org_member(org_id)) with check (is_org_member(org_id));

