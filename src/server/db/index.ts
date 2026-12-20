import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { relationalSchema } from "./schema";

export function connectDatabase(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    idleTimeoutMillis: process.env.NODE_ENV === "development" ? 30_000 : 10_000,
  });
  return { db: drizzle(pool, { schema: relationalSchema }), close: () => pool.end() };
}

export type Database = ReturnType<typeof connectDatabase>["db"];

export function uniqueConstraint(error: unknown): string | undefined {
  for (let cause = error; cause && typeof cause === "object";) {
    if ("code" in cause && cause.code === "23505" && "constraint" in cause && typeof cause.constraint === "string") return cause.constraint;
    if (!("cause" in cause) || cause.cause === cause) break;
    cause = cause.cause;
  }
}
