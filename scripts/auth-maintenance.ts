import { lt } from "drizzle-orm";
import { connectDatabase } from "../src/server/db";
import { authVerifications, sessions } from "../src/server/db/schema";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const { db, close } = connectDatabase(url);
  try {
    const now = new Date();
    const [expiredSessions, expiredVerifications] = await Promise.all([
      db.delete(sessions).where(lt(sessions.expiresAt, now)),
      db.delete(authVerifications).where(lt(authVerifications.expiresAt, now)),
    ]);
    console.info(JSON.stringify({
      event: "AUTH_CLEANUP", sessions: expiredSessions.rowCount, verifications: expiredVerifications.rowCount,
    }));
  } finally { await close(); }
}

main().catch(() => {
  console.error("AUTH_CLEANUP_FAILED");
  process.exitCode = 1;
});
