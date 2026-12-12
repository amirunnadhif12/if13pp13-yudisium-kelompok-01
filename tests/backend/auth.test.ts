import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createAuthMetaRoutes, createAuthRoutes } from "../../src/server/auth/routes";
import { connectDatabase } from "../../src/server/db";
import { createClient, origin, password } from "./fixture";
import { googleCases, mockGoogle } from "./google-cases";
import { localCases } from "./local-cases";

test("US-01 API with migrations, isolated PostgreSQL, signed Google fixtures, and approved OpenAPI", async (t) => {
  const dbUrl = process.env.YUDISIUM_TEST_DATABASE_URL;
  assert.ok(dbUrl, "Use scripts/test-backend-local.ps1 or provide a disposable local test database");
  const target = new URL(dbUrl);
  assert.ok(["postgres:", "postgresql:"].includes(target.protocol));
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) && target.pathname === "/yudisium_test" && !target.search);
  const { db, close } = connectDatabase(dbUrl);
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
