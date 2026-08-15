-- Ensure every board has a Done column (column_kind = 'done').
-- 1) Promote existing Done/Completed-named columns that are still 'active'.
-- 2) Insert a Done column on boards that still have none.
-- 3) Stamp completed_at for tasks already sitting in a done column.

UPDATE columns
SET column_kind = 'done'
WHERE column_kind IS DISTINCT FROM 'done'
  AND lower(trim(name)) IN ('done', 'completed', 'complete', 'closed');

INSERT INTO columns (id, board_id, name, column_kind, position, quick_add_enabled)
SELECT
  gen_random_uuid(),
  b.id,
  'Done',
  'done',
  COALESCE((SELECT MAX(c.position) FROM columns c WHERE c.board_id = b.id), -1) + 1,
  true
FROM boards b
WHERE NOT EXISTS (
  SELECT 1
  FROM columns c
  WHERE c.board_id = b.id
    AND c.column_kind = 'done'
);

UPDATE tasks t
SET completed_at = COALESCE(t.completed_at, t.updated_at, t.created_at)
FROM columns c
WHERE c.id = t.column_id
  AND c.column_kind = 'done'
  AND t.completed_at IS NULL;
