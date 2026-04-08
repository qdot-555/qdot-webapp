import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

// Modify DATABASE_URL to disable SSL certificate verification for drizzle-kit
const databaseUrl = process.env.DATABASE_URL!;
const urlWithSSL = databaseUrl.includes('?')
  ? `${databaseUrl}&sslmode=no-verify`
  : `${databaseUrl}?sslmode=no-verify`;

export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: urlWithSSL,
  },
});

