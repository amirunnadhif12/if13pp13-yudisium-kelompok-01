import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout } from "node:timers/promises";
import { SMTPServer } from "smtp-server";

const testUrl = new URL(process.env.YUDISIUM_TEST_DATABASE_URL ?? "");
assert.equal(testUrl.hostname, "127.0.0.1");
assert.equal(testUrl.pathname, "/yudisium_test");

const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const { port } = socket.address();
await new Promise((resolve) => socket.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const codes = new Map();
const mail = new SMTPServer({
  authOptional: true,
  disabledCommands: ["AUTH", "STARTTLS"],
  async onData(stream, session, done) {
    try {
      let message = "";
      for await (const chunk of stream) message += chunk.toString();
      const code = /^([0-9]{6})\r?$/m.exec(message)?.[1];
      assert.ok(code, "Verification code must be on its own line in the text email");
      assert.ok(/Content-Type: text\/html\b/i.test(message) && message.replace(/=\r?\n/g, "").includes(`>${code}</code>`),
        "HTML email must preserve the same contiguous code");
      codes.set(session.envelope.rcptTo[0].address, code);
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
  const profileInput = { name: "HTTP Smoke", nim: "0009", studyProgramCode: "SI" };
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
  const specResponse = await fetch(origin + "/api/doc");
  assert.equal(specResponse.status, 200);
  const spec = await specResponse.json();
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(Object.keys(spec.paths).length, 13);
  for (const [path, method] of [
    ["/api/auth/google/authorize", "post"], ["/api/auth/google/link", "post"],
    ["/api/auth/callback/google", "get"], ["/api/auth/sign-in", "post"],
    ["/api/auth/email/verify", "post"], ["/api/auth/email/resend", "post"],
    ["/api/auth/me", "get"], ["/api/auth/logout", "post"],
    ["/api/auth/google/link-status", "get"], ["/api/students/study-programs", "get"],
  ]) assert.ok(spec.paths[path][method]);
  const onboardingSpec = spec.paths["/api/students/me/profile"].put;
  assert.match(onboardingSpec.description, /409 PROFILE_ALREADY_COMPLETED/);
  assert.ok(onboardingSpec.responses[409]);
  const scalar = await fetch(origin + "/api/docs");
  assert.equal(scalar.status, 200);
  assert.ok((await scalar.text()).includes("/api/doc"));
  const raw = await fetch(origin + "/api/auth/internal/application-session", { method: "POST" });
  assert.equal(raw.status, 404);
  console.log("PASS: Next.js HTTP, SMTP verification, auth and link status, onboarding catalog, OAuth without credentials, OpenAPI and Scalar");
  if (process.env.YUDISIUM_PLAYWRIGHT_MODULE) {
    const { runAuthBrowserSmoke } = await import("./test-auth-browser.mjs");
    await runAuthBrowserSmoke(origin, testUrl.toString(), (email) => codes.get(email));
  }
} catch (error) {
  console.error(output);
  throw error;
} finally {
  if (child.exitCode === null) child.kill();
  await Promise.all([finished, new Promise((resolve) => mail.close(resolve))]);
}
