import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { expireCookie, setSessionCookie } from "better-auth/cookies";
import { emailOTP } from "better-auth/plugins/email-otp";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../../lib/password-rules";
import type { Database } from "../db";
import { authSchema, sessions, users } from "../db/schema";
import type { AuthConfig } from "./config";
import type { SendVerificationCode } from "./email-delivery";
import { HttpError } from "./http";
import { passwordPolicy } from "./password";
import { authUser, roles, verifierUnits } from "./policy";

const sessionSeconds = 8 * 60 * 60;

export function createSessionService(db: Database, config: AuthConfig, sendCode?: SendVerificationCode) {
  const auth = betterAuth({
    secret: config.secret,
    baseURL: config.origin,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema, transaction: true }),
    user: {
      additionalFields: {
        role: { type: [...roles], input: false },
        frozen: { type: "boolean", input: false },
        emailVerificationRequired: { type: "boolean", input: false },
        verifierUnit: { type: [...verifierUnits], required: false, input: false },
        nim: { type: "string", required: false, input: false },
        studyProgramCode: { type: "string", required: false, input: false },
      },
    },
    emailAndPassword: {
      enabled: true,
      password: passwordPolicy,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    session: { expiresIn: sessionSeconds, disableSessionRefresh: true, cookieCache: { enabled: false } },
    advanced: {
      database: { joins: true },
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
          const data = await db.transaction(async (tx) => {
            const [user] = await tx.select().from(users).where(eq(users.id, ctx.body.userId)).for("update");
            if (user?.frozen) throw new APIError("FORBIDDEN", { code: "ACCOUNT_FROZEN" });
            if (!user || (user.emailVerificationRequired && !user.emailVerified)) throw new Error("Session user is unavailable");
            const now = new Date();
            if (previous) await tx.delete(sessions).where(eq(sessions.token, previous));
            const [session] = await tx.insert(sessions).values({
              id: randomUUID(), token: randomBytes(32).toString("base64url"), userId: user.id,
              expiresAt: new Date(now.getTime() + sessionSeconds * 1000), createdAt: now, updatedAt: now,
            }).returning();
            await tx.update(users).set({ lastSignInAt: now }).where(eq(users.id, user.id));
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
      const { user, session } = data;
      if (user.frozen !== false || !roles.includes(user.role) ||
        !(user.emailVerificationRequired === false || (user.emailVerificationRequired === true && user.emailVerified))) return null;
      return {
        session,
        user: { ...user, verifierUnit: user.verifierUnit ?? null, nim: user.nim ?? null, studyProgramCode: user.studyProgramCode ?? null },
      };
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
    async issue(headers: Headers, userId: string) {
      try {
        return await auth.api.issueApplicationSession({ headers, body: { userId }, returnHeaders: true });
      } catch (error) {
        if (error instanceof APIError && error.body?.code === "ACCOUNT_FROZEN") throw new HttpError("ACCOUNT_FROZEN");
        throw error;
      }
    },
    revoke(headers: Headers) {
      return auth.api.revokeApplicationSession({ headers, returnHeaders: true });
    },
  };
}

export type SessionService = ReturnType<typeof createSessionService>;
