import { db } from "@/data/store";

/** Drizzle root DB or transaction — compatible for insert/select used by clone helpers. */
export type DbExecutor = Pick<typeof db, "insert" | "select" | "delete" | "update">;
