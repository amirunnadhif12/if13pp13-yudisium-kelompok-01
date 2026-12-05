import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout } from "node:timers/promises";

const testUrl = new URL(process.env.YUDISIUM_TEST_DATABASE_URL ?? "");
assert.equal(testUrl.hostname, "127.0.0.1");
assert.equal(testUrl.pathname, "/yudisium_test");

const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const { port } = socket.address();
await new Promise((resolve) => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  windowsHide: true,
  env: {
    ...process.env, AUTH_ORIGIN: origin, DATABASE_URL: testUrl.toString(),
    AUTH_SECRET: randomBytes(32).toString("base64url"), STUDY_PROGRAM_CODES: "TEST",
    GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", NEXT_TELEMETRY_DISABLED: "1",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
for (const stream of [child.stdout, child.stderr]) {
  stream.on("data", (data) => { output = (output + data.toString()).slice(-8_000); });
}
const finished = once(child, "exit");
finished.catch(() => undefined);

try {
  let available = false;
  for (let i = 0; i < 100 && child.exitCode === null; i++) {
    const response = await fetch(origin, { signal: AbortSignal.timeout(1_000) }).catch(() => null);
    if (response?.ok) { available = true; break; }
    await setTimeout(200);
  }
  assert.ok(available, "Next.js did not return HTTP 200 at /");
  const email = "http-smoke@example.test";
  const password = "unique http smoke fixture";
  const expect = async (method, path, status, body, cookie) => {
    const headers = new Headers({ Origin: origin, "Content-Type": "application/json" });
    if (cookie) headers.set("Cookie", cookie);
    const res = await fetch(origin + path, { headers, method, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    assert.equal(res.status, status, `${method} ${path}: ${await res.clone().text()}`);
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    return res;
  };
  await expect("GET", "/api/auth/me", 401);
  await expect("POST", "/api/auth/sign-up", 201, { name: "HTTP Smoke", email, password });
  const login = await expect("POST", "/api/auth/sign-in", 200, { email, password });
  const cookie = login.headers.getSetCookie().find((value) => value.startsWith("yudisium_session=")).split(";")[0];
  const profile = await expect("PUT", "/api/students/me/profile", 200, { name: "HTTP Smoke", nim: "0009", studyProgramCode: "TEST" }, cookie);
  assert.equal((await profile.json()).data.nextPath, "/dashboard/mahasiswa");
  await expect("GET", "/api/auth/me", 200, undefined, cookie);
  await expect("POST", "/api/auth/logout", 204, {}, cookie);
  await expect("GET", "/api/auth/me", 401, undefined, cookie);
  const disabledAuthorize = await expect("POST", "/api/auth/google/authorize", 503, {});
  assert.equal((await disabledAuthorize.json()).error.code, "SERVICE_UNAVAILABLE");
  const linkingSession = await expect("POST", "/api/auth/sign-in", 200, { email, password });
  const linkingCookie = linkingSession.headers.getSetCookie().find((value) => value.startsWith("yudisium_session=")).split(";")[0];
  const disabledLink = await expect("POST", "/api/auth/google/link", 503, { password }, linkingCookie);
  assert.equal((await disabledLink.json()).error.code, "SERVICE_UNAVAILABLE");
  const invalid = await expect("GET", "/api/auth/callback/google", 400);
  assert.equal((await invalid.json()).error.code, "INVALID_OAUTH_STATE");
  assert.equal(invalid.headers.get("referrer-policy"), "no-referrer");
  await expect("HEAD", "/api/auth/callback/google", 405);
  const specResponse = await fetch(origin + "/api/doc");
  assert.equal(specResponse.status, 200);
  const spec = await specResponse.json();
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(Object.keys(spec.paths).length, 9);
  for (const [path, method] of [
    ["/api/auth/google/authorize", "post"], ["/api/auth/google/link", "post"],
    ["/api/auth/callback/google", "get"], ["/api/auth/sign-in", "post"],
    ["/api/auth/me", "get"], ["/api/auth/logout", "post"],
  ]) assert.ok(spec.paths[path][method]);
  const scalar = await fetch(origin + "/api/docs");
  assert.equal(scalar.status, 200);
  assert.ok((await scalar.text()).includes("/api/doc"));
  const raw = await fetch(origin + "/api/auth/internal/application-session", { method: "POST" });
  assert.equal(raw.status, 404);
  console.log("PASS: Next.js HTTP, local auth, OAuth without credentials, callback guard, OpenAPI and Scalar");
} catch (error) {
  console.error(output);
  throw error;
} finally {
  if (child.exitCode === null) child.kill();
  await finished;
}
