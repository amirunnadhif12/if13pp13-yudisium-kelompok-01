import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout } from "node:timers/promises";
import { SMTPServer } from "smtp-server";
import { assertContract } from "../tests/backend/api-contract.ts";

const testUrl = new URL(process.env.YUDISIUM_TEST_DATABASE_URL ?? "");
assert.equal(testUrl.hostname, "127.0.0.1");
assert.equal(testUrl.pathname, "/yudisium_test");

const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const { port } = socket.address();
await new Promise((resolve) => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const codes = new Map();
const resetLinks = new Map();
const mail = new SMTPServer({
  authOptional: true,
  disabledCommands: ["AUTH", "STARTTLS"],
  async onData(stream, session, done) {
    try {
      let message = "";
      for await (const chunk of stream) message += chunk.toString();
      const recipient = session.envelope.rcptTo[0].address;
      const decoded = message.replace(/=\r?\n/g, "").replace(/=3D/gi, "=");
      const reset = /^http:\/\/127\.0\.0\.1:\d+\/reset-password#token=[A-Za-z0-9_-]{43}\r?$/m.exec(decoded)?.[0].trim();
      if (reset) {
        assert.ok(decoded.includes(`href="${reset}"`));
        resetLinks.set(recipient, new URL(reset));
        return done();
      }
      const code = /^([0-9]{6})\r?$/m.exec(message)?.[1];
      assert.ok(code, "Verification code must be on its own line in the text email");
      assert.ok(/Content-Type: text\/html\b/i.test(message) && message.replace(/=\r?\n/g, "").includes(`>${code}</code>`),
        "HTML email must preserve the same contiguous code");
      codes.set(recipient, code);
      done();
    } catch (error) {
      done(error);
    }
  },
});
await new Promise((resolve, reject) => {
  mail.once("error", reject);
  mail.listen(0, "127.0.0.1", resolve);
});
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  windowsHide: true,
  env: {
    ...process.env, AUTH_ORIGIN: origin, DATABASE_URL: testUrl.toString(),
    AUTH_SECRET: randomBytes(32).toString("base64url"),
    AUTH_SMTP_URL: `smtp://127.0.0.1:${mail.server.address().port}`, AUTH_SMTP_FROM: "test@example.test",
    STUDY_PROGRAM_CODES: "TEST",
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
  const password = "Unique-HTTP-Smoke-Fixture!";
  const expect = async (method, path, status, body, cookie) => {
    const headers = new Headers({ Origin: origin, "Content-Type": "application/json" });
    if (cookie) headers.set("Cookie", cookie);
    const res = await fetch(origin + path, { headers, method, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    assert.equal(res.status, status, `${method} ${path}: ${await res.clone().text()}`);
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    return res;
  };
  await expect("GET", "/api/auth/me", 401);
  await expect("GET", "/api/admin/users", 401);
  await expect("GET", "/api/admin/users/detail?userId=fixture", 401);
  await expect("PATCH", "/api/admin/users", 401, {});
  await expect("POST", "/api/admin/users", 401, {});
  await expect("POST", "/api/admin/users/create", 401, {});
  await expect("GET", "/api/auth/google/link-status", 401);
  const catalog = await expect("GET", "/api/students/study-programs", 200);
  assert.deepEqual((await catalog.json()).data.codes, ["IF", "SI", "DKV", "MN", "AK", "ES", "TK", "TL", "TIP", "MR"]);
  const registration = await expect("POST", "/api/auth/sign-up", 201, { name: "HTTP Smoke", email, password });
  assert.deepEqual((await registration.json()).data, { nextAction: "verifyEmail", codeSent: true });
  const pending = await expect("POST", "/api/auth/sign-in", 403, { email, password });
  assert.equal((await pending.json()).error.code, "EMAIL_VERIFICATION_REQUIRED");
  const code = codes.get(email);
  assert.ok(code);
  await expect("POST", "/api/auth/email/verify", 200, { code }, registration.headers.getSetCookie()[0].split(";")[0]);
  const login = await expect("POST", "/api/auth/sign-in", 200, { email, password });
  const cookie = login.headers.getSetCookie().find((value) => value.startsWith("yudisium_session=")).split(";")[0];
  const linkStatus = await expect("GET", "/api/auth/google/link-status", 200, undefined, cookie);
  assert.deepEqual((await linkStatus.json()).data, { canLinkGoogle: true, hasLocalPassword: true, googleLinked: false });
  const profileInput = { name: "HTTP Smoke", nim: "3022510009", studyProgramCode: "SI" };
  const invalidProgram = await expect("PUT", "/api/students/me/profile", 422, { ...profileInput, studyProgramCode: "UNKNOWN" }, cookie);
  assert.equal((await invalidProgram.json()).error.fields[0].field, "studyProgramCode");
  const profile = await expect("PUT", "/api/students/me/profile", 200, profileInput, cookie);
  assert.equal((await profile.json()).data.nextPath, "/dashboard/mahasiswa");
  for (const submitted of [profileInput, { ...profileInput, name: "Unchanged in database" }]) {
    const repeat = await expect("PUT", "/api/students/me/profile", 409, submitted, cookie);
    assert.equal((await repeat.json()).error.code, "PROFILE_ALREADY_COMPLETED");
  }
  const current = await expect("GET", "/api/auth/me", 200, undefined, cookie);
  assert.equal((await current.json()).data.name, profileInput.name);
  await expect("POST", "/api/auth/logout", 204, {}, cookie);
  await expect("GET", "/api/auth/me", 401, undefined, cookie);
  await expect("PUT", "/api/students/me/profile", 401, profileInput, cookie);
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
  const requestReset = "/api/auth/password/request-reset";
  const resetPassword = "/api/auth/password/reset";
  const concurrentRequests = await Promise.all([email, email.toUpperCase()].map((address) => fetch(origin + requestReset, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email: address }),
  })));
  assert.deepEqual(concurrentRequests.map((response) => response.status).sort(), [202, 429]);
  const accepted = concurrentRequests.find((response) => response.status === 202);
  const throttled = concurrentRequests.find((response) => response.status === 429);
  assert.ok(Number(throttled.headers.get("Retry-After")) >= 295);
  assert.ok(Number(throttled.headers.get("Retry-After")) <= 300);
  await assertContract(requestReset, "post", throttled);
  const unknown = await expect("POST", requestReset, 202, { email: "missing-reset@example.test" });
  await expect("POST", requestReset, 429, { email: "missing-reset@example.test" });
  for (const result of [accepted, unknown]) await assertContract(requestReset, "post", result);
  assert.deepEqual(await accepted.json(), await unknown.json());
  for (let i = 0; !resetLinks.has(email) && i < 50; i++) await setTimeout(100);
  assert.equal(resetLinks.size, 1);
  const resetLink = resetLinks.get(email);
  assert.equal(resetLink.origin, origin);
  assert.equal(resetLink.search, "");
  assert.equal((await fetch(resetLink)).status, 200);
  const token = new URLSearchParams(resetLink.hash.slice(1)).get("token");
  assert.ok(token);
  const nextPassword = "New-HTTP Smoke!Passphrase";
  const weak = await expect("POST", resetPassword, 422, { token, password: "short" });
  await assertContract(resetPassword, "post", weak);
  const blocked = await expect("POST", resetPassword, 422, { token, password: "PASSWORD1!" });
  await assertContract(resetPassword, "post", blocked);
  assert.deepEqual((await blocked.json()).error.fields, [{
    field: "password", message: "Kata sandi ini terlalu umum. Pilih kata sandi lain.",
  }]);
  const completed = await Promise.all([1, 2].map(() => fetch(origin + resetPassword, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ token, password: nextPassword }),
  })));
  assert.deepEqual(completed.map((response) => response.status).sort(), [204, 400]);
  for (const result of completed) await assertContract(resetPassword, "post", result);
  await expect("GET", "/api/auth/me", 401, undefined, linkingCookie);
  await expect("POST", "/api/auth/sign-in", 401, { email, password });
  const signedInAfterReset = await expect("POST", "/api/auth/sign-in", 200, { email, password: nextPassword });
  assert.equal((await signedInAfterReset.json()).data.id, (await login.json()).data.id);
  const specResponse = await fetch(origin + "/api/doc");
  assert.equal(specResponse.status, 200);
  const spec = await specResponse.json();
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(Object.keys(spec.paths).length, 18);
  for (const [path, method] of [
    ["/api/health", "get"],
    ["/api/auth/google/authorize", "post"], ["/api/auth/google/link", "post"],
    ["/api/auth/callback/google", "get"], ["/api/auth/sign-in", "post"],
    ["/api/auth/email/verify", "post"], ["/api/auth/email/resend", "post"],
    [requestReset, "post"], [resetPassword, "post"],
    ["/api/auth/me", "get"], ["/api/auth/logout", "post"],
    ["/api/auth/google/link-status", "get"], ["/api/students/study-programs", "get"],
    ["/api/admin/users", "get"], ["/api/admin/users", "patch"], ["/api/admin/users", "post"], ["/api/admin/users/detail", "get"],
    ["/api/admin/users/create", "post"],
  ]) assert.ok(spec.paths[path][method]);
  const onboardingSpec = spec.paths["/api/students/me/profile"].put;
  assert.match(onboardingSpec.description, /409 PROFILE_ALREADY_COMPLETED/);
  assert.ok(onboardingSpec.responses[409]);
  const scalar = await fetch(origin + "/api/docs");
  assert.equal(scalar.status, 200);
  assert.ok((await scalar.text()).includes("/api/doc"));
  const raw = await fetch(origin + "/api/auth/internal/application-session", { method: "POST" });
  assert.equal(raw.status, 404);
  console.log("PASS: Next.js HTTP, SMTP verification and password reset, session revocation, auth and link status, onboarding catalog, OAuth without credentials, OpenAPI and Scalar");
  if (process.env.YUDISIUM_PLAYWRIGHT_MODULE) {
    const { runAuthBrowserSmoke, runPasswordResetBrowserSmoke } = await import("./test-auth-browser.mjs");
    const browserResetEmail = "browser-reset@example.test";
    const pendingResetAccount = await expect("POST", "/api/auth/sign-up", 201, { name: "Browser Reset", email: browserResetEmail, password });
    await expect("POST", "/api/auth/email/verify", 200, { code: codes.get(browserResetEmail) }, pendingResetAccount.headers.getSetCookie()[0].split(";")[0]);
    await runPasswordResetBrowserSmoke(origin, browserResetEmail, () => resetLinks.get(browserResetEmail));
    await runAuthBrowserSmoke(origin, testUrl.toString(), (email) => codes.get(email));
  }
} catch (error) {
  console.error(output);
  throw error;
} finally {
  if (child.exitCode === null) child.kill();
  await Promise.all([finished, new Promise((resolve) => mail.close(resolve))]);
}
