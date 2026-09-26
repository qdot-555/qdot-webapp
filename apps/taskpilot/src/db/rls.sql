-- ============================================================================
-- MULTI-TENANCY ROW LEVEL SECURITY (RLS) POLICIES
-- Version: 2.0 - Workspace-aware policies
-- ============================================================================

-- ============================================================================
-- SECTION 1: DROP EXISTING POLICIES (Clean slate)
-- ============================================================================

-- Drop all policies managed by this file so it can be applied repeatedly.
DO $$
DECLARE
  policy_row RECORD;
BEGIN
  FOR policy_row IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'workspaces',
        'organizations',
        'memberships',
        'invitations',
        'boards',
        'columns',
        'tasks',
        'task_conversation_messages',
        'task_conversation_message_history',
        'task_conversation_attachment',
        'assistant_conversations',
        'assistant_messages',
        'org_chat_threads',
        'org_chat_participants',
        'org_chat_messages',
        'audit_log',
        'profiles',
        'company_profiles',
        'storage_connections',
        'storage_folder_map',
        'billing_documents',
        'billing_document_lines',
        'billing_payments',
        'billing_sequences',
        'billing_org_sequences',
        'catalogue_entries',
        'catalogue_collections'
      )
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      policy_row.policyname,
      policy_row.schemaname,
      policy_row.tablename
    );
  END LOOP;
END
$$;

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

-- Function: Check if user is an org admin (owner or admin membership)
CREATE OR REPLACE FUNCTION public.is_org_admin(org_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.org_id = org_uuid
      AND m.user_id = auth.uid()
      AND m.status = 'active'
      AND m.role IN ('owner', 'admin')
  )
$$;

-- Function: Check if user is an active org member
CREATE OR REPLACE FUNCTION public.is_org_member(org_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.org_id = org_uuid
      AND m.user_id = auth.uid()
      AND m.status = 'active'
  )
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
ALTER TABLE public.task_conversation_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_conversation_message_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_conversation_attachment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_chat_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_chat_messages ENABLE ROW LEVEL SECURITY;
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
-- SECTION 11: CONVERSATION POLICIES
-- ============================================================================

CREATE POLICY conversation_messages_select ON public.task_conversation_messages
  FOR SELECT
  USING (can_view_task(task_id));

CREATE POLICY conversation_messages_insert ON public.task_conversation_messages
  FOR INSERT
  WITH CHECK (
    EXISTS(
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
      AND can_write_workspace(t.workspace_id)
    )
  );

CREATE POLICY conversation_messages_update ON public.task_conversation_messages
  FOR UPDATE
  USING (author_user_id = auth.uid())
  WITH CHECK (author_user_id = auth.uid());

CREATE POLICY conversation_messages_delete ON public.task_conversation_messages
  FOR DELETE
  USING (
    author_user_id = auth.uid()
    OR EXISTS(
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
      AND can_manage_workspace(t.workspace_id)
    )
  );

CREATE POLICY conversation_history_select ON public.task_conversation_message_history
  FOR SELECT
  USING (can_view_task(task_id));

CREATE POLICY conversation_history_insert ON public.task_conversation_message_history
  FOR INSERT
  WITH CHECK (can_view_task(task_id));

CREATE POLICY conversation_attachment_select ON public.task_conversation_attachment
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.task_conversation_messages m
      WHERE m.id = message_id AND can_view_task(m.task_id)
    )
  );

CREATE POLICY conversation_attachment_insert ON public.task_conversation_attachment
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.task_conversation_messages m
      INNER JOIN public.tasks t ON t.id = m.task_id
      WHERE m.id = message_id AND can_write_workspace(t.workspace_id)
    )
  );

CREATE POLICY conversation_attachment_delete ON public.task_conversation_attachment
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.task_conversation_messages m
      INNER JOIN public.tasks t ON t.id = m.task_id
      WHERE m.id = message_id
        AND (
          m.author_user_id = auth.uid()
          OR can_manage_workspace(t.workspace_id)
        )
    )
  );

-- ============================================================================
-- SECTION 11b: ASSISTANT (Ask TaskPilot) POLICIES
-- ============================================================================

CREATE POLICY assistant_conversations_select ON public.assistant_conversations
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY assistant_conversations_insert ON public.assistant_conversations
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY assistant_conversations_update ON public.assistant_conversations
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY assistant_conversations_delete ON public.assistant_conversations
  FOR DELETE
  USING (user_id = auth.uid());

CREATE POLICY assistant_messages_select ON public.assistant_messages
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.assistant_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

CREATE POLICY assistant_messages_insert ON public.assistant_messages
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assistant_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

CREATE POLICY assistant_messages_update ON public.assistant_messages
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.assistant_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assistant_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

CREATE POLICY assistant_messages_delete ON public.assistant_messages
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.assistant_conversations c
      WHERE c.id = conversation_id AND c.user_id = auth.uid()
    )
  );

-- ============================================================================
-- SECTION 11c: ORG CHAT (people messaging) POLICIES
-- ============================================================================

CREATE POLICY org_chat_threads_select ON public.org_chat_threads
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.org_chat_participants p
      WHERE p.thread_id = id AND p.user_id = auth.uid()
    )
  );

CREATE POLICY org_chat_threads_insert ON public.org_chat_threads
  FOR INSERT
  WITH CHECK (created_by_user_id = auth.uid());

CREATE POLICY org_chat_threads_update ON public.org_chat_threads
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.org_chat_participants p
      WHERE p.thread_id = id AND p.user_id = auth.uid()
    )
  );

CREATE POLICY org_chat_participants_select ON public.org_chat_participants
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.org_chat_participants p2
      WHERE p2.thread_id = thread_id AND p2.user_id = auth.uid()
    )
  );

CREATE POLICY org_chat_participants_insert ON public.org_chat_participants
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.org_chat_threads t
      WHERE t.id = thread_id AND t.created_by_user_id = auth.uid()
    )
    OR user_id = auth.uid()
  );

CREATE POLICY org_chat_participants_update ON public.org_chat_participants
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY org_chat_messages_select ON public.org_chat_messages
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.org_chat_participants p
      WHERE p.thread_id = thread_id AND p.user_id = auth.uid()
    )
  );

CREATE POLICY org_chat_messages_insert ON public.org_chat_messages
  FOR INSERT
  WITH CHECK (
    author_user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.org_chat_participants p
      WHERE p.thread_id = thread_id AND p.user_id = auth.uid()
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

-- ============================================================================
-- SECTION 15: STORAGE CONNECTIONS (BYO Storage)
-- Encrypted secrets must be unreachable from client Supabase sessions.
-- App access uses DATABASE_URL (service-style). No SELECT policies on base tables.
-- ============================================================================

ALTER TABLE IF EXISTS public.storage_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storage_folder_map ENABLE ROW LEVEL SECURITY;

-- Deny all direct access to storage_connections for authenticated role
DROP POLICY IF EXISTS storage_connections_deny_all ON public.storage_connections;
CREATE POLICY storage_connections_deny_all ON public.storage_connections
  FOR ALL
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS storage_folder_map_deny_all ON public.storage_folder_map;
CREATE POLICY storage_folder_map_deny_all ON public.storage_folder_map
  FOR ALL
  USING (false)
  WITH CHECK (false);

-- Public view: org members can see non-secret connection status
GRANT SELECT ON public.storage_connections_public TO authenticated;

-- Prefer an explicit security definer function for public reads:

CREATE OR REPLACE FUNCTION public.get_storage_connection_public(org_uuid UUID)
RETURNS TABLE (
  id uuid,
  org_id uuid,
  provider text,
  status text,
  enabled boolean,
  account_email text,
  root_folder_name text,
  root_folder_url text,
  last_health_check_at timestamptz,
  last_error_code text,
  connected_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    sc.id,
    sc.org_id,
    sc.provider,
    sc.status,
    sc.enabled,
    sc.account_email,
    sc.root_folder_name,
    sc.root_folder_url,
    sc.last_health_check_at,
    sc.last_error_code,
    sc.connected_at
  FROM public.storage_connections sc
  WHERE sc.org_id = org_uuid
    AND sc.status <> 'disconnected'
    AND public.is_org_member(org_uuid)
$$;


-- ============================================================================
-- SECTION 16: BILLING AND PRODUCTS & SERVICES (drizzle/0057-0061)
-- Invoices, payments, seller bank details and the catalogue must be unreachable
-- from client Supabase sessions. App access uses DATABASE_URL (table owner,
-- bypasses RLS). Deny-all, no FORCE, same as storage_connections above.
-- ============================================================================

ALTER TABLE IF EXISTS public.billing_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.billing_document_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.billing_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.billing_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.billing_org_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.catalogue_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.catalogue_collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS billing_documents_deny_all ON public.billing_documents;
CREATE POLICY billing_documents_deny_all ON public.billing_documents
  FOR ALL
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS billing_document_lines_deny_all ON public.billing_document_lines;
CREATE POLICY billing_document_lines_deny_all ON public.billing_document_lines
  FOR ALL
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS billing_payments_deny_all ON public.billing_payments;
CREATE POLICY billing_payments_deny_all ON public.billing_payments
  FOR ALL
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS billing_sequences_deny_all ON public.billing_sequences;
CREATE POLICY billing_sequences_deny_all ON public.billing_sequences
  FOR ALL
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS billing_org_sequences_deny_all ON public.billing_org_sequences;
CREATE POLICY billing_org_sequences_deny_all ON public.billing_org_sequences
  FOR ALL
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS catalogue_entries_deny_all ON public.catalogue_entries;
CREATE POLICY catalogue_entries_deny_all ON public.catalogue_entries
  FOR ALL
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS catalogue_collections_deny_all ON public.catalogue_collections;
CREATE POLICY catalogue_collections_deny_all ON public.catalogue_collections
  FOR ALL
  USING (false)
  WITH CHECK (false);
