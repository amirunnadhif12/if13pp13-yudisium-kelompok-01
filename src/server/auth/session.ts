import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import { expireCookie, setSessionCookie } from "better-auth/cookies";
import { emailOTP } from "better-auth/plugins/email-otp";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../../lib/password-rules";
import type { Database } from "../db";
import { authSchema, sessions, users } from "../db/schema";
import type { AuthConfig } from "./config";
import type { SendVerificationCode } from "./email-delivery";
import { passwordPolicy } from "./password";
import { authUser } from "./policy";

const sessionSeconds = 8 * 60 * 60;

export function createSessionService(db: Database, config: AuthConfig, sendCode?: SendVerificationCode) {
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
    plugins: [emailOTP({
      expiresIn: 300,
      allowedAttempts: 5,
      disableSignUp: true,
      storeOTP: { hash: async (otp) => createHmac("sha256", config.secret).update("yudisium:email-otp:code:v1:").update(otp).digest("hex") },
      async sendVerificationOTP({ email, otp, type }) {
        if (type !== "email-verification" || !sendCode) throw new Error("Email verification delivery unavailable");
        await sendCode(email, otp);
      },
    }), {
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
            if (!user || (user.emailVerificationRequired && !user.emailVerified)) throw new Error("Session user is unavailable");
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
      return user && (!user.emailVerificationRequired || user.emailVerified) ? { session: data.session, user } : null;
    },
    async sendVerificationCode(email: string) {
      if (!sendCode) throw new Error("Email verification delivery unavailable");
      // Better Auth's send endpoint catches delivery errors; the application reports them to the caller.
      const code = await auth.api.createVerificationOTP({ body: { email, type: "email-verification" } });
      await sendCode(email, code);
    },
    verifyEmailCode(email: string, otp: string) {
      return auth.api.verifyEmailOTP({ body: { email, otp } });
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
