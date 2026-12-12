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

type LocalUserInput = Pick<typeof users.$inferInsert, "name" | "email" | "role" | "verifierUnit" | "verifierStudyProgramCode" | "emailVerificationRequired"> & {
  passwordHash: string;
};

export async function insertLocalUser(tx: Parameters<Parameters<Database["transaction"]>[0]>[0], { passwordHash, ...input }: LocalUserInput) {
  const id = randomUUID();
  const [user] = await tx.insert(users).values({ id, ...input }).returning();
  await tx.insert(authAccounts).values({
    id: randomUUID(), accountId: id, userId: id, providerId: "credential", password: passwordHash,
  });
  return user;
}

export function createLocalUser(db: Database, input: LocalUserInput) {
  return db.transaction((tx) => insertLocalUser(tx, input));
}
