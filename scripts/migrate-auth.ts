import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connectDatabase } from "../src/server/db";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  if (!process.argv.includes("--apply")) throw new Error("Explicit migration consent is required");
  const { db, close } = connectDatabase(url);
  try { await migrate(db, { migrationsFolder: "./drizzle" }); }
  finally { await close(); }
  console.info("AUTH_MIGRATION_APPLIED");
}

main().catch(() => {
  console.error("AUTH_MIGRATION_FAILED");
  process.exitCode = 1;
});
