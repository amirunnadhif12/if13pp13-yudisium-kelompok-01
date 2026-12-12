import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { Client } from "pg";
import { connectDatabase } from "../src/server/db/index.ts";
import { createAdminUserRoutes } from "../src/server/auth/admin-users.ts";
import { createSessionService } from "../src/server/auth/session.ts";

const database = new URL(process.env.YUDISIUM_TEST_DATABASE_URL ?? "");
assert.equal(database.hostname, "127.0.0.1");
assert.equal(database.pathname, "/yudisium_test");
assert.equal(database.username, "yudisium_test");
const control = connectDatabase(database.href);
const measured = connectDatabase(database.href);
const config = { origin: "http://127.0.0.1", secret: randomBytes(32).toString("hex"), secureCookies: false };
process.env.NODE_ENV = "development";
const auth = createSessionService(measured.db, config);
const { adminUserDetail } = createAdminUserRoutes(measured.db, config, auth);
const timings = [];
const statements = [];
const query = Client.prototype.query;
let trace = false;

function classify(statement) {
  if (/^(begin|commit|rollback)/i.test(statement)) return "transaction";
  if (/from "auth_sessions"/i.test(statement) || /from "sessions"/i.test(statement)) return "session";
  if (/from "users".*"user_access_changes"|from "user_access_changes".*join "users"/is.test(statement)) return "detail";
  if (/from "user_access_changes"/i.test(statement)) return "history";
  return "user";
}

Client.prototype.query = function (statement, ...args) {
  if (!trace) return query.call(this, statement, ...args);
  const mark = performance.now();
  const text = typeof statement === "string" ? statement : statement.text;
  const kind = classify(text);
  if (/^select /i.test(text)) statements.push({ kind, text, values: statement.values ?? args[0] ?? [] });
  const record = () => timings.push({ kind, ms: performance.now() - mark });
  const last = args.length - 1;
  if (typeof args[last] === "function") {
    const callback = args[last];
    args[last] = (...result) => { record(); callback(...result); };
    return query.call(this, statement, ...args);
  }
  return query.call(this, statement, ...args).finally(record);
};

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return Object.fromEntries([["min", sorted[0]], ["p50", sorted[Math.ceil(sorted.length / 2) - 1]], ["p95", sorted[Math.ceil(sorted.length * .95) - 1]], ["max", sorted.at(-1)]].map(([key, value]) => [key, +value.toFixed(3)]));
}

async function benchmarkNext(mode, cookie) {
  assert.ok(mode === "start" || mode === "dev");
  const reservation = createServer();
  reservation.listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const { port } = reservation.address();
  await new Promise((resolve) => reservation.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", mode, ...(mode === "dev" ? ["--webpack"] : []), "--hostname", "127.0.0.1", "--port", String(port),
  ], {
    cwd: process.env.YUDISIUM_DETAIL_NEXT_CWD,
    env: { ...process.env, NODE_ENV: mode === "start" ? "production" : "development", AUTH_ORIGIN: origin,
      AUTH_SECRET: config.secret, DATABASE_URL: database.href, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "",
      AUTH_SMTP_URL: "", AUTH_SMTP_FROM: "" },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  let frameworkBreakdown;
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => {
    output = (output + chunk).slice(-2000);
    frameworkBreakdown ??= output.match(/\/api\/admin\/users\/detail\?[^\n]*?\((next\.js: [^,]+, application-code: [^)]+)\)/)?.[1];
  });
  async function probe() {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (child.exitCode !== null) throw new Error(output);
      if (output.includes("Ready in")) return;
      await delay(250);
    }
    throw new Error("Next.js failed to become ready");
  }
  async function request(i) {
    const start = performance.now();
    const res = await fetch(`${origin}/api/admin/users/detail?userId=user-${i}`, { headers: { cookie } });
    const body = await res.text();
    const elapsed = performance.now() - start;
    assert.equal(res.status, 200, body);
    assert.equal(JSON.parse(body).data.accessChanges.length, 20);
    return { elapsed, bytes: Buffer.byteLength(body), timing: res.headers.get("server-timing") };
  }
  try {
    await probe();
    const cold = await request(1);
    const warm = [];
    for (let i = 1; i <= 25; i++) warm.push((await request(i)).elapsed);
    console.log(JSON.stringify({ next: mode, cold, warm: stats(warm), frameworkBreakdown }));
    if (process.env.YUDISIUM_DETAIL_PLAYWRIGHT) await verifyBrowser(origin, cookie);
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  }
}

async function verifyBrowser(origin, cookie) {
  const { chromium } = await import(pathToFileURL(process.env.YUDISIUM_DETAIL_PLAYWRIGHT).href);
  const browser = await chromium.launch({ executablePath: process.env.YUDISIUM_DETAIL_CHROME });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const equals = cookie.indexOf("=");
    await context.addCookies([{ url: origin, name: cookie.slice(0, equals), value: cookie.slice(equals + 1) }]);
    const page = await context.newPage();
    const failed = [];
    let detailRequests = 0;
    page.on("pageerror", (error) => failed.push(error.message));
    page.on("request", (request) => { if (request.url().includes("/api/admin/users/detail?")) detailRequests++; });
    await page.goto(origin + "/dashboard/admin/users");
    const menu = page.getByRole("button", { name: "Menu akun Fixture 1", exact: true });
    const dialog = page.getByRole("dialog");
    async function openDetail() {
      await menu.click();
      await page.evaluate(() => {
        const measured = { start: 0, identity: null, history: null };
        window.detailMeasure = measured;
        document.addEventListener("click", () => { measured.start = performance.now(); }, { capture: true, once: true });
        const observer = new MutationObserver(() => {
          const content = document.querySelector('[role="dialog"]')?.textContent ?? "";
          if (measured.start && measured.identity === null && content.includes("user-1@example.test")) measured.identity = performance.now() - measured.start;
          if (measured.start && content.includes("Menonaktifkan akses")) {
            measured.history = performance.now() - measured.start;
            observer.disconnect();
          }
        });
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      });
      await page.getByRole("menuitem", { name: "Lihat detail akun" }).click();
      await dialog.getByText("user-1@example.test", { exact: true }).waitFor();
      await dialog.getByText("Menonaktifkan akses", { exact: true }).first().waitFor();
      const timing = await page.evaluate(() => window.detailMeasure);
      assert.ok(timing.identity !== null && timing.history !== null && timing.identity <= timing.history);
      return { identityMs: +timing.identity.toFixed(2), historyMs: +timing.history.toFixed(2) };
    }
    const uncached = await openDetail();
    if (process.env.YUDISIUM_DETAIL_SCREENSHOT) {
      await page.waitForFunction(() => {
        const dialog = document.querySelector('[role="dialog"]');
        return dialog && getComputedStyle(dialog).opacity === "1";
      });
      await page.screenshot({ path: process.env.YUDISIUM_DETAIL_SCREENSHOT });
    }
    await dialog.getByRole("button", { name: "Tutup detail akun" }).click();
    await dialog.waitFor({ state: "hidden" });
    const cached = await openDetail();
    await page.setViewportSize({ width: 390, height: 740 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.equal(detailRequests, 1);
    assert.deepEqual(failed, []);
    await dialog.getByRole("button", { name: "Tutup detail akun" }).click();
    await dialog.waitFor({ state: "hidden" });
    const nextUrl = "**/api/admin/users/detail?userId=user-10";
    let held;
    let release;
    let completed;
    const intercepted = new Promise((resolve) => { held = resolve; });
    const released = new Promise((resolve) => { release = resolve; });
    const handled = new Promise((resolve) => { completed = resolve; });
    await page.route(nextUrl, async (route) => {
      held();
      await released;
      await route.continue().catch(() => {});
      completed();
    });
    await page.getByRole("button", { name: "Menu akun Fixture 10", exact: true }).click();
    await page.getByRole("menuitem", { name: "Lihat detail akun" }).click();
    await intercepted;
    await dialog.getByText("user-10@example.test", { exact: true }).waitFor();
    assert.equal(await dialog.locator('section[aria-busy="true"]').count(), 1);
    const aborted = page.waitForEvent("requestfailed", (request) => request.url().endsWith("userId=user-10"));
    await dialog.getByRole("button", { name: "Tutup detail akun" }).click();
    await aborted;
    await dialog.waitFor({ state: "hidden" });
    release();
    await handled;
    console.log(JSON.stringify({ browser: { uncached, cached, requestsForFirstTwoOpens: 1, cancellation: true, isolatedDatabase: true } }));
  } finally {
    await browser.close();
  }
}

let authMs = 0;
const current = auth.current;
auth.current = async (...args) => {
  const started = performance.now();
  try { return await current(...args); }
  finally { authMs = performance.now() - started; }
};

const server = createServer(async (req, res) => {
  const response = await adminUserDetail(new Request(config.origin + req.url, { headers: { cookie: req.headers.cookie ?? "" } }));
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(await response.text());
});
try {
  const state = await control.db.execute(sql`select to_regclass('public.users') is null as "fresh"`);
  assert.equal(state.rows[0].fresh, true);
  await migrate(control.db, { migrationsFolder: "./drizzle" });
  await control.db.execute(sql`insert into users (id, name, email, role) values ('detail-admin', 'Fixture Admin', 'admin@example.test', 'admin')`);
  await control.db.execute(sql`insert into users (id, name, email)
    select 'user-' || n, 'Fixture ' || n, 'user-' || n || '@example.test' from generate_series(1,10000) n`);
  await control.db.execute(sql`insert into user_access_changes (id, actor_id, actor_name, user_id, action, previous_role, next_role)
    select n::text, 'detail-admin', 'Fixture Admin', 'user-' || ((n - 1) / 20 + 1), 'freeze', 'mahasiswa', 'mahasiswa'
    from generate_series(1,20000) n`);
  await control.db.execute(sql`analyze users; analyze user_access_changes`);
  const { headers } = await createSessionService(control.db, config).issue(new Headers(), "detail-admin");
  const cookie = headers.getSetCookie()[0].split(";")[0];
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;

  async function sample(index) {
    timings.length = 0;
    statements.length = 0;
    trace = true;
    const start = performance.now();
    const response = await fetch(`${origin}/api/admin/users/detail?userId=user-${index}`, { headers: { cookie } });
    const text = await response.text();
    const totalMs = performance.now() - start;
    trace = false;
    assert.equal(response.status, 200);
    assert.equal(JSON.parse(text).data.accessChanges.length, 20);
    return {
      totalMs, authMs, bytes: Buffer.byteLength(text), queries: [...timings],
      dbMs: timings.reduce((sum, row) => sum + row.ms, 0), timing: response.headers.get("server-timing"),
    };
  }
  const cold = await sample(1);
  const warm = [];
  for (let i=1;i<=25;i++) warm.push(await sample(i));
  console.log(JSON.stringify({
    cold, warm: stats(warm.map((v) => v.totalMs)), authentication: stats(warm.map((v) => v.authMs)),
    database: stats(warm.map((v) => v.dbMs)), queryCount: [...new Set(warm.map((v) => v.queries.length))],
    sample: warm[12],
  }));
  for (const { kind, text, values } of statements) {
    const plan = await control.db.$client.query({ text: "explain (analyze, buffers) " + text, values });
    console.log(JSON.stringify({ plan: kind, steps: plan.rows.map((row) => row["QUERY PLAN"])
      .filter((line) => /Scan |Buffers:|^Execution Time:/.test(line)) }));
  }
  if (process.env.YUDISIUM_DETAIL_NEXT) await benchmarkNext(process.env.YUDISIUM_DETAIL_NEXT, cookie);
} finally {
  trace = false;
  Client.prototype.query = query;
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await Promise.all([control.close(), measured.close()]);
}
