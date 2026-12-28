import { inArray, lt, sql } from "drizzle-orm";
import { connectDatabase } from "../src/server/db";
import { applicationDraftDocuments, authVerifications, sessions, yudisiumPeriods } from "../src/server/db/schema";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const { db, close } = connectDatabase(url);
  try {
    const now = new Date();
    const [expiredSessions, expiredVerifications, expiredDrafts] = await Promise.all([
      db.delete(sessions).where(lt(sessions.expiresAt, now)),
      db.delete(authVerifications).where(lt(authVerifications.expiresAt, now)),
      // Unsubmitted files stay 30 days after the period ends, in case an Admin extends it.
      db.delete(applicationDraftDocuments).where(inArray(applicationDraftDocuments.periodId,
        db.select({ id: yudisiumPeriods.id }).from(yudisiumPeriods).where(lt(yudisiumPeriods.endsAt, sql`now() - interval '30 days'`)))),
    ]);
    console.info(JSON.stringify({
      event: "AUTH_CLEANUP", sessions: expiredSessions.rowCount, verifications: expiredVerifications.rowCount, drafts: expiredDrafts.rowCount,
    }));
  } finally { await close(); }
}

main().catch(() => {
  console.error("AUTH_CLEANUP_FAILED");
  process.exitCode = 1;
});
