import postgres from "postgres";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

async function migrate() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }

  console.log("Connecting to database...");
  const sql = postgres(databaseUrl, { 
    prepare: false,
    ssl: 'require',
  });

  try {
    // Read and execute migration files
    const migrationsDir = path.join(__dirname, "../drizzle");
    const files = fs.readdirSync(migrationsDir)
      .filter(f => f.endsWith(".sql"))
      .sort();

    console.log(`Found ${files.length} migration files`);

    for (const file of files) {
      console.log(`\nProcessing: ${file}`);
      const filePath = path.join(migrationsDir, file);
      const sqlContent = fs.readFileSync(filePath, "utf-8");
      
      // Split by statement breakpoint and filter empty statements
      const statements = sqlContent
        .split("--> statement-breakpoint")
        .map(s => s.trim())
        .filter(s => s.length > 0);

      for (const statement of statements) {
        try {
          await sql.unsafe(statement);
          console.log(`  ✓ Executed statement`);
        } catch (err: unknown) {
          const error = err as Error & { code?: string };
          // Ignore "already exists" errors
          if (error.code === "42P07" || error.code === "42710") {
            console.log(`  ⚠ Already exists, skipping`);
          } else {
            throw error;
          }
        }
      }
    }

    console.log("\n✅ Migrations completed successfully!");
  } catch (error) {
    console.error("\n❌ Migration failed:", error);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

migrate();

