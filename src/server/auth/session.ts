import { randomBytes, randomUUID } from "node:crypto";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import { expireCookie, setSessionCookie } from "better-auth/cookies";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../../lib/password-rules";
import type { Database } from "../db";
import { authSchema, sessions, users } from "../db/schema";
import type { AuthConfig } from "./config";
import { passwordPolicy } from "./password";
import { authUser } from "./policy";

const sessionSeconds = 8 * 60 * 60;

export function createSessionService(db: Database, config: AuthConfig) {
  const auth = betterAuth({
    secret: config.secret,
    baseURL: config.origin,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema, transaction: true }),
    emailAndPassword: {
      enabled: true,
      password: passwordPolicy,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    session: { expiresIn: sessionSeconds, disableSessionRefresh: true, cookieCache: { enabled: false } },
    advanced: {
      // Configure the complete cookie name ourselves because the default prefix is __Secure-.
      useSecureCookies: false,
      defaultCookieAttributes: { secure: config.secureCookies, httpOnly: true, sameSite: "lax", path: "/" },
      cookies: { session_token: { name: config.secureCookies ? "__Host-yudisium_session" : "yudisium_session" } },
    },
    logger: { disabled: true },
    plugins: [{
      id: "yudisium-session",
      endpoints: {
        issueApplicationSession: createAuthEndpoint("/internal/application-session", {
          method: "POST",
          body: z.object({ userId: z.string() }),
        }, async (ctx) => {
          const cookie = ctx.context.authCookies.sessionToken;
          const previous = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
          const now = new Date();
          const data = await db.transaction(async (tx) => {
            const [user] = await tx.select().from(users).where(eq(users.id, ctx.body.userId));
            if (!user) throw new Error("Session user disappeared");
            if (previous) await tx.delete(sessions).where(eq(sessions.token, previous));
            const [session] = await tx.insert(sessions).values({
              id: randomUUID(), token: randomBytes(32).toString("base64url"), userId: user.id,
              expiresAt: new Date(now.getTime() + sessionSeconds * 1000), createdAt: now, updatedAt: now,
            }).returning();
            return { user, session };
          });
          await setSessionCookie(ctx, data, false);
          return ctx.json(authUser(data.user));
        }),
        revokeApplicationSession: createAuthEndpoint("/internal/application-session/revoke", {
          method: "POST",
        }, async (ctx) => {
          const cookie = ctx.context.authCookies.sessionToken;
          const token = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
          if (token) await db.delete(sessions).where(eq(sessions.token, token));
          expireCookie(ctx, cookie);
          return ctx.json(null);
        }),
      },
    }],
  });

  // Only these server methods are used. The generic Better Auth handler is never mounted.
  return {
    async password() { return (await auth.$context).password; },
    async current(headers: Headers) {
      const data = await auth.api.getSession({ headers, query: { disableCookieCache: true, disableRefresh: true } });
      if (!data) return null;
      const [user] = await db.select().from(users).where(eq(users.id, data.session.userId));
      return user ? { session: data.session, user } : null;
    },
    issue(headers: Headers, userId: string) {
      return auth.api.issueApplicationSession({ headers, body: { userId }, returnHeaders: true });
    },
    revoke(headers: Headers) {
      return auth.api.revokeApplicationSession({ headers, returnHeaders: true });
    },
  };
}

export type SessionService = ReturnType<typeof createSessionService>;
