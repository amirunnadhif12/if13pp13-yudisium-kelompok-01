import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { EncryptJWT, jwtDecrypt } from "jose";
import { z } from "zod";
import { uniqueConstraint, type Database } from "../db";
import { authAccounts, authVerifications, sessions, users } from "../db/schema";
import type { AuthConfig } from "./config";
import { exchangeFailure, googleErrorReason, verificationFailure, type GoogleIdentity, type GoogleProvider } from "./google-provider";
import { audit, HttpError, ok, redirect, responseHeaders } from "./http";
import type { SessionService } from "./session";

const ttl = 600;
const linkPage = "/dashboard/settings?bagian=tautan";
const callbackPath = "/api/auth/callback/google";
const randomToken = () => randomBytes(32).toString("base64url");
const digest = (input: string) => createHash("sha256").update(input).digest("base64url");
const tokenShape = /^[A-Za-z0-9_-]{43}$/;
const linkSchema = z.object({ userId: z.string(), sessionId: z.string() });
type Link = z.infer<typeof linkSchema>;
const stateSchema = z.object({ nonce: z.string(), verifier: z.string(), link: linkSchema.nullable() });
type OAuthError =
  "ACCOUNT_LINK_REQUIRED" | "GOOGLE_EMAIL_UNVERIFIED" | "GOOGLE_ACCOUNT_CONFLICT" |
  "OAUTH_CANCELLED" | "OAUTH_FAILED" | "LINK_SESSION_EXPIRED" | "ACCOUNT_FROZEN";

async function userFromGoogle(db: Database, identity: GoogleIdentity): Promise<{ userId: string } | { error: OAuthError }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await db.transaction(async (tx) => {
        const [known] = await tx.select({ userId: authAccounts.userId }).from(authAccounts)
          .where(and(eq(authAccounts.providerId, "google"), eq(authAccounts.accountId, identity.subject)));
        if (known) return { userId: known.userId } as const;
        const [matchingEmail] = await tx.select({ id: users.id }).from(users).where(eq(users.email, identity.email));
        if (matchingEmail) {
          const [existing] = await tx.select({ subject: authAccounts.accountId }).from(authAccounts)
            .where(and(eq(authAccounts.providerId, "google"), eq(authAccounts.userId, matchingEmail.id)));
          if (existing?.subject === identity.subject) return { userId: matchingEmail.id } as const;
          return { error: existing ? "GOOGLE_ACCOUNT_CONFLICT" : "ACCOUNT_LINK_REQUIRED" } as const;
        }
        const userId = randomUUID();
        await tx.insert(users).values({ id: userId, email: identity.email, name: identity.name, emailVerified: true, role: "mahasiswa" });
        await tx.insert(authAccounts).values({ id: randomUUID(), userId, providerId: "google", accountId: identity.subject });
        return { userId } as const;
      });
    } catch (error) {
      if (!uniqueConstraint(error) || attempt === 1) throw error;
    }
  }
  throw new Error("Failed to resolve Google account");
}

async function linkGoogle(db: Database, link: Link, identity: GoogleIdentity): Promise<OAuthError | null> {
  try {
    return await db.transaction(async (tx) => {
      const [active] = await tx.select({ email: users.email, expiresAt: sessions.expiresAt }).from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .where(and(eq(sessions.id, link.sessionId), eq(users.id, link.userId), gt(sessions.expiresAt, new Date())))
        .for("update", { of: [sessions, users] });
      if (!active || active.expiresAt.getTime() <= Date.now()) return "LINK_SESSION_EXPIRED";
      if (active.email !== identity.email) return "GOOGLE_ACCOUNT_CONFLICT";
      const [existing] = await tx.select({ subject: authAccounts.accountId }).from(authAccounts)
        .where(and(eq(authAccounts.userId, link.userId), eq(authAccounts.providerId, "google")));
      if (existing) return existing.subject === identity.subject ? null : "GOOGLE_ACCOUNT_CONFLICT";
      await tx.insert(authAccounts).values({
        id: randomUUID(), userId: link.userId, providerId: "google", accountId: identity.subject,
      });
      return null;
    });
  } catch (error) {
    if (uniqueConstraint(error)) return "GOOGLE_ACCOUNT_CONFLICT";
    throw error;
  }
}

export function createGoogleFlow(db: Database, config: AuthConfig, auth: SessionService, provider?: GoogleProvider) {
  const key = createHmac("sha256", config.secret).update("yudisium:oidc-state:v1").digest();
  const callbackURL = config.origin + callbackPath;
  const cookieName = config.secureCookies ? "__Host-yudisium_oauth" : "yudisium_oauth";
  const cookie = (value: string, seconds: number) =>
    `${cookieName}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${config.secureCookies ? "; Secure" : ""}`;
  const stateKey = (state: string) => "oidc:" + digest(state);
  const bindingKey = (binding: string) => "oidc-browser:" + digest(binding);

  return {
    async start(link: Link | null) {
      if (!provider) throw new HttpError("SERVICE_UNAVAILABLE");
      const state = randomToken();
      const browser = randomToken();
      const nonce = randomToken();
      const verifier = randomToken();
      const value = await new EncryptJWT({ nonce, verifier, link })
        .setProtectedHeader({ alg: "dir", enc: "A256GCM" }).setExpirationTime("10m").encrypt(key);
      await db.insert(authVerifications).values({
        id: stateKey(state), identifier: bindingKey(browser), value, expiresAt: new Date(Date.now() + ttl * 1000),
      });
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.search = new URLSearchParams({
        client_id: provider.clientId, redirect_uri: callbackURL, response_type: "code", scope: "openid email profile",
        state, nonce, code_challenge: digest(verifier), code_challenge_method: "S256",
      }).toString();
      return ok({ authorizationUrl: url.toString() }, 200, new Headers({ "Set-Cookie": cookie(browser, ttl) }));
    },
    async callback(request: Request, requestId: string) {
      const query = new URL(request.url).searchParams;
      const states = query.getAll("state");
      const matches = (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim())
        .filter((part) => part.startsWith(cookieName + "="));
      const state = states[0];
      const browser = matches[0]?.slice(cookieName.length + 1);
      if (states.length !== 1 || matches.length !== 1 || !tokenShape.test(state ?? "") || !tokenShape.test(browser ?? "")) {
        throw new HttpError("INVALID_OAUTH_STATE");
      }
      const codes = query.getAll("code");
      const errors = query.getAll("error");
      if (codes.length + errors.length !== 1
        || (codes.length && (codes[0].length < 1 || codes[0].length > 4096))
        || (errors.length && (errors[0].length < 1 || errors[0].length > 128))) throw new HttpError("BAD_REQUEST");
      const [record] = await db.delete(authVerifications).where(and(
        eq(authVerifications.id, stateKey(state)), eq(authVerifications.identifier, bindingKey(browser)),
        gt(authVerifications.expiresAt, new Date()),
      )).returning({ value: authVerifications.value });
      if (!record) throw new HttpError("INVALID_OAUTH_STATE");
      let flow: z.infer<typeof stateSchema>;
      try {
        const { payload } = await jwtDecrypt(record.value, key, { keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"], requiredClaims: ["exp"] });
        flow = stateSchema.parse(payload);
      } catch { throw new HttpError("INVALID_OAUTH_STATE"); }

      const cookies = new Headers({ "Set-Cookie": cookie("", 0) });
      const failure = (code: OAuthError, diagnostic?: {
        stage: "authorization_response" | "token_exchange" | "id_token_validation";
        reason: string;
        status?: number;
      }) => {
        audit(code, requestId, undefined, diagnostic);
        return redirect((flow.link ? linkPage + "&" : "/sign-in?") + "authError=" + code, cookies);
      };
      if (flow.link) {
        const current = await auth.current(request.headers);
        if (current?.session.id !== flow.link.sessionId || current.user.id !== flow.link.userId) return failure("LINK_SESSION_EXPIRED");
      }

      if (errors.length) {
        const reason = googleErrorReason(errors[0]);
        return failure(reason === "access_denied" ? "OAUTH_CANCELLED" : "OAUTH_FAILED", { stage: "authorization_response", reason });
      }
      if (!provider) throw new HttpError("SERVICE_UNAVAILABLE");

      let token: string;
      try {
        token = await provider.exchange(codes[0], flow.verifier, callbackURL);
      } catch (error) {
        return failure("OAUTH_FAILED", { stage: "token_exchange", ...exchangeFailure(error) });
      }
      let identity: GoogleIdentity;
      try {
        identity = await provider.verify(token, flow.nonce);
      } catch (error) {
        return failure("OAUTH_FAILED", { stage: "id_token_validation", reason: verificationFailure(error) });
      }
      if (!identity.emailVerified) return failure("GOOGLE_EMAIL_UNVERIFIED");
      if (flow.link) {
        const failureCode = await linkGoogle(db, flow.link, identity);
        if (failureCode) return failure(failureCode);
        audit("GOOGLE_LINKED", requestId, flow.link.userId);
        return redirect(linkPage + "&status=linked", cookies);
      }

      const result = await userFromGoogle(db, identity);
      if ("error" in result) return failure(result.error);
      const issued = await auth.issue(request.headers, result.userId).catch((error: unknown) => {
        if (error instanceof HttpError && error.code === "ACCOUNT_FROZEN") return null;
        throw error;
      });
      if (!issued) return failure("ACCOUNT_FROZEN");
      audit("GOOGLE_SIGNED_IN", requestId, result.userId);
      const headers = responseHeaders(issued.headers);
      for (const value of cookies.getSetCookie()) headers.append("Set-Cookie", value);
      return redirect(issued.response.nextPath, headers);
    },
  };
}
