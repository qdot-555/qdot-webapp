import type { Config } from "drizzle-kit";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const databaseUrl = process.env.DATABASE_URL || "";
const urlWithSSL = databaseUrl.includes("?")
  ? `${databaseUrl}&sslmode=no-verify`
  : `${databaseUrl}?sslmode=no-verify`;

const config = {
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: urlWithSSL,
  },
};

export default config;

