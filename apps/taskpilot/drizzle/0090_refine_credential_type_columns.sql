-- Migration 0090: refine credential_type_columns to keep login/access credentials only
-- and seed the built-in "Custom Website" (custom-site) credential type.
--
-- Compliance/filing tracking columns (e.g. ITR Assessment Years, Status, Demand,
-- GST Annual Return Filing, PT year columns, Service Tax demand/fee splits,
-- redundant serial numbers, etc.) belong in separate compliance workflows, not
-- in the credentials vault.
--
-- Safety:
--   * Obsolete columns are ONLY deleted when no non-empty values exist in
--     credential_type_values for that column.
--   * Org-created custom types (any slug not listed below) are untouched.
--   * Re-running this migration is idempotent.

-- 1. Remove non-credential / redundant columns from known portal types (only if empty)
DELETE FROM "credential_type_columns" c
USING "credential_types" t
WHERE c."type_id" = t."id"
  AND t."slug" IN (
    'income-tax', 'tds', 'tds-correction', 'lei', 'gst', 'msme', 'epf', 'epfo',
    'esic', 'pt-gst-enrolment', 'factories-license', 'service-tax',
    'professional-tax', 'shops-establishment', 'iec', 'e-invoice',
    'trade-mark', 'seva-sindhu', 'dsc', 'fssai', 'mca'
  )
  AND (
    -- Redundant serial-number columns (the UI renders its own row index)
    LOWER(REGEXP_REPLACE(LOWER(BTRIM(c."column_name")), '[^a-z0-9]+', '', 'g')) IN ('slno', 'sno', 'serialno')
    -- Income Tax: assessment year filing & demand tracking
    OR (t."slug" = 'income-tax' AND (
      c."column_name" ~* '^AY\s*\d{4}'
      OR LOWER(BTRIM(c."column_name")) IN ('status', 'demand', 'site url')
    ))
    -- TDS: non-credential helpline / filing notes
    OR (t."slug" = 'tds' AND LOWER(BTRIM(c."column_name")) IN (
      'trace helpline number', 'for the first filing'
    ))
    -- TDS Correction: redundant site url / personal KYC not needed for login
    OR (t."slug" = 'tds-correction' AND LOWER(BTRIM(c."column_name")) IN (
      'site url', 'date of birth', 'father name'
    ))
    -- Trade Mark: personal KYC not needed for login
    OR (t."slug" = 'trade-mark' AND LOWER(BTRIM(c."column_name")) IN (
      'date of birth'
    ))
    -- GST: annual return filing tracking
    OR (t."slug" = 'gst' AND LOWER(BTRIM(c."column_name")) IN (
      'gst annual return filing'
    ))
    -- PT GST Enrolment: year-by-year tracking
    OR (t."slug" = 'pt-gst-enrolment' AND c."column_name" ~* '^\d{4}-\d{2}$')
    -- Service Tax: demand / fee / range tracking
    OR (t."slug" = 'service-tax' AND LOWER(BTRIM(c."column_name")) IN (
      'range', 'demand amount', 'department 10%', 'professional fee 15%'
    ))
    -- FSSAI: renewal date belongs in compliance tracking
    OR (t."slug" = 'fssai' AND LOWER(BTRIM(c."column_name")) IN (
      'valid upto'
    ))
  )
  AND NOT EXISTS (
    SELECT 1
    FROM "credential_type_values" v
    WHERE v."column_id" = c."id"
      AND NULLIF(BTRIM(v."value"), '') IS NOT NULL
  );

-- 2. Fix known typo on Trade Mark ("Pasword" -> "Password")
UPDATE "credential_type_columns" c
SET "column_name" = 'Password', "updated_at" = now()
FROM "credential_types" t
WHERE c."type_id" = t."id"
  AND t."slug" = 'trade-mark'
  AND c."column_name" = 'Pasword';

-- 3. Normalize all password columns to column_type = 'password', is_password_column = true
UPDATE "credential_type_columns"
SET "column_type" = 'password', "is_password_column" = true, "updated_at" = now()
WHERE "column_key" = 'password'
  AND ("column_type" <> 'password' OR "is_password_column" = false);

-- 4. Map GST Number on GST portal to applicationRefNo if it isn't already mapped
UPDATE "credential_type_columns" c
SET "column_key" = 'applicationRefNo', "updated_at" = now()
FROM "credential_types" t
WHERE c."type_id" = t."id"
  AND t."slug" = 'gst'
  AND LOWER(BTRIM(c."column_name")) = 'gst number'
  AND c."column_key" = 'custom';

-- 5. Ensure core credential columns exist for key types where they were missing
-- Helper pattern: insert only if (type_id, column_key) does not already exist.
WITH desired(slug, column_name, column_key, column_type, position, is_password_column) AS (
  VALUES
    -- Income Tax
    ('income-tax', 'Assessee Name',    'companyName',      'text',     1, false),
    ('income-tax', 'PAN / User ID',    'userIdValue',      'text',     2, false),
    ('income-tax', 'Password',         'password',         'password', 3, true),
    ('income-tax', 'Phone Number',     'phoneNumber',      'text',     4, false),
    ('income-tax', 'Email ID',         'mailId',           'email',    5, false),
    ('income-tax', 'Notes',            'notes',            'text',     6, false),
    -- GST
    ('gst',        'Company Name',     'companyName',      'text',     1, false),
    ('gst',        'GST Number',       'applicationRefNo', 'text',     2, false),
    ('gst',        'User ID',          'userIdValue',      'text',     3, false),
    ('gst',        'Password',         'password',         'password', 4, true),
    ('gst',        'Phone',            'phoneNumber',      'text',     5, false),
    ('gst',        'Email',            'mailId',           'email',    6, false),
    ('gst',        'Notes',            'notes',            'text',     7, false),
    -- TDS
    ('tds',        'Name',             'companyName',      'text',     1, false),
    ('tds',        'TAN',              'applicationRefNo', 'text',     2, false),
    ('tds',        'User ID',          'userIdValue',      'text',     3, false),
    ('tds',        'Password',         'password',         'password', 4, true),
    ('tds',        'Phone Number',     'phoneNumber',      'text',     5, false),
    ('tds',        'Email ID',         'mailId',           'email',    6, false),
    ('tds',        'Notes',            'notes',            'text',     7, false),
    -- PT GST Enrolment
    ('pt-gst-enrolment', 'Company Name', 'companyName',      'text',     1, false),
    ('pt-gst-enrolment', 'Enrolment No', 'applicationRefNo', 'text',     2, false),
    ('pt-gst-enrolment', 'User Name',    'userIdValue',      'text',     3, false),
    ('pt-gst-enrolment', 'Password',     'password',         'password', 4, true),
    ('pt-gst-enrolment', 'Mobile No',    'phoneNumber',      'text',     5, false),
    ('pt-gst-enrolment', 'Email ID',     'mailId',           'email',    6, false),
    ('pt-gst-enrolment', 'Notes',        'notes',            'text',     7, false),
    -- Professional Tax
    ('professional-tax', 'Company Name',       'companyName',      'text',     1, false),
    ('professional-tax', 'Enrolment / Reg No', 'applicationRefNo', 'text',     2, false),
    ('professional-tax', 'User ID',            'userIdValue',      'text',     3, false),
    ('professional-tax', 'Password',           'password',         'password', 4, true),
    ('professional-tax', 'Phone Number',       'phoneNumber',      'text',     5, false),
    ('professional-tax', 'Email ID',           'mailId',           'email',    6, false),
    ('professional-tax', 'Notes',              'notes',            'text',     7, false),
    -- Service Tax
    ('service-tax', 'Name',         'companyName', 'text',     1, false),
    ('service-tax', 'User Name',    'userIdValue', 'text',     2, false),
    ('service-tax', 'Password',     'password',    'password', 3, true),
    ('service-tax', 'Phone Number', 'phoneNumber', 'text',     4, false),
    ('service-tax', 'Email ID',     'mailId',      'email',    5, false),
    ('service-tax', 'Notes',        'notes',       'text',     6, false)
)
INSERT INTO "credential_type_columns" (
  "type_id", "column_name", "column_key", "column_type", "position", "is_password_column"
)
SELECT t."id", d.column_name, d.column_key, d.column_type, d.position, d.is_password_column
FROM desired d
JOIN "credential_types" t ON t."slug" = d.slug
WHERE NOT EXISTS (
  SELECT 1
  FROM "credential_type_columns" existing
  WHERE existing."type_id" = t."id"
    AND existing."column_key" = d.column_key
);

-- 6. Seed built-in "Custom Website" credential type for saving any custom site login
INSERT INTO "credential_types" ("name", "slug", "position", "site_url")
SELECT
  'Custom Website',
  'custom-site',
  COALESCE((SELECT MAX("position") FROM "credential_types"), 0) + 1,
  NULL
WHERE NOT EXISTS (
  SELECT 1 FROM "credential_types" WHERE "slug" = 'custom-site'
);

WITH custom_cols(column_name, column_key, column_type, position, is_password_column) AS (
  VALUES
    ('Site / Label',       'companyName', 'text',     1, false),
    ('Website URL',        'custom',      'url',      2, false),
    ('Username / User ID', 'userIdValue', 'text',     3, false),
    ('Password',           'password',    'password', 4, true),
    ('Phone / OTP',        'phoneNumber', 'text',     5, false),
    ('Email',              'mailId',      'email',    6, false),
    ('Notes',              'notes',       'text',     7, false)
)
INSERT INTO "credential_type_columns" (
  "type_id", "column_name", "column_key", "column_type", "position", "is_password_column"
)
SELECT t."id", d.column_name, d.column_key, d.column_type, d.position, d.is_password_column
FROM custom_cols d
JOIN "credential_types" t ON t."slug" = 'custom-site'
WHERE NOT EXISTS (
  SELECT 1
  FROM "credential_type_columns" existing
  WHERE existing."type_id" = t."id"
    AND existing."column_name" = d.column_name
);
