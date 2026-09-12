-- Migration 0054: Organization domain tables (catalogue, vendors, dsc, licenses, marketplace, employee profiles, doc register, task settings)

CREATE TABLE IF NOT EXISTS catalogue_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  workspace_id uuid,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'product',
  sku text,
  hsn text,
  primary_unit text DEFAULT 'PCS',
  selling_price text,
  selling_price_tax_mode text DEFAULT 'without',
  tax_rate text DEFAULT '18%',
  purchase_price text,
  purchase_price_tax_mode text DEFAULT 'without',
  barcode text,
  category text,
  description text,
  media jsonb DEFAULT '[]'::jsonb,
  service_duration text,
  service_location text,
  service_includes text,
  service_area text,
  service_availability text,
  service_cancellation text,
  taxable_value text,
  tax text,
  invoice_value text,
  total text,
  discount text,
  discount_mode text DEFAULT 'percentage',
  low_stock_alert text,
  show_in_online_store boolean NOT NULL DEFAULT true,
  not_for_sale boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  created_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_catalogue_items_org ON catalogue_items (org_id);
CREATE INDEX IF NOT EXISTS idx_catalogue_items_workspace ON catalogue_items (workspace_id);
CREATE INDEX IF NOT EXISTS idx_catalogue_items_category ON catalogue_items (category);
CREATE INDEX IF NOT EXISTS idx_catalogue_items_deleted_at ON catalogue_items (deleted_at);

CREATE TABLE IF NOT EXISTS catalogue_stock_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  item_id uuid NOT NULL,
  quantity integer NOT NULL,
  direction text NOT NULL DEFAULT 'in',
  reason text NOT NULL,
  reference_doc text,
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_catalogue_stock_org ON catalogue_stock_entries (org_id);
CREATE INDEX IF NOT EXISTS idx_catalogue_stock_item ON catalogue_stock_entries (item_id);
CREATE INDEX IF NOT EXISTS idx_catalogue_stock_created_at ON catalogue_stock_entries (created_at);

CREATE TABLE IF NOT EXISTS vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  workspace_id uuid,
  name text NOT NULL,
  contact_person text,
  email text,
  phone_number text,
  address text,
  gstin text,
  pan text,
  payment_terms text,
  services_provided text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vendors_org ON vendors (org_id);
CREATE INDEX IF NOT EXISTS idx_vendors_name ON vendors (name);
CREATE INDEX IF NOT EXISTS idx_vendors_gstin ON vendors (gstin);

CREATE TABLE IF NOT EXISTS dsc_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  holder_name text NOT NULL,
  designation text,
  pan text,
  issuing_authority text,
  certificate_class text DEFAULT 'class_3',
  serial_number text,
  valid_from timestamptz,
  valid_to timestamptz NOT NULL,
  token_type text DEFAULT 'usb_dongle',
  storage_location text,
  status text NOT NULL DEFAULT 'active',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dsc_org ON dsc_certificates (org_id);
CREATE INDEX IF NOT EXISTS idx_dsc_valid_to ON dsc_certificates (valid_to);
CREATE INDEX IF NOT EXISTS idx_dsc_status ON dsc_certificates (status);

CREATE TABLE IF NOT EXISTS licenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  name text NOT NULL,
  license_number text NOT NULL,
  issuing_authority text,
  issue_date timestamptz,
  expiry_date timestamptz NOT NULL,
  renewal_reminder_days integer NOT NULL DEFAULT 30,
  status text NOT NULL DEFAULT 'active',
  notes text,
  document_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_licenses_org ON licenses (org_id);
CREATE INDEX IF NOT EXISTS idx_licenses_expiry ON licenses (expiry_date);
CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses (status);

CREATE TABLE IF NOT EXISTS marketplace_orders (
  id text PRIMARY KEY,
  org_id uuid NOT NULL,
  buyer_user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'placed',
  subtotal text NOT NULL,
  tax_amount text NOT NULL DEFAULT '0.00',
  total_amount text NOT NULL,
  delivery_address jsonb NOT NULL,
  payment_choice jsonb NOT NULL,
  lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  cancel_reason text,
  cancelled_at timestamptz,
  placed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_marketplace_orders_org ON marketplace_orders (org_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_orders_buyer ON marketplace_orders (buyer_user_id);
CREATE INDEX IF NOT EXISTS idx_marketplace_orders_status ON marketplace_orders (status);
CREATE INDEX IF NOT EXISTS idx_marketplace_orders_placed_at ON marketplace_orders (placed_at);

CREATE TABLE IF NOT EXISTS employee_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  org_id uuid NOT NULL,
  employee_code text,
  designation text,
  department text,
  date_of_joining timestamptz,
  manager_user_id uuid,
  employment_type text DEFAULT 'full_time',
  emergency_contact_name text,
  emergency_contact_phone text,
  blood_group text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_employee_user_org ON employee_profiles (user_id, org_id);
CREATE INDEX IF NOT EXISTS idx_employee_org ON employee_profiles (org_id);
CREATE INDEX IF NOT EXISTS idx_employee_code ON employee_profiles (employee_code);

CREATE TABLE IF NOT EXISTS document_register (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  direction text NOT NULL DEFAULT 'inward',
  ref_no text NOT NULL,
  subject text NOT NULL,
  sender text,
  recipient text,
  entry_date timestamptz NOT NULL DEFAULT now(),
  dispatch_date timestamptz,
  delivery_mode text DEFAULT 'courier',
  tracking_number text,
  remarks text,
  attachment_url text,
  created_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_doc_register_org ON document_register (org_id);
CREATE INDEX IF NOT EXISTS idx_doc_register_direction ON document_register (direction);
CREATE INDEX IF NOT EXISTS idx_doc_register_entry_date ON document_register (entry_date);

CREATE TABLE IF NOT EXISTS org_task_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL UNIQUE,
  default_priority text NOT NULL DEFAULT 'medium',
  default_due_offset_days integer NOT NULL DEFAULT 3,
  auto_archive_done_days integer NOT NULL DEFAULT 30,
  allow_member_board_creation boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_org_task_settings_org ON org_task_settings (org_id);
