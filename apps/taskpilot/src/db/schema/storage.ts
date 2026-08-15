import {
  pgTable,
  uuid,
  timestamp,
  text,
  boolean,
  smallint,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organizations } from "./organizations";

export const storageConnections = pgTable(
  "storage_connections",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // google_drive
    credentialMode: text("credential_mode").notNull().default("platform_oauth"), // platform_oauth | byo_oauth_client
    status: text("status").notNull().default("pending"), // pending | connected | needs_reauth | error | disconnected
    enabled: boolean("enabled").notNull().default(false),
    fallbackToPlatform: boolean("fallback_to_platform").notNull().default(true),
    accountEmail: text("account_email"),
    accountSubject: text("account_subject"),
    clientIdEncrypted: text("client_id_encrypted"),
    clientSecretEncrypted: text("client_secret_encrypted"),
    refreshTokenEncrypted: text("refresh_token_encrypted"),
    accessTokenEncrypted: text("access_token_encrypted"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    keyVersion: smallint("key_version").notNull().default(1),
    scopes: text("scopes").array().notNull().default([]),
    rootFolderId: text("root_folder_id"),
    rootFolderName: text("root_folder_name"),
    rootFolderUrl: text("root_folder_url"),
    driveId: text("drive_id"),
    lastHealthCheckAt: timestamp("last_health_check_at", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    lastErrorMessage: text("last_error_message"),
    lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").notNull(),
    connectedAt: timestamp("connected_at", { withTimezone: true }),
    disconnectedAt: timestamp("disconnected_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_storage_connections_org").on(t.orgId),
    index("idx_storage_connections_status").on(t.status),
  ]
);

export const storageFolderMap = pgTable(
  "storage_folder_map",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => storageConnections.id, { onDelete: "cascade" }),
    // root | workspace | board | staging | customers_root | customer | customer_fy
    scopeType: text("scope_type").notNull(),
    scopeId: uuid("scope_id"),
    /** Composite scopes e.g. customer_fy = `{customerId}:{fyKey}` */
    scopeKey: text("scope_key"),
    externalFolderId: text("external_folder_id").notNull(),
    externalFolderName: text("external_folder_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_storage_folder_map_connection").on(t.connectionId),
    // Unique constraint with COALESCE is owned by drizzle/0046_file_explorer.sql
    index("idx_storage_folder_map_scope_lookup").on(t.connectionId, t.scopeType, t.scopeKey),
  ]
);
