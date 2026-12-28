import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import type { AuthConfig } from "../../src/server/auth/config";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import { authAccounts, userAccessChanges, users } from "../../src/server/db/schema";
import { assertContract } from "./api-contract";
import { cookies, origin, password, signIn, userByEmail, type Client } from "./fixture";

type SignedIn = Awaited<ReturnType<typeof signIn>>;

export async function adminUserCases(db: Database, config: AuthConfig, client: Client, codes: Map<string, string>, accounts: {
  admin: SignedIn;
  verifier: SignedIn;
  student: SignedIn;
}) {
  const routes = createAuthMetaRoutes(db, config);
  const path = "/api/admin/users";
  async function call(method: "GET" | "PATCH" | "POST", status: number, cookies?: string[], input?: unknown, query = "", requestOrigin = origin) {
    const handler = { GET: routes.adminUsers, PATCH: routes.changeVerifierAssignment, POST: routes.manageAdminAccount }[method];
    const response = await handler(new Request(origin + path + query, {
      method,
      headers: {
        Origin: requestOrigin,
        "Content-Type": "application/json",
        Cookie: cookies?.join("; ") ?? "",
      },
      body: method === "GET" ? undefined : JSON.stringify(input),
    }));
    assert.equal(response.status, status, await response.clone().text());
    await assertContract(path, method, response);
    return response.json();
  }

  const email = "admin-assignment-target@example.test";
  await client("signUp", 201, { input: { name: "Calon Verifikator", email, password } });
  await db.insert(users).values(Array.from({ length: 21 }, (_, index) => ({
    id: `compact-table-${index}`, email: `compact-table-${index}@example.test`, name: `Compact table ${String(index).padStart(2, "0")}`,
  })));
  const target = await signIn(client, email);
  const admin = accounts.admin.session;
  async function detail(status: number, cookies?: string[], userId = target.data.id) {
    const detailPath = `${path}/detail`;
    const query = new URLSearchParams({ userId });
    const response = await routes.adminUserDetail(new Request(`${origin}${detailPath}?${query}`, {
      headers: { Cookie: cookies?.join("; ") ?? "" },
    }));
    assert.equal(response.status, status, await response.clone().text());
    await assertContract(detailPath, "GET", response);
    return response.json();
  }
  await detail(401);
  await detail(422, admin, "");
  await detail(404, admin, "missing-account");
  for (const user of [accounts.student, accounts.verifier]) await detail(403, user.session);
  const { data: initialDetail } = await detail(200, admin);
  assert.equal(initialDetail.email, email);
  assert.deepEqual(initialDetail.accessChanges, []);
  const { data: firstPage } = await call("GET", 200, admin);
  assert.equal(firstPage.users.length, 20);
  const { data: secondPage } = await call("GET", 200, admin, undefined, "?page=2");
  assert.equal(secondPage.page, 2);
  assert.ok(!firstPage.users.some((row: { id: string }) => row.id === secondPage.users[0].id));
  const { data: descending } = await call("GET", 200, admin, undefined, "?q=compact-table&sort=name&direction=desc");
  assert.equal(descending.total, 21);
  assert.equal(descending.users[0].name, "Compact table 20");
  assert.equal(descending.users[19].name, "Compact table 01");
  const { data: last } = await call("GET", 200, admin, undefined, "?q=compact-table&sort=name&direction=desc&page=99");
  assert.equal(last.page, 2);
  assert.equal(last.users[0].name, "Compact table 00");
  for (const direction of ["asc", "desc"]) {
    const { data: byProvider } = await call("GET", 200, admin, undefined, "?sort=linkedProviders&direction=" + direction);
    const linked = byProvider.users.map((row: { linkedProviders: string[] }) => row.linkedProviders.join());
    const known = linked.filter(Boolean);
    assert.ok(known.length > 0);
    // Accounts without a sign-in method always come last.
    assert.deepEqual(linked, [...(direction === "asc" ? [...known].sort() : [...known].sort().reverse()), ...linked.filter((value: string) => !value)]);
  }
  await call("GET", 422, admin, undefined, "?sort=token");
  const { data: matches } = await call("GET", 200, admin, undefined, "?q=admin-assignment-target&role=mahasiswa");
  const [listed] = matches.users;
  assert.equal(matches.total, 1);
  assert.equal(listed.id, target.data.id);
  assert.equal(listed.profileComplete, false);
  assert.equal(listed.emailVerified, true);
  assert.deepEqual(listed.linkedProviders, ["credential"]);
  assert.ok(Date.parse(listed.lastSignInAt) >= Date.parse(listed.createdAt));
  assert.ok(!("nim" in listed) && !("password" in listed) && !("token" in listed));
  const { data: literal } = await call("GET", 200, admin, undefined, "?q=%25");
  assert.equal(literal.total, 0);

  const createPath = path + "/create";
  const createInput = { name: "Kaprodi IF", email: "new-kaprodi@example.test", password,
    role: "verifikator", verifierUnit: "kaprodi", studyProgramCode: "IF" };
  async function create(status: number, session?: string[], input = createInput, requestOrigin = origin) {
    const response = await routes.createAdminAccount(new Request(origin + createPath, {
      method: "POST",
      headers: { Origin: requestOrigin, "Content-Type": "application/json", Cookie: session?.join("; ") ?? "" },
      body: JSON.stringify(input),
    }));
    assert.equal(response.status, status, await response.clone().text());
    await assertContract(createPath, "POST", response);
    return response.json();
  }
  await create(401);
  await create(403, accounts.verifier.session);
  await create(403, admin, createInput, "https://example.test");
  await create(422, admin, { ...createInput, studyProgramCode: "" });
  const { data: created } = await create(201, admin);
  await create(409, admin, { ...createInput, email: createInput.email.toUpperCase() });
  const { data: newAccounts } = await call("GET", 200, admin, undefined, "?q=new-kaprodi&sort=createdAt&direction=desc");
  assert.equal(newAccounts.users[0].id, created.id);
  assert.equal(newAccounts.users[0].lastSignInAt, null);
  assert.equal(newAccounts.users[0].verifierStudyProgramCode, "IF");
  assert.deepEqual(newAccounts.users[0].linkedProviders, ["credential"]);
  const pending = await client("signIn", 403, { input: { email: createInput.email, password } });
  assert.equal((await pending.json()).error.code, "EMAIL_VERIFICATION_REQUIRED");
  await client("resendEmailCode", 200, { cookies: cookies(pending) });
  await client("verifyEmail", 200, { cookies: cookies(pending), input: { code: codes.get(createInput.email) } });
  const first = await signIn(client, createInput.email);
  await client("logout", 204, { cookies: first.session });
  const { data: signInHistory } = await call("GET", 200, admin, undefined, "?q=new-kaprodi&sort=lastSignInAt");
  assert.ok(Date.parse(signInHistory.users[0].lastSignInAt) >= Date.parse(signInHistory.users[0].createdAt));

  const payload = {
    userId: listed.id, verifierUnit: "kaprodi", studyProgramCode: "IF",
    confirmed: true, expectedUpdatedAt: listed.updatedAt,
  };

  await call("GET", 401);
  await call("PATCH", 401, undefined, payload);
  for (const user of [accounts.student, accounts.verifier]) {
    await call("GET", 403, user.session);
    await call("PATCH", 403, user.session, payload);
  }
  await call("PATCH", 403, admin, payload, "", "https://example.test");
  await call("PATCH", 422, admin, { ...payload, role: "admin" });
  await call("PATCH", 422, admin, { ...payload, verifierUnit: "INVALID" });
  await call("PATCH", 422, admin, { ...payload, studyProgramCode: null });
  await call("PATCH", 422, admin, { ...payload, confirmed: false });
  const unverified = "admin-assignment-unverified@example.test";
  await client("signUp", 201, { input: { name: "Belum diverifikasi", email: unverified, password }, verify: false });
  const awaiting = await userByEmail(db, unverified);
  const { data: promoted } = await call("PATCH", 200, admin, { ...payload, role: "admin", verifierUnit: null, studyProgramCode: null, userId: awaiting.id, expectedUpdatedAt: awaiting.updatedAt.toISOString() });
  assert.equal(promoted.role, "admin");
  const { data: demoted } = await call("PATCH", 200, admin, { ...payload, userId: awaiting.id, expectedUpdatedAt: promoted.updatedAt });
  assert.equal(demoted.role, "verifikator");
  const before = await userByEmail(db, accounts.student.data.email);
  const { data: studentAssigned } = await call("PATCH", 200, admin, { ...payload, userId: before.id, expectedUpdatedAt: before.updatedAt.toISOString() });
  assert.equal((await userByEmail(db, before.email)).nim, before.nim);
  const { data: restored } = await call("PATCH", 200, admin, { ...payload, role: "mahasiswa", verifierUnit: null, studyProgramCode: null, userId: before.id, expectedUpdatedAt: studentAssigned.updatedAt });
  assert.equal(restored.profileComplete, true);

  const { data: assigned } = await call("PATCH", 200, admin, payload);
  assert.equal(assigned.role, "verifikator");
  assert.equal(assigned.verifierUnit, "kaprodi");
  assert.equal(assigned.verifierStudyProgramCode, "IF");
  await client("me", 401, { cookies: target.session });
  await call("PATCH", 409, admin, payload);
  const newSession = await signIn(client, email);
  assert.equal(newSession.data.nextPath, "/dashboard/verifikator/kaprodi");
  const { data: unitMatches } = await call("GET", 200, admin, undefined, "?q=admin-assignment-target&unit=kaprodi");
  assert.equal(unitMatches.users[0].id, listed.id);
  await call("PATCH", 200, admin, { ...payload, expectedUpdatedAt: assigned.updatedAt, verifierUnit: "akademik", studyProgramCode: null });
  await client("me", 401, { cookies: newSession.session });
  const { data: updatedDetail } = await detail(200, admin);
  const actor = await userByEmail(db, accounts.admin.data.email);
  assert.equal(updatedDetail.verifierUnit, "akademik");
  assert.deepEqual(updatedDetail.accessChanges.map((change: { actorName: string; previousUnit: string; nextUnit: string }) =>
    [change.actorName, change.previousUnit, change.nextUnit]), [[actor.name, "kaprodi", "akademik"], [actor.name, null, "kaprodi"]]);
  const changes = await db.select().from(userAccessChanges).where(eq(userAccessChanges.userId, listed.id));
  assert.equal(changes.length, 2);
  assert.deepEqual(changes.map(({ actorId, previousRole, nextRole, nextUnit }) => [actorId, previousRole, nextRole, nextUnit]), [
    [accounts.admin.data.id, "mahasiswa", "verifikator", "kaprodi"],
    [accounts.admin.data.id, "verifikator", "verifikator", "akademik"],
  ]);
  const active = await signIn(client, email);
  const freeze = { action: "freeze", confirmed: true, userId: listed.id, expectedUpdatedAt: updatedDetail.updatedAt, reason: "Peninjauan akses" };
  await call("POST", 401, undefined, freeze);
  await call("POST", 403, accounts.verifier.session, freeze);
  await call("POST", 403, admin, freeze, "", "https://example.test");
  await call("POST", 422, admin, { ...freeze, reason: undefined });
  await call("POST", 422, admin, { ...freeze, confirmed: false });
  await call("POST", 200, admin, freeze);
  await client("me", 401, { cookies: active.session });
  const refused = await client("signIn", 403, { input: { email, password } });
  assert.equal((await refused.json()).error.code, "ACCOUNT_FROZEN");
  const { data: frozen } = await detail(200, admin);
  assert.equal(frozen.frozen, true);
  assert.equal(frozen.accessChanges[0].reason, freeze.reason);
  await call("POST", 409, admin, { ...freeze, action: "unfreeze" });
  await call("POST", 200, admin, { ...freeze, action: "unfreeze", expectedUpdatedAt: frozen.updatedAt });
  const reactivated = await signIn(client, email);
  const { data: live } = await detail(200, admin);
  await call("POST", 200, admin, { ...freeze, action: "delete", expectedUpdatedAt: live.updatedAt });
  await detail(404, admin);
  await client("me", 401, { cookies: reactivated.session });
  assert.deepEqual(await db.select().from(authAccounts).where(eq(authAccounts.userId, listed.id)), []);
  const audit = await db.select().from(userAccessChanges).where(eq(userAccessChanges.userId, listed.id));
  assert.deepEqual(audit.map((entry) => entry.action).sort(), ["assignment", "assignment", "delete", "freeze", "unfreeze"]);
}
