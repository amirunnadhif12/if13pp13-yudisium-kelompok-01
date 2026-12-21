import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { connectDatabase } from "../src/server/db";
import { authAccounts, users } from "../src/server/db/schema";
import { passwordPolicy } from "../src/server/auth/password";
import type { VerifierUnit } from "../src/lib/auth-types";

const projectRef = "ptmflrqelxjewxsfprzd";
const demoId = "us05-demo-verifier";
const email = "verifikator-us05-demo@example.test";
const password = "Us05-Demo-Verifikator-146!";

async function main() {
  const connection = process.env.DATABASE_URL;
  if (!connection) throw new Error("DATABASE_URL is required.");
  const url = new URL(connection);
  if (process.env.NODE_ENV === "production" || !url.hostname.endsWith(".pooler.supabase.com")
    || decodeURIComponent(url.username) !== `postgres.${projectRef}`) throw new Error("Target must be the approved Supabase development project.");
  const { db, close } = connectDatabase(connection);
  try {
    const [existing] = await db.select({ id: users.id, role: users.role, verifierUnit: users.verifierUnit })
      .from(users).where(and(eq(users.id, demoId), eq(users.email, email)));
    if (!existing) {
      const [emailOwner] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
      const [idOwner] = await db.select({ id: users.id }).from(users).where(eq(users.id, demoId));
      if (emailOwner || idOwner) throw new Error("Demo email or ID is already used.");
      await db.transaction(async (tx) => {
        await tx.insert(users).values({ id: demoId, name: "Verifikator Demo US-05", email, emailVerified: true, role: "verifikator", verifierUnit: "perpustakaan" satisfies VerifierUnit });
        await tx.insert(authAccounts).values({
          id: "us05-demo-auth-account", userId: demoId, providerId: "credential", accountId: demoId,
          password: await passwordPolicy.hash(password),
        });
      });
      console.log(JSON.stringify({ created: true, email, password, unit: "perpustakaan" }));
      return;
    }
    const [credential] = await db.select({ id: authAccounts.id }).from(authAccounts)
      .where(and(eq(authAccounts.userId, demoId), eq(authAccounts.providerId, "credential")));
    if (existing.role !== "verifikator" || existing.verifierUnit !== "perpustakaan" || !credential) throw new Error("Demo account is incomplete or has conflicting role.");
    console.log(JSON.stringify({ created: false, email, password, unit: "perpustakaan" }));
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error("US05_DEMO_VERIFIER_PROVISION_FAILED", error instanceof Error ? error.message : "");
  process.exitCode = 1;
});
