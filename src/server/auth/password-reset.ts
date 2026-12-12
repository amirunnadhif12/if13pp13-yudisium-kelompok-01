import { createHmac, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Database } from "../db";
import { authAccounts, authVerifications, sessions, users } from "../db/schema";
import type { AuthConfig } from "./config";
import type { SendPasswordReset } from "./email-delivery";
import { HttpError } from "./http";
import { passwordPolicy } from "./password";

export const passwordResetMinutes = 30;

export function createPasswordReset(db: Database, config: AuthConfig) {
  function identifier(token: string) {
    const digest = createHmac("sha256", config.secret).update("password-reset:" + token).digest("hex");
    return "password-reset:" + digest;
  }

  function eligibleCredential(userId: string) {
    return and(eq(authAccounts.userId, userId), eq(authAccounts.providerId, "credential"));
  }

  return {
    async request(email: string, send: SendPasswordReset) {
      const [account] = await db.select({ userId: users.id }).from(users)
        .innerJoin(authAccounts, and(eq(authAccounts.userId, users.id), eq(authAccounts.providerId, "credential")))
        .where(and(eq(users.email, email), eq(users.emailVerified, true), eq(users.frozen, false)));
      if (!account) return;

      const token = randomBytes(32).toString("base64url");
      const record = {
        identifier: identifier(token),
        value: account.userId,
        expiresAt: new Date(Date.now() + passwordResetMinutes * 60_000),
      };
      await db.insert(authVerifications).values({ id: "password-reset:" + account.userId, ...record })
        .onConflictDoUpdate({ target: authVerifications.id, set: { ...record, updatedAt: new Date() } });

      const url = new URL("/reset-password", config.origin);
      url.hash = new URLSearchParams({ token }).toString();
      await send(email, url, passwordResetMinutes);
    },

    async complete(token: string, password: string) {
      const match = () => and(
        eq(authVerifications.identifier, identifier(token)),
        gt(authVerifications.expiresAt, new Date()),
      );
      const [valid] = await db.select({ id: authVerifications.id }).from(authVerifications).where(match());
      if (!valid) throw new HttpError("INVALID_RESET_LINK");
      const hash = await passwordPolicy.hash(password);

      return db.transaction(async (tx) => {
        const [claim] = await tx.delete(authVerifications).where(match()).returning({ userId: authVerifications.value });
        if (!claim) throw new HttpError("INVALID_RESET_LINK");

        const [updated] = await tx.update(authAccounts).set({ password: hash, updatedAt: new Date() })
          .where(eligibleCredential(claim.userId)).returning({ id: authAccounts.id });
        if (!updated) throw new HttpError("INVALID_RESET_LINK");
        await tx.delete(sessions).where(eq(sessions.userId, claim.userId));
        return claim.userId;
      });
    },
  };
}
