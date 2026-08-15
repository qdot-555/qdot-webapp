-- Ensure every board has a To Do column (column_kind = 'backlog').
-- 1) Promote existing To Do / Todo / Backlog-named columns that are not already backlog or done.
-- 2) Insert a To Do column at position 0 on boards that still have none (shift others +1).

UPDATE columns
SET column_kind = 'backlog'
WHERE column_kind IS DISTINCT FROM 'backlog'
  AND column_kind IS DISTINCT FROM 'done'
  AND lower(trim(name)) IN ('to do', 'todo', 'to-do', 'backlog');

UPDATE columns c
SET position = c.position + 1
WHERE NOT EXISTS (
  SELECT 1
  FROM columns x
  WHERE x.board_id = c.board_id
    AND x.column_kind = 'backlog'
);

INSERT INTO columns (id, board_id, name, column_kind, position, quick_add_enabled)
SELECT
  gen_random_uuid(),
  b.id,
  'To Do',
  'backlog',
  0,
  true
FROM boards b
WHERE NOT EXISTS (
  SELECT 1
  FROM columns c
  WHERE c.board_id = b.id
    AND c.column_kind = 'backlog'
);
