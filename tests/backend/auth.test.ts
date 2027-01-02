import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createAuthMetaRoutes, createAuthRoutes } from "../../src/server/auth/routes";
import { reserveAuthEmail } from "../../src/server/auth/rate-limit";
import { connectDatabase } from "../../src/server/db";
import { replaceFileStore } from "../../src/server/storage";
import { authAccounts, authVerifications, users } from "../../src/server/db/schema";
import { createClient, origin, password, signIn, staff, students } from "./fixture";
import { accountSettingsCases } from "./account-settings-cases";
import { adminApplicationCases } from "./admin-application-cases";
import { adminDashboardCases } from "./admin-dashboard-cases";
import { adminUserCases } from "./admin-user-cases";
import { googleCases, mockGoogle } from "./google-cases";
import { memory } from "./memory-store";
import { localCases } from "./local-cases";
import { studentApplicationCases } from "./student-application-cases";
import { stopApplicationCases } from "./stop-application-cases";
import { studentRevisionCases } from "./student-revision-cases";
import { verifierApplicationCases } from "./verifier-application-cases";
import { yudisiumPeriodCases } from "./yudisium-period-cases";
import { yudisiumRequirementCases } from "./yudisium-requirement-cases";

test("US-01 API with migrations, isolated PostgreSQL, signed Google fixtures, and approved OpenAPI", async (t) => {
  const dbUrl = process.env.YUDISIUM_TEST_DATABASE_URL;
  assert.ok(dbUrl, "Use scripts/test-backend-local.ps1 or provide a disposable local test database");
  const target = new URL(dbUrl);
  assert.ok(["postgres:", "postgresql:"].includes(target.protocol));
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) && target.pathname === "/yudisium_test" && !target.search);
  const { db, close } = connectDatabase(dbUrl);
  replaceFileStore(memory.store);
  try {
    const result = await db.execute(sql`select to_regclass('public.users') is null as fresh`);
    assert.equal(result.rows[0].fresh, true, "The integration suite requires a fresh database");
    await migrate(db, { migrationsFolder: "./drizzle" });
    await migrate(db, { migrationsFolder: "./drizzle" });
    const config = { origin, secret: randomBytes(32).toString("base64url"), secureCookies: false };
    const google = await mockGoogle(config);
    const codes = new Map<string, string>();
    const client = createClient(createAuthRoutes(db, config, google.provider, async (email, code) => {
      if (email === "mail-failure@example.test" && !codes.has(email)) {
        codes.set(email, "");
        throw new Error("Test SMTP unavailable");
      }
      codes.set(email, code);
    }), codes);
    await localCases(t, db, client, codes);
    await t.test("Verifier queue, decisions, and concurrent completion (US-07)", () =>
      verifierApplicationCases(db, config));
    await t.test("Admin user listing and assignment enforce role, preserve profiles, audit changes and revoke sessions", async (adminTests) => {
      const before = {
        admin: await signIn(client, staff[0].email, staff[0].password),
        verifier: await signIn(client, staff[1].email, staff[1].password),
        student: await signIn(client, students.first),
      };
      await adminTests.test("Yudisium period access, confirmation, history and concurrent submission", () =>
        yudisiumPeriodCases(db, config, before));
      await adminTests.test("Admin dashboard matches period data and enforces access", () =>
        adminDashboardCases(db, config, before));
      const otherStudent = await signIn(client, "catalog-si@example.test");
      await adminTests.test("Yudisium requirements respect period snapshots, role and program scope", async () => {
        const kaprodi = staff.find((member) => member.verifierUnit === "kaprodi")!;
        await yudisiumRequirementCases(db, config, {
          ...before,
          otherStudent,
          kaprodi: await signIn(client, kaprodi.email, kaprodi.password),
        });
      });
      await adminUserCases(db, config, client, codes, before);
      await client("me", 401, { cookies: before.student.session });
      await adminTests.test("Admin application monitoring and history enforce role and resource scope", async () => {
        await adminApplicationCases(db, config, {
          ...before,
          student: otherStudent,
        });
      });
      await adminTests.test("Student yudisium submission, document storage, and RBAC access", async () => {
        await studentApplicationCases(db, config, client, {
          ...before,
          student: otherStudent,
        });
      });
      await adminTests.test("Student replaces rejected files and resends one unit (US-08)", () =>
        studentRevisionCases(db, config, client));
      await adminTests.test("Admin stops and reactivates applications (US-14)", (stopTests) =>
        stopApplicationCases(stopTests, db, config, client));
    });
    await t.test("both mail flows lock after five reservations and reopen after eight hours", async () => {
      for (const purpose of ["email-otp-resend", "password-reset-request"] as const) {
        const headers = new Headers();
        const reserve = () => reserveAuthEmail(db, config, headers, purpose, "quota-fixture@example.test");
        const record = eq(authVerifications.identifier, "cooldown:" + purpose);
        const cooldown = purpose === "email-otp-resend" ? 120 : 300;
        for (let attempt = 1; attempt <= 5; attempt++) {
          assert.equal(await reserve(), attempt === 5 ? 28_800 : cooldown);
          await db.update(authVerifications).set({ updatedAt: new Date(Date.now() - 301_000) }).where(record);
        }
        await assert.rejects(reserve, (error: unknown) => {
          const failure = error as { code?: string; retryAfter?: number };
          return failure.code === "RATE_LIMITED" && (failure.retryAfter ?? 0) >= 28_795 && failure.retryAfter! <= 28_800;
        });
        await db.update(authVerifications).set({ expiresAt: new Date(Date.now() - 1000) }).where(record);
        assert.equal(await reserve(), cooldown);
      }
    });
    await t.test("password reset cooldown counts from acceptance and treats Google-only addresses uniformly", async () => {
      const email = "google-only-reset@example.test";
      await db.insert(users).values({ id: "google-only-reset", name: "Google Only", email, role: "mahasiswa", emailVerified: true });
      await db.insert(authAccounts).values({
        id: "google-only-reset-account", userId: "google-only-reset", providerId: "google", accountId: "google-only-reset-subject",
      });
      const scheduled: (() => Promise<void>)[] = [];
      const reset = createClient(createAuthRoutes(db, config, undefined, undefined, {
        sender: async () => assert.fail("An account without a credential must not receive a link"),
        schedule: (task) => { scheduled.push(task); },
      }));
      await reset("requestPasswordReset", 202, { input: { email } });
      const denied = await reset("requestPasswordReset", 429, { input: { email } });
      assert.ok(Number(denied.headers.get("Retry-After")) >= 295);
      assert.equal(scheduled.length, 1);
      await scheduled.shift()!();
      await db.update(authVerifications).set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(authVerifications.identifier, "cooldown:password-reset-request"));
      await reset("requestPasswordReset", 202, { input: { email } });
      assert.equal(scheduled.length, 1);
      await scheduled.shift()!();
    });
    await t.test("Account settings keep phone, photo and password changes to the caller", () =>
      accountSettingsCases(db, config, client));
    await googleCases(t, db, client, google, createAuthMetaRoutes(db, config).googleLinkStatus);
    await t.test("HTTPS routes set and clear the host-only Secure cookie", async () => {
      const httpsOrigin = "https://yudisium.example.test";
      const https = createClient(createAuthRoutes(db, { ...config, origin: httpsOrigin, secureCookies: true }));
      const signed = await https("signIn", 200, { origin: httpsOrigin, input: {
        email: "race@example.test", password,
      } });
      const saved = signed.headers.getSetCookie()[0];
      assert.match(saved, /^__Host-yudisium_session=/);
      for (const attribute of ["Secure", "HttpOnly", "Path=/", "SameSite=Lax"]) assert.ok(saved.includes(attribute));
      assert.ok(!saved.includes("Domain="));
      const cookies = [saved.split(";")[0]];
      const isolated = connectDatabase(dbUrl);
      await isolated.close();
      const offline = createClient(createAuthRoutes(isolated.db, { ...config, origin: httpsOrigin, secureCookies: true }));
      const failed = await offline("logout", 503, { origin: httpsOrigin, cookies });
      assert.equal(failed.headers.get("set-cookie"), null);
      await https("me", 200, { cookies });
      const logout = await https("logout", 204, { origin: httpsOrigin, cookies });
      assert.match(logout.headers.getSetCookie()[0], /^__Host-yudisium_session=.*Max-Age=0.*Secure/);
      await https("me", 401, { cookies });
    });
  } finally { await close(); }
});
