import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import type { Database } from "../db";
import { users } from "../db/schema";
import type { AuthConfig } from "./config";
import { HttpError } from "./http";

const challengeSeconds = 30 * 60;

export function createEmailVerificationChallenge(db: Database, config: AuthConfig) {
  const key = createHmac("sha256", config.secret).update("yudisium:email-otp:challenge:v1").digest();
  const name = config.secureCookies ? "__Host-yudisium_email_verification" : "yudisium_email_verification";
  const cookie = (value: string, seconds: number) => new Headers({
    "Set-Cookie": `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${config.secureCookies ? "; Secure" : ""}`,
  });

  return {
    async start(userId: string) {
      const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" })
        .setSubject(userId).setExpirationTime(`${challengeSeconds}s`).sign(key);
      return cookie(token, challengeSeconds);
    },
    clear() { return cookie("", 0); },
    async pendingUser(headers: Headers) {
      const prefix = `${name}=`;
      const matches = headers.get("cookie")?.split(";").map((part) => part.trim()).filter((part) => part.startsWith(prefix));
      if (matches?.length !== 1) throw new HttpError("EMAIL_VERIFICATION_SESSION_EXPIRED");
      let userId: string;
      try {
        const { payload } = await jwtVerify(matches[0].slice(prefix.length), key, { algorithms: ["HS256"], requiredClaims: ["sub", "exp"] });
        if (!payload.sub) throw new Error("Missing verification subject");
        userId = payload.sub;
      } catch {
        throw new HttpError("EMAIL_VERIFICATION_SESSION_EXPIRED");
      }
      const [user] = await db.select().from(users).where(eq(users.id, userId));
      if (!user?.emailVerificationRequired || user.frozen || user.emailVerified) throw new HttpError("EMAIL_VERIFICATION_SESSION_EXPIRED");
      return user;
    },
  };
}
