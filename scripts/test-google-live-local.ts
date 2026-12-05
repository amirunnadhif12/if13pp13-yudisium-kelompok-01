import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { readAuthConfig } from "../src/server/auth/config";
import { provisionStaff } from "../src/server/auth/provision";
import { connectDatabase } from "../src/server/db";

async function run() {
  const env = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
  const required = ["AUTH_ORIGIN", "AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];
  const missing = required.filter((key) => !env[key]?.trim());
  if (missing.length) {
    console.error("Missing in .env.local: " + missing.join(", "));
    return 1;
  }
  if (env.AUTH_ORIGIN !== "http://localhost:3000") {
    console.error("Local OAuth tests require AUTH_ORIGIN=http://localhost:3000");
    return 1;
  }
  const configErrors: string[] = [];
  if (!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID ?? "")) {
    configErrors.push("GOOGLE_CLIENT_ID in .env.local must be a Google OAuth client ID.");
  }
  if (Buffer.byteLength(env.AUTH_SECRET ?? "") < 32) {
    configErrors.push("AUTH_SECRET in .env.local must be at least 32 bytes.");
  }
  if (configErrors.length) {
    for (const error of configErrors) console.error(error);
    return 1;
  }
  readAuthConfig({ ...env, NODE_ENV: "test" });
  if (process.argv.includes("--check")) return 0;

  if (!existsSync(".next/BUILD_ID")) {
    console.error("Run npm run build before starting the live test.");
    return 1;
  }
  // This value is supplied by the isolated PostgreSQL runner, never read from .env.local.
  const database = new URL(process.env.YUDISIUM_TEST_DATABASE_URL ?? "");
  if (database.protocol !== "postgresql:" || database.hostname !== "127.0.0.1"
    || database.pathname !== "/yudisium_test" || database.username !== "yudisium_test" || database.search || !database.port) {
    console.error("Run this through scripts/test-backend-local.ps1 -GoogleLive.");
    return 1;
  }
  const { db, close } = connectDatabase(database.toString());
  try {
    const result = await db.execute(sql`select to_regclass('public.users') is null as fresh`);
    if (result.rows[0].fresh !== true) throw new Error("Fresh database required");
    await migrate(db, { migrationsFolder: "./drizzle" });
    if (env.AUTH_STAFF_SECRET_FILE) {
      const input: unknown = JSON.parse(readFileSync(env.AUTH_STAFF_SECRET_FILE, "utf8"));
      const result = await provisionStaff(db, input);
      console.info("Test staff accounts created: " + result.created);
    }
  } finally { await close(); }

  // Use the selected local values even if an inherited shell variable has the same name.
  const server = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "start", "--hostname", "localhost", "--port", "3000",
  ], {
    windowsHide: true,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
      AUTH_ORIGIN: env.AUTH_ORIGIN,
      AUTH_SECRET: env.AUTH_SECRET,
      GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
      DATABASE_URL: database.toString(),
      STUDY_PROGRAM_CODES: env.STUDY_PROGRAM_CODES?.trim() || "TEST",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  });
  const stop = () => { if (server.exitCode === null && server.signalCode === null) server.kill(); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const [status, signal] = await once(server, "exit");
    return signal ? 0 : status ?? 1;
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    stop();
  }
}

run().then((status) => { process.exitCode = status; }).catch(() => {
  console.error("Google live test setup failed. Check local OAuth and test database configuration.");
  process.exitCode = 1;
});
