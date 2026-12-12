import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { users } from "../../src/server/db/schema";
import { verifierUnits } from "../../src/server/auth/policy";
import type { AuthRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import { assertContract } from "./api-contract";

export const origin = "http://localhost:3000";
export const password = "Fixture!ExactPasswordé";
export const students = { first: "one@example.test", second: "two@example.test" };
export const staff = [
  { name: "Admin", email: "admin@example.test", role: "admin", verifierUnit: null, password: randomPassword() },
  ...verifierUnits.map((unit) => ({
    name: unit, email: unit + "@example.test", role: "verifikator", verifierUnit: unit, password: randomPassword(),
  })),
];

function randomPassword() { return randomBytes(32).toString("base64url"); }
export function cookies(response: Response): string[] {
  return response.headers.getSetCookie().map((header) => header.split(";")[0]);
}

const locations = {
  signUp: ["/api/auth/sign-up", "POST"], signIn: ["/api/auth/sign-in", "POST"],
  verifyEmail: ["/api/auth/email/verify", "POST"], resendEmailCode: ["/api/auth/email/resend", "POST"],
  requestPasswordReset: ["/api/auth/password/request-reset", "POST"], resetPassword: ["/api/auth/password/reset", "POST"],
  me: ["/api/auth/me", "GET"], profile: ["/api/students/me/profile", "PUT"], logout: ["/api/auth/logout", "POST"],
  googleAuthorize: ["/api/auth/google/authorize", "POST"], googleLink: ["/api/auth/google/link", "POST"],
  googleCallback: ["/api/auth/callback/google", "GET"],
} as const;

export function createClient(routes: AuthRoutes, codes?: Map<string, string>) {
  const client = async (name: keyof AuthRoutes, status: number | readonly number[], opts: { input?: unknown; cookies?: string[]; query?: string; origin?: string; contentType?: string; verify?: boolean } = {}): Promise<Response> => {
    const [path, method] = locations[name];
    const headers = new Headers();
    if (opts.cookies) headers.set("Cookie", opts.cookies.join("; "));
    if (method !== "GET") {
      headers.set("Origin", opts.origin ?? origin);
      headers.set("Content-Type", opts.contentType ?? "application/json");
    }
    const response = await routes[name](new Request(origin + path + (opts.query ?? ""), {
      method, headers, body: method === "GET" ? undefined : JSON.stringify(opts.input ?? {}),
    }));
    assert.ok(typeof status === 'number' ? response.status === status : status.includes(response.status), await response.clone().text());
    await assertContract(path, method, response);
    if (name === "signUp" && response.status === 201 && codes && opts.verify !== false) {
      const code = codes.get((opts.input as { email: string }).email.trim().toLowerCase());
      assert.ok(code);
      await client("verifyEmail", 200, { input: { code }, cookies: cookies(response) });
    }
    return response;
  };
  return client;
}
export type Client = ReturnType<typeof createClient>;

export async function signIn(client: Client, email = students.first, credential = password, old?: string[]) {
  const response = await client("signIn", 200, { input: { email, password: credential }, cookies: old });
  return { session: cookies(response), data: (await response.json()).data, response };
}

export async function userByEmail(db: Database, email: string) {
  const [row] = await db.select().from(users).where(eq(users.email, email));
  return row;
}
