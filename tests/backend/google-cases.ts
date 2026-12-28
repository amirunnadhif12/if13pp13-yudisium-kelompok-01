import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { TestContext } from "node:test";
import { and, eq } from "drizzle-orm";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import type { AuthConfig } from "../../src/server/auth/config";
import { makeGoogleVerifier, type GoogleProvider } from "../../src/server/auth/google-provider";
import type { AuthMetaRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import { authAccounts, authVerifications, users } from "../../src/server/db/schema";
import { assertContract } from "./api-contract";
import { cookies, origin, password, signIn, staff, students, userByEmail, type Client } from "./fixture";

type Flow = { url: URL; cookies: string[] };
type Identity = { email: string; sub: string; verified?: boolean };
const clientId = "test-client.apps.googleusercontent.com";
const digest = (text: string) => createHash("sha256").update(text).digest("base64url");

export async function mockGoogle(config: AuthConfig) {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: "test" }] });
  const exchanges = new Map<string, { token: string; challenge: string; duringExchange?: () => Promise<void> }>();
  const calls = new Map<string, number>();
  let count = 0;
  const provider: GoogleProvider = {
    clientId, verify: makeGoogleVerifier(clientId, keys),
    async exchange(code, verifier, uri) {
      assert.equal(uri, config.origin + "/api/auth/callback/google");
      const exchange = exchanges.get(code);
      assert.ok(exchange);
      assert.equal(digest(verifier), exchange.challenge);
      calls.set(code, (calls.get(code) ?? 0) + 1);
      await exchange.duringExchange?.();
      return exchange.token;
    },
  };
  return {
    provider, calls,
    onExchange(code: string, action: () => Promise<void>) {
      const exchange = exchanges.get(code);
      assert.ok(exchange);
      exchange.duringExchange = action;
    },
    async code(flow: Flow, identity: Identity, corrupt?: "nonce" | "signature" | "issuer" | "audience" | "expiry" | "azp",
      timestamps?: { issuedAt: number; expiresAt: number }) {
      const code = "fake-code-" + count++;
      const payload: JWTPayload = {
        name: "Nama Google", email: identity.email, email_verified: identity.verified ?? true,
        nonce: corrupt === "nonce" ? "nonce-wrong" : flow.url.searchParams.get("nonce"),
      };
      if (corrupt === "azp") payload.azp = "another-application";
      const token = await new SignJWT(payload).setProtectedHeader({ alg: "RS256", kid: "test" })
        .setIssuer(corrupt === "issuer" ? "https://other.example.test" : "https://accounts.google.com")
        .setAudience(corrupt === "audience" ? "wrong-client" : clientId)
        .setSubject(identity.sub).setIssuedAt(timestamps?.issuedAt)
        .setExpirationTime(timestamps?.expiresAt ?? (corrupt === "expiry" ? "-10s" : "5m")).sign(privateKey);
      const parts = token.split(".");
      if (corrupt === "signature") parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
      exchanges.set(code, { token: parts.join("."), challenge: flow.url.searchParams.get("code_challenge")! });
      return code;
    },
  };
}

export async function googleCases(
  t: TestContext, db: Database, client: Client, mock: Awaited<ReturnType<typeof mockGoogle>>,
  googleLinkStatus: AuthMetaRoutes["googleLinkStatus"],
) {
  const newGoogle = { email: "google-only@example.test", sub: "new-google" };
  async function linkStatus(session: string[]) {
    const path = "/api/auth/google/link-status";
    const response = await googleLinkStatus(new Request(origin + path, { headers: { Cookie: session.join("; ") } }));
    assert.equal(response.status, 200);
    await assertContract(path, "GET", response);
    return (await response.json()).data;
  }
  async function start(localCookies?: string[], localPassword?: string): Promise<Flow> {
    const response = localCookies
      ? await client("googleLink", 200, { cookies: localCookies, input: { password: localPassword } })
      : await client("googleAuthorize", 200);
    const url = new URL((await response.json()).data.authorizationUrl);
    assert.equal(url.origin, "https://accounts.google.com");
    assert.equal(url.searchParams.get("redirect_uri"), origin + "/api/auth/callback/google");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.ok(url.searchParams.get("nonce"));
    return { url, cookies: cookies(response) };
  }
  const callback = (flow: Flow, code: string, status: number | readonly number[] = 303, localCookies: string[] = []) =>
    client("googleCallback", status, { cookies: [...flow.cookies, ...localCookies], query: "?state=" + flow.url.searchParams.get("state") + "&code=" + code });

  await t.test("new Google user, exact browser binding and atomic callback consumption", async () => {
    const flow = await start();
    const code = await mock.code(flow, newGoogle);
    await client("googleCallback", 400, { query: "?state=" + flow.url.searchParams.get("state") + "&code=" + code });
    const results = await Promise.all([callback(flow, code, [303, 400]), callback(flow, code, [303, 400])]);
    assert.equal(mock.calls.get(code), 1);
    assert.deepEqual(results.map((response) => response.status).sort(), [303, 400]);
    const failed = results.find((response) => response.status === 400)!;
    assert.equal((await failed.json()).error.code, "INVALID_OAUTH_STATE");
    const succeeded = results.find((response) => response.status === 303)!;
    assert.equal(succeeded.headers.get("Location"), "/onboarding");
    const session = cookies(succeeded).filter((value) => value.startsWith("yudisium_session="));
    assert.deepEqual(await linkStatus(session), { canLinkGoogle: false, hasLocalPassword: false, googleLinked: true });
    const me = await client("me", 200, { cookies: session });
    const account = (await me.json()).data;
    assert.equal(account.role, "mahasiswa");
    assert.equal(account.profileComplete, false);
    const onboarding = await client("profile", 200, { cookies: session, input: {
      name: "Mahasiswa Google", nim: "3022510204", studyProgramCode: "SI",
    } });
    const profile = (await onboarding.json()).data;
    assert.equal(profile.id, account.id);
    assert.equal(profile.profileComplete, true);
    assert.equal((await userByEmail(db, newGoogle.email)).nim, "3022510204");
    await client("me", 200, { cookies: session });
    await client("signUp", 409, { input: { name: "Duplicate", email: newGoogle.email, password } });
    await client("signIn", 401, { input: { email: newGoogle.email, password } });
  });

  await t.test("frozen Google accounts cannot create a new session", async () => {
    const account = await userByEmail(db, newGoogle.email);
    await db.update(users).set({ frozen: true }).where(eq(users.id, account.id));
    try {
      const flow = await start();
      const result = await callback(flow, await mock.code(flow, newGoogle));
      assert.equal(result.headers.get("location"), "/sign-in?authError=ACCOUNT_FROZEN");
      assert.ok(!cookies(result).some((cookie) => cookie.startsWith("yudisium_session=")));
    } finally {
      await db.update(users).set({ frozen: false }).where(eq(users.id, account.id));
    }
  });

  await t.test("invalid token claims, unverified email, cancellation and expired state leave users untouched", async () => {
    for (const invalid of ["nonce", "signature", "issuer", "audience", "expiry", "azp"] as const) {
      const identity = { email: invalid + "@example.test", sub: invalid };
      const flow = await start();
      const result = await callback(flow, await mock.code(flow, identity, invalid));
      assert.equal(result.headers.get("location"), "/sign-in?authError=OAUTH_FAILED");
      assert.equal(await userByEmail(db, identity.email), undefined);
    }
    const unverified = { email: "unverified@example.test", sub: "unverified", verified: false };
    const flow = await start();
    assert.equal((await callback(flow, await mock.code(flow, unverified))).headers.get("location"), "/sign-in?authError=GOOGLE_EMAIL_UNVERIFIED");
    assert.equal(await userByEmail(db, unverified.email), undefined);
    const cancelled = await start();
    const result = await client("googleCallback", 303, { cookies: cancelled.cookies, query:
      "?state=" + cancelled.url.searchParams.get("state") + "&error=access_denied&error_description=internal" });
    assert.equal(result.headers.get("Location"), "/sign-in?authError=OAUTH_CANCELLED");
    const expired = await start();
    const id = "oidc:" + digest(expired.url.searchParams.get("state")!);
    await db.update(authVerifications).set({ expiresAt: new Date(0) }).where(eq(authVerifications.id, id));
    await callback(expired, await mock.code(expired, unverified), 400);
  });

  await t.test("Google callback logs failure stages without provider input", async (test) => {
    const log = test.mock.method(console, "info", () => {});
    const marker = "provider-input-must-not-appear";
    const identity = { email: "failed-google@example.test", sub: "failed-google" };
    const rejected = await start();
    const providerError = await client("googleCallback", 303, { cookies: rejected.cookies, query:
      "?state=" + rejected.url.searchParams.get("state") + "&error=" + marker });
    const noExchange = await start();
    const code = await mock.code(noExchange, identity);
    mock.onExchange(code, async () => { throw new Error(marker); });
    const exchangeError = await callback(noExchange, code);
    const badNonce = await start();
    const verifyError = await callback(badNonce, await mock.code(badNonce, identity, "nonce"));

    for (const result of [providerError, exchangeError, verifyError]) {
      assert.equal(result.headers.get("location"), "/sign-in?authError=OAUTH_FAILED");
    }
    const entries = log.mock.calls.map(({ arguments: [value] }) => String(value));
    assert.ok(entries.every((entry) => !entry.includes(marker) && !entry.includes(code)));
    const failures = entries.map((entry) => JSON.parse(entry)).filter((entry) => entry.event === "OAUTH_FAILED");
    assert.deepEqual(failures.map(({ stage, reason }) => [stage, reason]), [
      ["authorization_response", "unknown_provider_error"],
      ["token_exchange", "unexpected_error"],
      ["id_token_validation", "nonce_mismatch"],
    ]);
    assert.equal(await userByEmail(db, identity.email), undefined);
  });

  await t.test("Google tolerates a small future iat and enforces age and expiry boundaries", async (test) => {
    const now = Math.floor(Date.now() / 1000);
    test.mock.timers.enable({ apis: ["Date"], now: now * 1000 });
    for (const [label, issuedAt, expiresAt, accepted] of [
      ["within-skew", now + 3, now + 600, true],
      ["beyond-skew", now + 4, now + 600, false],
      ["too-old", now - 3601, now + 600, false],
      ["expired-now", now - 600, now, false],
    ] as const) {
      const identity = { email: `google-${label}@example.test`, sub: label };
      const flow = await start();
      const result = await callback(flow, await mock.code(flow, identity, undefined, { issuedAt, expiresAt }));
      assert.equal(result.headers.get("location"), accepted ? "/onboarding" : "/sign-in?authError=OAUTH_FAILED");
      assert.equal(Boolean(await userByEmail(db, identity.email)), accepted);
      if (accepted) await client("me", 200, { cookies: cookies(result) });
    }
  });

  await t.test("explicit linking and fresh Google login preserve one account for every role and verifier unit", async () => {
    const people = [
      { email: students.first, password, role: "mahasiswa", unit: null, dashboard: "/dashboard/mahasiswa" },
      ...staff.map((user) => ({
        email: user.email, password: user.password, role: user.role, unit: user.verifierUnit,
        dashboard: user.verifierUnit ? "/dashboard/verifikator/" + user.verifierUnit : "/dashboard/admin",
      })),
    ];
    await client("googleLink", 401, { input: { password } });
    for (const [index, user] of people.entries()) {
      const before = await userByEmail(db, user.email);
      const identity = { email: user.email, sub: "linked-" + index };
      const implicit = await start();
      const implicitResponse = await callback(implicit, await mock.code(implicit, identity));
      assert.equal(implicitResponse.headers.get("location"), "/sign-in?authError=ACCOUNT_LINK_REQUIRED");
      const local = await signIn(client, user.email, user.password);
      assert.deepEqual(await linkStatus(local.session), { canLinkGoogle: true, hasLocalPassword: true, googleLinked: false });
      await client("googleLink", 403, { cookies: local.session, input: { password: "incorrect" } });
      const explicit = await start(local.session, user.password);
      const differentSession = await signIn(client, user.email, user.password);
      const refused = await callback(explicit, await mock.code(explicit, identity), 303, differentSession.session);
      assert.equal(refused.headers.get("location"), "/dashboard/settings?bagian=tautan&authError=LINK_SESSION_EXPIRED");
      const retry = await start(local.session, user.password);
      const linked = await callback(retry, await mock.code(retry, identity), 303, local.session);
      assert.equal(linked.headers.get("location"), "/dashboard/settings?bagian=tautan&status=linked");
      assert.deepEqual(await linkStatus(local.session), { canLinkGoogle: false, hasLocalPassword: true, googleLinked: true });
      await client("me", 200, { cookies: local.session });
      const after = await userByEmail(db, user.email);
      assert.equal(after.role, user.role);
      assert.equal(after.verifierUnit, user.unit);
      assert.equal(after.name, before.name);
      assert.equal(after.emailVerified, before.emailVerified);
      assert.equal(after.updatedAt.getTime(), before.updatedAt.getTime());
      await client("googleLink", 409, { cookies: local.session, input: { password: user.password } });
      await client("logout", 204, { cookies: local.session });
      await client("me", 401, { cookies: local.session });
      const next = await start();
      const googleLogin = await callback(next, await mock.code(next, identity));
      assert.equal(googleLogin.headers.get("location"), user.dashboard);
      const { data } = await (await client("me", 200, { cookies: cookies(googleLogin) })).json();
      assert.equal(data.id, local.data.id);
      assert.equal(data.id, before.id);
      assert.equal(data.role, user.role);
      assert.equal(data.verifierUnit, user.unit);
      const matchingUsers = await db.select({ id: users.id }).from(users).where(eq(users.email, identity.email));
      assert.deepEqual(matchingUsers, [{ id: before.id }]);
      const links = await db.select().from(authAccounts).where(and(
        eq(authAccounts.providerId, "google"), eq(authAccounts.accountId, identity.sub),
      ));
      assert.equal(links.length, 1);
      assert.equal(links[0].userId, before.id);
      assert.deepEqual([links[0].accessToken, links[0].refreshToken, links[0].idToken], [null, null, null]);
    }
  });

  await t.test("linking checks Origin, rejects role overrides, and keeps invalid transactions out of the database", async () => {
    const email = "link-guards@example.test";
    await client("signUp", 201, { input: { name: "Link Guards", email, password } });
    const local = await signIn(client, email);
    const identity = { email, sub: "link-guards" };
    await client("googleLink", 403, { origin: "https://wrong.example.test", cookies: local.session, input: { password } });
    await client("googleLink", 422, { cookies: local.session, input: { password, role: "admin", verifierUnit: "keuangan" } });
    const expired = await start(local.session, password);
    const expiredCode = await mock.code(expired, identity);
    const id = "oidc:" + digest(expired.url.searchParams.get("state")!);
    await db.update(authVerifications).set({ expiresAt: new Date(0) }).where(eq(authVerifications.id, id));
    await callback(expired, expiredCode, 400, local.session);
    assert.equal(mock.calls.get(expiredCode), undefined);

    const unverified = await start(local.session, password);
    const invalidClaim = await callback(unverified, await mock.code(unverified, { ...identity, verified: false }), 303, local.session);
    assert.equal(invalidClaim.headers.get("Location"), "/dashboard/settings?bagian=tautan&authError=GOOGLE_EMAIL_UNVERIFIED");
    const nonce = await start(local.session, password);
    const badNonce = await callback(nonce, await mock.code(nonce, identity, "nonce"), 303, local.session);
    assert.equal(badNonce.headers.get("Location"), "/dashboard/settings?bagian=tautan&authError=OAUTH_FAILED");

    const cancelled = await start(local.session, password);
    const cancelResult = await client("googleCallback", 303, { cookies: cancelled.cookies, query:
      "?state=" + cancelled.url.searchParams.get("state") + "&error=access_denied" });
    assert.equal(cancelResult.headers.get("Location"), "/dashboard/settings?bagian=tautan&authError=LINK_SESSION_EXPIRED");
    const cancelledWithSession = await start(local.session, password);
    const cancellation = await client("googleCallback", 303, { cookies: [...cancelledWithSession.cookies, ...local.session], query:
      "?state=" + cancelledWithSession.url.searchParams.get("state") + "&error=access_denied" });
    assert.equal(cancellation.headers.get("Location"), "/dashboard/settings?bagian=tautan&authError=OAUTH_CANCELLED");
    const [saved] = await db.select().from(authAccounts)
      .where(and(eq(authAccounts.providerId, "google"), eq(authAccounts.userId, local.data.id)));
    assert.equal(saved, undefined);
    await client("me", 200, { cookies: local.session });
  });

  await t.test("logout while Google responds prevents linking at the transactional session check", async () => {
    const email = "link-race@example.test";
    await client("signUp", 201, { input: { name: "Link Race", email, password } });
    const local = await signIn(client, email);
    const flow = await start(local.session, password);
    const code = await mock.code(flow, { email, sub: "link-race" });
    mock.onExchange(code, async () => { await client("logout", 204, { cookies: local.session }); });
    const response = await callback(flow, code, 303, local.session);
    assert.equal(mock.calls.get(code), 1);
    assert.equal(response.headers.get("Location"), "/dashboard/settings?bagian=tautan&authError=LINK_SESSION_EXPIRED");
    const [saved] = await db.select().from(authAccounts)
      .where(and(eq(authAccounts.providerId, "google"), eq(authAccounts.userId, local.data.id)));
    assert.equal(saved, undefined);
    await client("me", 401, { cookies: local.session });
  });

  await t.test("link conflicts preserve the previous subject and closed sessions cannot be used", async () => {
    const student = await signIn(client, students.second);
    const flow = await start(student.session, password);
    const duplicate = await callback(flow, await mock.code(flow, { email: students.second, sub: newGoogle.sub }), 303, student.session);
    assert.equal(duplicate.headers.get("location"), "/dashboard/settings?bagian=tautan&authError=GOOGLE_ACCOUNT_CONFLICT");
    const conflict = await start(student.session, password);
    const diff = await callback(conflict, await mock.code(conflict, { email: "another@example.test", sub: "new-conflict" }), 303, student.session);
    assert.equal(diff.headers.get("location"), "/dashboard/settings?bagian=tautan&authError=GOOGLE_ACCOUNT_CONFLICT");
    const expired = await start(student.session, password);
    await client("logout", 204, { cookies: student.session });
    const closed = await callback(expired, await mock.code(expired, { email: students.second, sub: "closed" }), 303, student.session);
    assert.equal(closed.headers.get("location"), "/dashboard/settings?bagian=tautan&authError=LINK_SESSION_EXPIRED");
    const emailChanged = await start();
    const known = await callback(emailChanged, await mock.code(emailChanged, { email: "changed@example.test", sub: newGoogle.sub }));
    assert.equal(known.headers.get("location"), "/dashboard/mahasiswa");
    assert.equal(await userByEmail(db, "changed@example.test"), undefined);
  });

  await t.test("independent callbacks for the same identity leave a single link and Google login rotates only the browser session", async () => {
    const local = await signIn(client, students.second);
    const other = await signIn(client, students.second);
    const first = await start(local.session, password);
    const second = await start(local.session, password);
    const identity = { email: students.second, sub: "parallel-link" };
    const codes = await Promise.all([mock.code(first, identity), mock.code(second, identity)]);
    const responses = await Promise.all([callback(first, codes[0], 303, local.session), callback(second, codes[1], 303, local.session)]);
    for (const response of responses) assert.equal(response.headers.get("Location"), "/dashboard/settings?bagian=tautan&status=linked");
    const rows = await db.select().from(authAccounts)
      .where(and(eq(authAccounts.providerId, "google"), eq(authAccounts.userId, local.data.id)));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].accountId, identity.sub);
    await client("me", 200, { cookies: local.session });
    const login = await start();
    const response = await callback(login, await mock.code(login, identity), 303, local.session);
    const rotated = cookies(response).filter((value) => value.startsWith("yudisium_session="));
    assert.equal(rotated.length, 1);
    await client("me", 401, { cookies: local.session });
    await client("me", 200, { cookies: rotated });
    await client("me", 200, { cookies: other.session });
  });
}
