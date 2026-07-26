-- ============================================================================
-- MULTI-TENANCY ROW LEVEL SECURITY (RLS) POLICIES
-- Version: 2.0 - Workspace-aware policies
-- ============================================================================

-- ============================================================================
-- SECTION 1: DROP EXISTING POLICIES (Clean slate)
-- ============================================================================

-- Drop existing policies if they exist
DROP POLICY IF EXISTS org_read ON public.organizations;
DROP POLICY IF EXISTS org_write ON public.organizations;
DROP POLICY IF EXISTS memberships_read ON public.memberships;
DROP POLICY IF EXISTS memberships_write ON public.memberships;
DROP POLICY IF EXISTS boards_read ON public.boards;
DROP POLICY IF EXISTS boards_write ON public.boards;
DROP POLICY IF EXISTS columns_read ON public.columns;
DROP POLICY IF EXISTS columns_write ON public.columns;
DROP POLICY IF EXISTS tasks_read ON public.tasks;
DROP POLICY IF EXISTS tasks_write ON public.tasks;
DROP POLICY IF EXISTS comments_read ON public.comments;
DROP POLICY IF EXISTS comments_write ON public.comments;
DROP POLICY IF EXISTS audit_read ON public.audit_log;
DROP POLICY IF EXISTS audit_write ON public.audit_log;

-- Drop old helper function
DROP FUNCTION IF EXISTS public.is_org_member(uuid);

-- ============================================================================
-- SECTION 2: HELPER FUNCTIONS
-- ============================================================================

-- Function: Get current user's ID from JWT
CREATE OR REPLACE FUNCTION public.current_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT auth.uid()
$$;

-- Function: Check if user has access to a workspace
CREATE OR REPLACE FUNCTION public.has_workspace_access(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    -- Personal workspace owned by user
    SELECT 1 FROM public.workspaces w
    WHERE w.id = workspace_uuid
      AND w.type = 'personal'
      AND w.owner_user_id = auth.uid()

    UNION

    -- Organization workspace with active membership
    SELECT 1 FROM public.workspaces w
    INNER JOIN public.memberships m ON m.org_id = w.org_id
    WHERE w.id = workspace_uuid
      AND w.type = 'organization'
      AND m.user_id = auth.uid()
      AND m.status = 'active'
  )
$$;

-- Function: Get user's role in a workspace
CREATE OR REPLACE FUNCTION public.get_workspace_role(workspace_uuid UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    CASE
      -- Personal workspace = owner
      WHEN EXISTS (
        SELECT 1 FROM public.workspaces w
        WHERE w.id = workspace_uuid
          AND w.type = 'personal'
          AND w.owner_user_id = auth.uid()
      ) THEN 'owner'

      -- Organization workspace = membership role
      ELSE (
        SELECT m.role::text FROM public.memberships m
        INNER JOIN public.workspaces w ON w.org_id = m.org_id
        WHERE w.id = workspace_uuid
          AND m.user_id = auth.uid()
          AND m.status = 'active'
        LIMIT 1
      )
    END
$$;

-- Function: Check if user can write to workspace (owner, admin, member)
CREATE OR REPLACE FUNCTION public.can_write_workspace(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.get_workspace_role(workspace_uuid) IN ('owner', 'admin', 'member')
$$;

-- Function: Check if user can manage workspace (owner, admin only)
CREATE OR REPLACE FUNCTION public.can_manage_workspace(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.get_workspace_role(workspace_uuid) IN ('owner', 'admin')
$$;

-- Function: Check if user can view all tasks in a workspace (owner, admin)
CREATE OR REPLACE FUNCTION public.can_view_all_tasks(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.get_workspace_role(workspace_uuid) IN ('owner', 'admin')
$$;

-- Function: Check if user can view a specific task (managers or assignees)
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

-- Function: Check if user is workspace owner
CREATE OR REPLACE FUNCTION public.is_workspace_owner(workspace_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.get_workspace_role(workspace_uuid) = 'owner'
$$;

-- ============================================================================
-- SECTION 3: ENABLE RLS ON ALL TABLES
-- ============================================================================

ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.columns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_profiles ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- SECTION 4: WORKSPACES POLICIES
-- ============================================================================

-- SELECT: Users can see workspaces they have access to
CREATE POLICY workspaces_select ON public.workspaces
  FOR SELECT
  USING (has_workspace_access(id));

-- INSERT: Users can create personal workspaces for themselves only
CREATE POLICY workspaces_insert_personal ON public.workspaces
  FOR INSERT
  WITH CHECK (
    type = 'personal'
    AND owner_user_id = auth.uid()
    -- Verify user doesn't already have personal workspace
    AND NOT EXISTS (
      SELECT 1 FROM public.workspaces
      WHERE type = 'personal' AND owner_user_id = auth.uid()
    )
  );

-- UPDATE: Only workspace owners can update workspace settings
CREATE POLICY workspaces_update ON public.workspaces
  FOR UPDATE
  USING (is_workspace_owner(id))
  WITH CHECK (is_workspace_owner(id));

-- DELETE: Only owners can delete (personal) or org owners (organization)
CREATE POLICY workspaces_delete ON public.workspaces
  FOR DELETE
  USING (is_workspace_owner(id));

-- ============================================================================
-- SECTION 5: ORGANIZATIONS POLICIES
-- ============================================================================

-- SELECT: Members can see their organizations
CREATE POLICY org_select ON public.organizations
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = id
        AND m.user_id = auth.uid()
        AND m.status = 'active'
    )
  );

-- INSERT: Any authenticated user can create ONE organization
CREATE POLICY org_insert ON public.organizations
  FOR INSERT
  WITH CHECK (
    owner_user_id = auth.uid()
    AND NOT EXISTS (
      SELECT 1 FROM public.organizations
      WHERE owner_user_id = auth.uid()
    )
  );

-- UPDATE: Only org owner can update
CREATE POLICY org_update ON public.organizations
  FOR UPDATE
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

-- DELETE: Only org owner can delete
CREATE POLICY org_delete ON public.organizations
  FOR DELETE
  USING (owner_user_id = auth.uid());

-- ============================================================================
-- SECTION 6: MEMBERSHIPS POLICIES
-- ============================================================================

-- SELECT: Users can see memberships in their orgs
CREATE POLICY memberships_select ON public.memberships
  FOR SELECT
  USING (
    user_id = auth.uid()  -- Own memberships
    OR EXISTS (           -- Or in same org with active membership
      SELECT 1 FROM public.memberships m2
      WHERE m2.org_id = org_id
        AND m2.user_id = auth.uid()
        AND m2.status = 'active'
    )
  );

-- INSERT: Only org admins/owners can add members
CREATE POLICY memberships_insert ON public.memberships
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );

-- UPDATE: Admins can update, but cannot change owner role
CREATE POLICY memberships_update ON public.memberships
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  )
  WITH CHECK (
    -- Cannot demote the owner
    NOT (role = 'owner' AND user_id != auth.uid())
  );

-- DELETE: Admins can remove members (except owner)
CREATE POLICY memberships_delete ON public.memberships
  FOR DELETE
  USING (
    role != 'owner'  -- Cannot delete owner membership
    AND (
      user_id = auth.uid()  -- User can leave
      OR EXISTS (           -- Or admin can remove
        SELECT 1 FROM public.memberships m
        WHERE m.org_id = org_id
          AND m.user_id = auth.uid()
          AND m.role IN ('owner', 'admin')
          AND m.status = 'active'
      )
    )
  );

-- ============================================================================
-- SECTION 7: INVITATIONS POLICIES
-- ============================================================================

-- SELECT: Invitee can see their invitations, org admins can see org invitations
CREATE POLICY invitations_select ON public.invitations
  FOR SELECT
  USING (
    email = (SELECT email FROM auth.users WHERE id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );

-- INSERT: Only org admins can create invitations
CREATE POLICY invitations_insert ON public.invitations
  FOR INSERT
  WITH CHECK (
    invited_by_user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );

-- UPDATE: Invitee can accept/decline, admin can revoke
CREATE POLICY invitations_update ON public.invitations
  FOR UPDATE
  USING (
    email = (SELECT email FROM auth.users WHERE id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.org_id = org_id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
        AND m.status = 'active'
    )
  );

-- ============================================================================
-- SECTION 8: BOARDS POLICIES
-- ============================================================================

-- SELECT: Workspace members can view
CREATE POLICY boards_select ON public.boards
  FOR SELECT
  USING (has_workspace_access(workspace_id));

-- INSERT: Members with write access can create
CREATE POLICY boards_insert ON public.boards
  FOR INSERT
  WITH CHECK (can_write_workspace(workspace_id));

-- UPDATE: Members with write access can update
CREATE POLICY boards_update ON public.boards
  FOR UPDATE
  USING (can_write_workspace(workspace_id))
  WITH CHECK (can_write_workspace(workspace_id));

-- DELETE: Only admins/owners can delete boards
CREATE POLICY boards_delete ON public.boards
  FOR DELETE
  USING (can_manage_workspace(workspace_id));

-- ============================================================================
-- SECTION 9: COLUMNS POLICIES
-- ============================================================================

-- SELECT: Via board access
CREATE POLICY columns_select ON public.columns
  FOR SELECT
  USING (
    EXISTS(
      SELECT 1 FROM public.boards b
      WHERE b.id = board_id
      AND has_workspace_access(b.workspace_id)
    )
  );

-- INSERT: Via board write access
CREATE POLICY columns_insert ON public.columns
  FOR INSERT
  WITH CHECK (
    EXISTS(
      SELECT 1 FROM public.boards b
      WHERE b.id = board_id
      AND can_write_workspace(b.workspace_id)
    )
  );

-- UPDATE: Via board write access
CREATE POLICY columns_update ON public.columns
  FOR UPDATE
  USING (
    EXISTS(
      SELECT 1 FROM public.boards b
      WHERE b.id = board_id
      AND can_write_workspace(b.workspace_id)
    )
  )
  WITH CHECK (
    EXISTS(
      SELECT 1 FROM public.boards b
      WHERE b.id = board_id
      AND can_write_workspace(b.workspace_id)
    )
  );

-- DELETE: Via board manage access
CREATE POLICY columns_delete ON public.columns
  FOR DELETE
  USING (
    EXISTS(
      SELECT 1 FROM public.boards b
      WHERE b.id = board_id
      AND can_manage_workspace(b.workspace_id)
    )
  );

-- ============================================================================
-- SECTION 10: TASKS POLICIES
-- ============================================================================

-- SELECT: Owners/admins see all; members/viewers see only assigned tasks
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

-- INSERT: Members with write access can create
CREATE POLICY tasks_insert ON public.tasks
  FOR INSERT
  WITH CHECK (can_write_workspace(workspace_id));

-- UPDATE: Members with write access can update
CREATE POLICY tasks_update ON public.tasks
  FOR UPDATE
  USING (can_write_workspace(workspace_id))
  WITH CHECK (can_write_workspace(workspace_id));

-- DELETE: Assignees with write access can delete their tasks, admins can delete any
CREATE POLICY tasks_delete ON public.tasks
  FOR DELETE
  USING (
    can_write_workspace(workspace_id)
    AND (
      EXISTS (
        SELECT 1 FROM public.task_assignees ta
        WHERE ta.task_id = tasks.id
          AND ta.user_id = auth.uid()
      )
      OR can_manage_workspace(workspace_id)
    )
  );

-- ============================================================================
-- SECTION 11: COMMENTS POLICIES
-- ============================================================================

-- SELECT: Via assignee-scoped task visibility
CREATE POLICY comments_select ON public.comments
  FOR SELECT
  USING (can_view_task(task_id));

-- INSERT: Via task write access
CREATE POLICY comments_insert ON public.comments
  FOR INSERT
  WITH CHECK (
    EXISTS(
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
      AND can_write_workspace(t.workspace_id)
    )
  );

-- UPDATE: Only author can update their comments
CREATE POLICY comments_update ON public.comments
  FOR UPDATE
  USING (author_user_id = auth.uid())
  WITH CHECK (author_user_id = auth.uid());

-- DELETE: Author or workspace admin can delete
CREATE POLICY comments_delete ON public.comments
  FOR DELETE
  USING (
    author_user_id = auth.uid()
    OR EXISTS(
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
      AND can_manage_workspace(t.workspace_id)
    )
  );

-- ============================================================================
-- SECTION 12: AUDIT LOG POLICIES
-- ============================================================================

-- SELECT: Workspace members can view audit logs
CREATE POLICY audit_select ON public.audit_log
  FOR SELECT
  USING (has_workspace_access(workspace_id));

-- INSERT: System/service role only (no direct user insert)
-- Audit logs are created by triggers/service role

-- ============================================================================
-- SECTION 13: PROFILES POLICIES
-- ============================================================================

-- SELECT: Users can see their own profile
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT
  USING (user_id = auth.uid());

-- INSERT: Users can create their own profile
CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- UPDATE: Users can update their own profile
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- DELETE: Users can delete their own profile
CREATE POLICY profiles_delete ON public.profiles
  FOR DELETE
  USING (user_id = auth.uid());

-- ============================================================================
-- SECTION 14: COMPANY PROFILES POLICIES
-- ============================================================================

-- SELECT: Workspace members can view
CREATE POLICY company_profiles_select ON public.company_profiles
  FOR SELECT
  USING (has_workspace_access(workspace_id));

-- INSERT: Workspace admins can create
CREATE POLICY company_profiles_insert ON public.company_profiles
  FOR INSERT
  WITH CHECK (can_manage_workspace(workspace_id));

-- UPDATE: Workspace admins can update
CREATE POLICY company_profiles_update ON public.company_profiles
  FOR UPDATE
  USING (can_manage_workspace(workspace_id))
  WITH CHECK (can_manage_workspace(workspace_id));

-- DELETE: Workspace owners can delete
CREATE POLICY company_profiles_delete ON public.company_profiles
  FOR DELETE
  USING (is_workspace_owner(workspace_id));

