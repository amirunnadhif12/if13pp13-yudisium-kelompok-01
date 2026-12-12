import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { eq } from "drizzle-orm";
import { authAccounts, authVerifications, sessions, users } from "../../src/server/db/schema";
import type { Database } from "../../src/server/db";
import { createLocalUser } from "../../src/server/auth/credentials";
import { passwordPolicy } from "../../src/server/auth/password";
import { provisionStaff, ProvisioningError } from "../../src/server/auth/provision";
import { cookies, password, signIn, staff, students, userByEmail, type Client } from "./fixture";

export async function localCases(t: TestContext, db: Database, client: Client, codes: Map<string, string>) {
  await t.test("migration enforces role, unit and foreign keys", async () => {
    await assert.rejects(db.insert(users).values({ id: "bad-role", email: "bad@example.test", name: "Bad", role: "verifikator" }));
    await assert.rejects(db.insert(users).values({ id: "bad-unit", email: "bad@example.test", name: "Bad", verifierUnit: "akademik" }));
    await assert.rejects(db.insert(sessions).values({ id: "bad-session", token: "bad", userId: "missing", expiresAt: new Date() }));
    await assert.rejects(db.insert(authAccounts).values({ id: "bad-account", userId: "missing", providerId: "google", accountId: "none" }));
  });
  await t.test("public registration is strict, normalized, atomic and hashes passwords", async () => {
    const input = { name: "  Nama Awal  ", email: "ONE@EXAMPLE.TEST", password };
    await client("signUp", 403, { input, origin: "https://other.example.test" });
    await client("signUp", 415, { input, contentType: "text/plain" });
    await client("signUp", 422, { input: { ...input, role: "admin" } });
    await client("signUp", 422, { input: { ...input, unit_verifikator: "keuangan" } });
    await client("signUp", 422, { input: { ...input, password: "short" } });
    for (const invalidPassword of [
      "        ", " leading!", "trailing! ", "with\u00a0space!", "with\tspace!", "with\nspace!", "with\u200bspace!",
      "Password!\u{1F600}", "Password!\u2764\uFE0F", "Password!1\uFE0F\u20E3",
    ]) {
      const rejected = await client("signUp", 422, { input: { ...input, password: invalidPassword } });
      assert.equal((await rejected.json()).error.fields[0].field, "password");
    }
    for (const commonPassword of ["Password1!", "12345678", "SiYudisium"]) {
      const rejected = await client("signUp", 422, { input: { ...input, password: commonPassword } });
      assert.deepEqual((await rejected.json()).error.fields, [{
        field: "password", message: "Kata sandi ini terlalu umum. Pilih kata sandi lain.",
      }]);
    }
    assert.equal(await userByEmail(db, students.first), undefined);
    const created = await client("signUp", 201, { input, verify: false });
    assert.deepEqual(await created.json(), { data: { nextAction: "verifyEmail", codeSent: true } });
    assert.match(created.headers.get("set-cookie")!, /^yudisium_email_verification=.+Max-Age=1800; HttpOnly; SameSite=Lax$/);
    const user = await userByEmail(db, students.first);
    assert.equal(user.role, "mahasiswa");
    assert.equal(user.verifierUnit, null);
    assert.equal(user.name, "Nama Awal");
    assert.equal(user.emailVerified, false);
    assert.equal(user.emailVerificationRequired, true);
    const [credential] = await db.select().from(authAccounts).where(eq(authAccounts.userId, user.id));
    assert.match(credential.password!, /^scrypt-v1:/);
    assert.notEqual(credential.password, password);
    assert.equal((await (await client("signUp", 409, { input })).json()).error.code, "EMAIL_ALREADY_REGISTERED");
    await client("me", 401, { cookies: cookies(created) });
    const loginInput = { email: students.first, password };
    await client("signIn", 401, { input: { ...loginInput, password: "Wrong password" } });
    const pending = await client("signIn", 403, { input: loginInput });
    assert.equal((await pending.json()).error.code, "EMAIL_VERIFICATION_REQUIRED");
    assert.equal((await db.select().from(sessions).where(eq(sessions.userId, user.id))).length, 0);
    const code = codes.get(students.first)!;
    await client("verifyEmail", 401, { input: { code } });
    const challenge = cookies(pending);
    const wrong = await client("verifyEmail", 400, { cookies: challenge, input: { code: code === "000000" ? "000001" : "000000" } });
    assert.equal((await wrong.json()).error.code, "INVALID_EMAIL_CODE");
    await db.update(authVerifications).set({ expiresAt: new Date(0) });
    await client("verifyEmail", 400, { cookies: challenge, input: { code } });
    await client("resendEmailCode", 200, { cookies: challenge });
    const verified = await client("verifyEmail", 200, { cookies: challenge, input: { code: codes.get(students.first) } });
    assert.deepEqual(await verified.json(), { data: { email: students.first, nextAction: "signIn" } });
    assert.match(verified.headers.get("set-cookie")!, /^yudisium_email_verification=; Path=\/; Max-Age=0;/);
    await client("verifyEmail", 401, { cookies: challenge, input: { code: codes.get(students.first) } });
    assert.equal((await userByEmail(db, students.first)).emailVerified, true);
    await client("signUp", 201, { input: { name: "Second", email: students.second, password } });
  });
  await t.test("failed email delivery can be retried without another account or session", async () => {
    const email = "mail-failure@example.test";
    const created = await client("signUp", 201, { input: { name: "Email Retry", email, password }, verify: false });
    assert.deepEqual(await created.json(), { data: { nextAction: "verifyEmail", codeSent: false } });
    assert.equal((await userByEmail(db, email)).emailVerified, false);
    const challenge = cookies(created);
    const cooldown = await client("resendEmailCode", 429, { cookies: challenge });
    assert.ok(Number(cooldown.headers.get("Retry-After")) >= 115);
    await db.update(authVerifications).set({ updatedAt: new Date(Date.now() - 121_000) })
      .where(eq(authVerifications.identifier, "cooldown:email-otp-resend"));
    await client("resendEmailCode", 200, { cookies: challenge });
    await client("verifyEmail", 200, { cookies: challenge, input: { code: codes.get(email) } });
    await signIn(client, email);
  });
  await t.test("concurrent public signup produces one account and one credential", async () => {
    const email = "race@example.test";
    const attempts = await Promise.all(Array.from({ length: 2 }, () =>
      client("signUp", [201, 409], { input: { name: "Racer", email, password } })));
    assert.deepEqual(attempts.map((response) => response.status).sort(), [201, 409]);
    const failed = attempts.find((response) => response.status === 409)!;
    assert.equal((await failed.json()).error.code, "EMAIL_ALREADY_REGISTERED");
    const user = await userByEmail(db, email);
    assert.equal((await db.select().from(authAccounts).where(eq(authAccounts.userId, user.id))).length, 1);
  });
  await t.test("new passwords accept symbols and internal spaces, and legacy passwords still sign in", async () => {
    const name = "Password Uji";
    const email = "password-symbols@example.test";
    const newPassword = "A7!@#*$?";
    await client("signUp", 201, { input: { name, email, password: newPassword } });
    await signIn(client, email, newPassword);

    const phraseEmail = "password-spaces@example.test";
    const phrasePassword = "Frasa  Uji!2026";
    await client("signUp", 201, { input: { name, email: phraseEmail, password: phrasePassword } });
    await signIn(client, phraseEmail, phrasePassword);
    await client("signIn", 401, { input: { email: phraseEmail, password: "Frasa Uji!2026" } });

    const legacyEmail = "password-legacy@example.test";
    const legacyPassword = " Legacy!\u{1F600} ";
    await createLocalUser(db, {
      name, email: legacyEmail, role: "mahasiswa", verifierUnit: null,
      passwordHash: await passwordPolicy.hash(legacyPassword),
    });
    await signIn(client, legacyEmail, legacyPassword);
    await client("signIn", 401, { input: { email: legacyEmail, password: legacyPassword.trim() } });
  });
  await t.test("fixed sessions rotate, distinguish devices, expire, and are revoked by logout", async () => {
    await client("me", 401);
    const wrong = await client("signIn", 401, { input: { email: students.first, password: password.normalize("NFD") } });
    const unknown = await client("signIn", 401, { input: { email: "unknown@example.test", password } });
    assert.equal((await wrong.json()).error.message, (await unknown.json()).error.message);
    const login = await signIn(client);
    assert.equal(login.data.nextPath, "/onboarding");
    assert.deepEqual(Object.keys(login.data).sort(), ["email", "id", "name", "nextPath", "profileComplete", "role", "verifierUnit"]);
    assert.match(login.response.headers.get("set-cookie")!, /Max-Age=28800.*HttpOnly.*SameSite=Lax/i);
    const otherDevice = await signIn(client);
    const rotated = await signIn(client, students.first, password, login.session);
    await client("me", 401, { cookies: login.session });
    await client("me", 200, { cookies: otherDevice.session });
    const response = await client("logout", 204, { cookies: rotated.session });
    assert.match(response.headers.get("set-cookie")!, /Max-Age=0/i);
    await client("me", 401, { cookies: rotated.session });
    await client("logout", 204);
    await client("me", 401, { cookies: ["yudisium_session=invalid"] });
    const user = await userByEmail(db, students.first);
    const [unexpired] = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    assert.equal(Math.round((unexpired.expiresAt.getTime() - unexpired.createdAt.getTime()) / 1000), 28_800);
    await db.update(sessions).set({ expiresAt: new Date(0) }).where(eq(sessions.id, unexpired.id));
    await client("me", 401, { cookies: otherDevice.session });
  });
  await t.test("staff provisioning is idempotent, preserves accounts, and rolls back on a role collision", async () => {
    const colliding = staff.map((row, i) => i === 5 ? { ...row, email: students.first } : row);
    await assert.rejects(provisionStaff(db, colliding), (error) =>
      error instanceof ProvisioningError && error.code === "EXISTING_ACCOUNT_CONFLICT");
    assert.equal(await userByEmail(db, staff[0].email), undefined);
    assert.deepEqual(await provisionStaff(db, staff), { created: 7, unchanged: 0 });
    assert.deepEqual(await provisionStaff(db, staff), { created: 0, unchanged: 7 });
    for (const member of staff) {
      const found = await userByEmail(db, member.email);
      assert.equal(found.role, member.role);
      assert.equal(found.verifierUnit, member.verifierUnit);
    }
    const admin = await signIn(client, staff[0].email, staff[0].password);
    assert.equal(admin.data.nextPath, "/dashboard/admin");
    await client("profile", 403, { cookies: admin.session, input: { name: "No", nim: "3012510008", studyProgramCode: "IF" } });
  });
  await t.test("onboarding updates only the logged-in student and rejects invalid catalog, NIM or repeats", async () => {
    const a = await signIn(client);
    const b = await signIn(client, students.second);
    const profile = { name: " Nama Profil ", nim: "3012510799", studyProgramCode: "IF" };
    await client("profile", 401, { input: profile });
    await client("profile", 422, { cookies: a.session, input: { ...profile, userId: b.data.id } });
    await client("profile", 422, { cookies: a.session, input: { ...profile, studyProgramCode: "if" } });
    await client("profile", 422, { cookies: a.session, input: { ...profile, studyProgramCode: "constructor" } });
    for (const nim of ["301251079", "30125107999", "30125A0799", "30125-0799", "3012520799", " 3012510799", 3012510799, "3022510799", "9992510799"]) {
      const invalid = await client("profile", 422, { cookies: a.session, input: { ...profile, nim } });
      assert.equal((await invalid.json()).error.fields[0].field, "nim");
    }
    assert.equal((await userByEmail(db, students.first)).nim, null);
    assert.equal((await (await client("profile", 200, { cookies: a.session, input: profile })).json()).data.nextPath, "/dashboard/mahasiswa");
    const updated = await userByEmail(db, students.first);
    assert.equal(updated.name, "Nama Profil");
    assert.equal(updated.nim, profile.nim);
    await client("profile", 409, { cookies: a.session, input: profile });
    await client("profile", 409, { cookies: a.session, input: { ...profile, name: "Ubah" } });
    const conflict = await client("profile", 409, { cookies: b.session, input: profile });
    assert.equal((await conflict.json()).error.code, "NIM_ALREADY_USED");
    assert.equal((await userByEmail(db, students.second)).nim, null);
  });
  await t.test("onboarding saves every catalog code with no environment override", async () => {
    const catalog = {
      IF: "3012211501", SI: "3022410501", DKV: "3032410701", MN: "1012510799", AK: "1022110501",
      ES: "1032210001", TK: "2032310501", TL: "2022410001", TIP: "2042310701", MR: "2012311501",
    };
    for (const [code, nim] of Object.entries(catalog)) {
      const email = `catalog-${code.toLowerCase()}@example.test`;
      const name = `Mahasiswa ${code}`;
      await client("signUp", 201, { input: { name, email, password } });
      const local = await signIn(client, email);
      const profile = await client("profile", 200, { cookies: local.session, input: {
        name, nim, studyProgramCode: code,
      } });
      assert.equal((await profile.json()).data.profileComplete, true);
      assert.equal((await userByEmail(db, email)).studyProgramCode, code);
    }
  });
  await t.test("database rate limit returns 429 and Retry-After across requests", async () => {
    const input = { email: "limited@example.test", password };
    // Two concurrent batches tolerate a fixed-window boundary during the test.
    const responses = await Promise.all(Array.from({ length: 22 }, () => client("signIn", [401, 429], { input })));
    const blocked = responses.find((response) => response.status === 429);
    assert.ok(blocked && Number(blocked.headers.get("Retry-After")) > 0);
  });
}
