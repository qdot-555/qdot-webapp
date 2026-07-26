-- Migration: Assignee-scoped task visibility for members/viewers
-- Date: 2026-07-26
--
-- Owners/admins continue to see all tasks. Members and viewers may only
-- SELECT tasks they are assigned to (and related comments / worklogs).

-- Helper: owner/admin can view every task in the workspace
CREATE OR REPLACE FUNCTION public.can_view_all_tasks(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.get_workspace_role(workspace_uuid) IN ('owner', 'admin')
$$;

-- Helper: can the current user view a specific task?
CREATE OR REPLACE FUNCTION public.can_view_task(task_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tasks t
    WHERE t.id = task_uuid
      AND public.has_workspace_access(t.workspace_id)
      AND (
        public.can_view_all_tasks(t.workspace_id)
        OR EXISTS (
          SELECT 1 FROM public.task_assignees ta
          WHERE ta.task_id = t.id
            AND ta.user_id = auth.uid()
        )
      )
  )
$$;

-- tasks_select: tighten from workspace membership to assignee scope
DROP POLICY IF EXISTS tasks_select ON public.tasks;

CREATE POLICY tasks_select ON public.tasks
  FOR SELECT
  USING (
    has_workspace_access(workspace_id)
    AND (
      can_view_all_tasks(workspace_id)
      OR EXISTS (
        SELECT 1 FROM public.task_assignees ta
        WHERE ta.task_id = tasks.id
          AND ta.user_id = auth.uid()
      )
    )
  );

-- comments_select: follow task visibility
DROP POLICY IF EXISTS comments_select ON public.comments;

CREATE POLICY comments_select ON public.comments
  FOR SELECT
  USING (can_view_task(task_id));

-- task_worklogs: enable RLS + select via task visibility (defense-in-depth)
ALTER TABLE IF EXISTS public.task_worklogs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS task_worklogs_select ON public.task_worklogs;

CREATE POLICY task_worklogs_select ON public.task_worklogs
  FOR SELECT
  USING (can_view_task(task_id));
