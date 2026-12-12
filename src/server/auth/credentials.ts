import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Database } from "../db";
import { authAccounts, users } from "../db/schema";
import { dummyHash } from "./password";
import type { SessionService } from "./session";

export async function verifyLocalPassword(db: Database, auth: SessionService, userId: string | undefined, password: string) {
  const [account] = await db.select({ hash: authAccounts.password }).from(authAccounts)
    .where(and(eq(authAccounts.userId, userId ?? ""), eq(authAccounts.providerId, "credential")));
  const matches = await (await auth.password()).verify({ hash: account?.hash ?? dummyHash, password });
  return Boolean(userId && account?.hash && matches);
}

export async function createLocalUser(db: Database, input: {
  name: string; email: string; passwordHash: string; emailVerificationRequired?: boolean;
} & ({ role: "mahasiswa" | "admin"; verifierUnit: null } | {
  role: "verifikator"; verifierUnit: NonNullable<typeof users.$inferSelect.verifierUnit>;
})) {
  const id = randomUUID();
  return db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({
      id, name: input.name, email: input.email, role: input.role, verifierUnit: input.verifierUnit,
      emailVerificationRequired: input.emailVerificationRequired,
    }).returning();
    await tx.insert(authAccounts).values({
      id: randomUUID(), accountId: id, userId: id, providerId: "credential", password: input.passwordHash,
    });
    return user;
  });
}
