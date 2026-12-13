import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { connectDatabase } from "../src/server/db";
import { users } from "../src/server/db/schema";
import { createAuthMetaRoutes } from "../src/server/auth/routes";
import { createSessionService } from "../src/server/auth/session";
import type { AdminUserPage } from "../src/lib/admin-users";

async function main() {
  const url = new URL(process.env.YUDISIUM_TEST_DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/yudisium_test");
  assert.equal(url.username, "yudisium_test");
  const { db, close } = connectDatabase(url.href);
  const config = { origin: "http://127.0.0.1", secret: randomBytes(32).toString("hex"), secureCookies: false };
  const routes = createAuthMetaRoutes(db, config);
  const server = createServer(async (request, response) => {
    try {
      const result = await routes.adminUsers(new Request(config.origin + request.url, { headers: { Cookie: request.headers.cookie ?? "" } }));
      response.writeHead(result.status, Object.fromEntries(result.headers));
      response.end(await result.text());
    } catch {
      response.writeHead(500).end();
    }
  });
  try {
    const state = await db.execute(sql`select to_regclass('public.users') is null as "fresh"`);
    assert.equal(state.rows[0].fresh, true, "Use a fresh isolated database");
    await migrate(db, { migrationsFolder: "./drizzle" });
    await db.insert(users).values({ id: "benchmark-admin", name: "Fixture Admin", email: "admin@example.test", role: "admin" });
    const session = await createSessionService(db, config).issue(new Headers(), "benchmark-admin");
    const headers = { Cookie: session.headers.getSetCookie()[0].split(";")[0] };
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const endpoint = `http://127.0.0.1:${address.port}/api/admin/users?`;
    async function search(query: string) {
      const started = performance.now();
      const response = await fetch(endpoint + query, { headers });
      const payload = await response.text();
      const ms = performance.now() - started;
      assert.equal(response.status, 200, payload);
      return { ms, bytes: Buffer.byteLength(payload), data: (JSON.parse(payload) as { data: AdminUserPage }).data };
    }

    const indexes = await db.execute(sql`select indexname from pg_indexes where schemaname = 'public' and tablename = 'users' order by indexname`);
    console.log("User indexes:", indexes.rows.map(({ indexname }) => indexname).join(", "));
    let previous = 0;
    for (const size of [20, 21, 100, 1000, 10000]) {
      await db.execute(sql`
        insert into users (id, name, email, nim, study_program_code)
        select 'student-' || n, 'Cohort ' || lpad(n::text, 5, '0'),
          'cohort-' || n || '@example.test', '301231' || lpad((n-1)::text, 4, '0'), 'IF'
        from generate_series(${previous + 1}::int, ${size}::int) as n
      `);
      previous = size;
      await db.execute(sql`analyze users`);
      const plan = await db.execute(sql`
        explain (analyze, buffers)
        select count(*) from users
        where name ilike '%cohort%' or email ilike '%cohort%' or nim ilike '%cohort%'
      `);
      const { data, bytes } = await search("q=CoHoRt");
      assert.equal(data.total, size);
      assert.equal(data.users.length, 20);
      assert.equal(data.totalPages, Math.ceil(size / 20));
      assert.equal((await search("q=3012310000")).data.users[0].id, "student-1");
      assert.equal((await search("q=COHORT-1%40example.test")).data.total, 1);
      assert.equal((await search("q=%25")).data.total, 0);
      const serial = [];
      for (let index = 0; index < 10; index++) serial.push((await search("q=cohort")).ms);
      serial.sort((a, b) => a - b);
      const concurrent = await Promise.all(Array.from({ length: 5 }, (_, index) => search(`q=cohort&direction=${index % 2 ? "asc" : "desc"}`)));
      assert.ok(concurrent.every((result) => result.data.total === size));
      console.log(JSON.stringify({
        size, bytes, p50Ms: +((serial[4] + serial[5]) / 2).toFixed(2),
        concurrentMaxMs: +Math.max(...concurrent.map(({ ms }) => ms)).toFixed(2),
        plan: plan.rows.map((row) => row["QUERY PLAN"]).filter((line) => /Scan|Execution Time/.test(String(line))),
      }));
    }
  } finally {
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    await close();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
