DO $$
DECLARE
  org_id uuid := gen_random_uuid();
  board_id uuid := gen_random_uuid();
  todo_id uuid := gen_random_uuid();
  inprog_id uuid := gen_random_uuid();
  done_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO organizations(id, name) VALUES (org_id, 'Demo Org');
  INSERT INTO boards(id, org_id, name) VALUES (board_id, org_id, 'Demo Board');
  INSERT INTO columns(id, board_id, name, position) VALUES
    (todo_id, board_id, 'To Do', 0),
    (inprog_id, board_id, 'In Progress', 1),
    (done_id, board_id, 'Done', 2);
  INSERT INTO tasks(org_id, board_id, column_id, title, position) VALUES
    (org_id, board_id, todo_id, 'Design wireframes', 0),
    (org_id, board_id, todo_id, 'Draft PRD', 1),
    (org_id, board_id, inprog_id, 'Build auth flow', 0),
    (org_id, board_id, done_id, 'Set up repo', 0);
  RAISE NOTICE 'Seeded board_id: %', board_id;
END $$;

