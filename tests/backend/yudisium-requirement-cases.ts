import assert from "node:assert/strict";
import { eq, inArray, sql } from "drizzle-orm";
import type { AuthConfig } from "../../src/server/auth/config";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import { applicationUnitReviews, users, yudisiumApplications, yudisiumPeriods } from "../../src/server/db/schema";
import { submitApplication } from "../../src/server/yudisium/submission";
import { assertContract } from "./api-contract";
import { origin, type signIn } from "./fixture";
import { requirementsFixtures, seedYudisiumRequirementFixtures } from "./yudisium-requirement-fixture";

type Accounts = Record<"admin" | "student" | "otherStudent" | "verifier" | "kaprodi", Awaited<ReturnType<typeof signIn>>>;

export async function yudisiumRequirementCases(db: Database, config: AuthConfig, accounts: Accounts) {
  const routes = createAuthMetaRoutes(db, config);
  const route = {
    admin: ["/api/admin/yudisium-requirements", "GET", routes.adminYudisiumRequirements],
    save: ["/api/admin/yudisium-requirements", "PUT", routes.saveYudisiumRequirements],
    student: ["/api/students/yudisium-requirements", "GET", routes.studentYudisiumRequirements],
    verifier: ["/api/verifiers/yudisium-requirements", "GET", routes.verifierYudisiumRequirements],
  } as const;
  async function call(key: keyof typeof route, account?: keyof Accounts, query = "", body?: unknown, site = origin) {
    const [path, method, handler] = route[key];
    const response = await handler(new Request(origin + path + query, {
      method,
      headers: { cookie: account ? accounts[account].session.join("; ") : "", origin: site, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    await assertContract(path, method, response);
    return { status: response.status, body: await response.json() };
  }
  const now = Date.now();
  const day = 86400000;
  const initial = [{ name: "Bebas pinjam", instructions: "Periksa status pinjaman." }];
  const next = [{ name: "Bukti bebas pinjam", instructions: "Simpan bukti dari perpustakaan." }];
  const special = [{ name: "Persetujuan sidang", instructions: "Periksa dengan Kaprodi." }];
  const fixturePeriods = ["requirements-current", "requirements-next", ...Array.from({ length: 20 }, (_, i) => `requirements-legacy-${i}`)];
  const [current, following] = fixturePeriods;
  const q = (id: string) => `?periodId=${id}`;
  const [lockedExample, draftExample] = requirementsFixtures;
  const kaprodi = eq(users.id, accounts.kaprodi.data.id);
  const [previous] = await db.select({ program: users.verifierStudyProgramCode }).from(users).where(kaprodi);
  await db.insert(yudisiumPeriods).values([
    { id: current, code: current, name: "Periode sekarang", startsAt: new Date(now - day), endsAt: new Date(now + day) },
    { id: following, code: following, name: "Periode berikutnya", startsAt: new Date(now + day), endsAt: new Date(now + 2 * day) },
    ...fixturePeriods.slice(2).map((id) => ({ id, code: id, name: id, endsAt: new Date(now - day) })),
  ]);
  const seeded = await seedYudisiumRequirementFixtures(db);
  try {
    assert.equal(seeded.length, 2);
    assert.equal(seeded.flatMap(({ requirements }) => Object.values(requirements).flat()).length, 21);
    assert.equal(new Set(seeded.flatMap(({ requirements }) => Object.keys(requirements))).size, 6);
    assert.deepEqual(await seedYudisiumRequirementFixtures(db), []);
    const lockedFixture = (await call("admin", "admin", q(lockedExample.id))).body.data;
    assert.equal(lockedFixture.locked, true);
    assert.deepEqual(lockedFixture.requirements, lockedExample.requirements);
    assert.equal(lockedFixture.requirements.keuangan, undefined);
    const draftFixture = (await call("admin", "admin", q(draftExample.id))).body.data;
    assert.equal(draftFixture.locked, false);
    assert.deepEqual(draftFixture.requirements, draftExample.requirements);
    const changeFixture = {
      periodId: lockedExample.id, unit: "akademik", expectedUpdatedAt: lockedFixture.updatedAt, requirements: [],
    };
    assert.equal((await call("save", "admin", "", changeFixture)).body.error.code, "YUDISIUM_REQUIREMENTS_LOCKED");

    const get = await call("admin", "admin", q(current));
    assert.equal(get.status, 200);
    assert.deepEqual(get.body.data.requirements, {});
    assert.equal((await call("admin", undefined, q(current))).status, 401);
    assert.equal((await call("admin", "student", q(current))).status, 403);
    assert.equal((await call("admin", "admin", q("missing"))).status, 404);
    const payload = { periodId: current, unit: "perpustakaan", requirements: initial, expectedUpdatedAt: get.body.data.updatedAt };
    assert.equal((await call("save", "verifier", "", payload)).status, 403);
    assert.equal((await call("save", "admin", "", payload, "https://other.test")).status, 403);
    assert.equal((await call("save", "admin", "", { ...payload, unit: "unknown" })).status, 422);
    assert.equal((await call("save", "admin", "", { ...payload, requirements: [{ name: " ", instructions: "x" }] })).status, 422);
    assert.equal((await call("save", "admin", "", { ...payload, requirements: Array(9).fill(initial[0]) })).status, 422);
    const concurrent = await Promise.all([call("save", "admin", "", payload), call("save", "admin", "", payload)]);
    assert.deepEqual(concurrent.map(({ status }) => status).sort(), [200, 409]);
    const updated = concurrent.find(({ status }) => status === 200)!.body.data;
    assert.deepEqual(updated.requirements.perpustakaan, initial);
    assert.equal((await call("save", "admin", "", { ...payload, unit: "kaprodi", requirements: special, expectedUpdatedAt: updated.updatedAt })).status, 200);

    await db.update(yudisiumPeriods).set({ isActive: true }).where(eq(yudisiumPeriods.id, current));
    const draft = await call("student", "student");
    assert.equal(draft.status, 200);
    assert.deepEqual(draft.body.data.rows, [{ id: current, period: "Periode sekarang", submitted: false, requirements: { perpustakaan: initial, kaprodi: special } }]);
    assert.equal((await call("student", "verifier")).status, 403);
    assert.equal((await call("verifier", "student")).status, 403);
    assert.equal((await call("verifier", "kaprodi")).status, 403);
    assert.equal((await call("student", "student", "?page=0")).status, 422);
    assert.equal((await call("save", "admin", "", payload)).body.error.code, "YUDISIUM_REQUIREMENTS_LOCKED");

    const app = await submitApplication(db, accounts.student.data.id, current);
    const otherApp = await submitApplication(db, accounts.otherStudent.data.id, current);
    const locked = await call("admin", "admin", q(current));
    assert.equal(locked.body.data.locked, true);
    await db.update(yudisiumPeriods).set({ isActive: false }).where(eq(yudisiumPeriods.id, current));
    assert.equal((await call("save", "admin", "", payload)).body.error.code, "YUDISIUM_REQUIREMENTS_LOCKED");
    const followingPeriod = (await call("admin", "admin", q(following))).body.data;
    assert.equal((await call("save", "admin", "", { ...payload, periodId: following, requirements: next, expectedUpdatedAt: followingPeriod.updatedAt })).status, 200);
    const stored = await call("student", "student", `?studentId=${accounts.otherStudent.data.id}`);
    assert.deepEqual(stored.body.data.rows, [{ ...draft.body.data.rows[0], submitted: true }]);
    const verifier = await call("verifier", "verifier", "?unit=kaprodi");
    assert.equal(verifier.status, 200);
    assert.deepEqual(verifier.body.data.rows.map((row: { requirements: unknown }) => row.requirements), [initial, initial]);
    await db.update(users).set({ verifierStudyProgramCode: "IF" }).where(kaprodi);
    const scoped = await call("verifier", "kaprodi");
    assert.equal(scoped.status, 200);
    assert.deepEqual(scoped.body.data.rows.map(({ id, requirements }: { id: string; requirements: unknown }) => ({ id, requirements })), [{ id: app.id, requirements: special }]);
    assert.ok(!scoped.body.data.rows.some(({ id }: { id: string }) => id === otherApp.id));

    const legacy = fixturePeriods.slice(2).map((periodId, i) => ({
      id: periodId, periodId, studentId: accounts.student.data.id, submittedAt: new Date(now - (i + 1) * day),
    }));
    await db.insert(yudisiumApplications).values(legacy);
    await db.insert(applicationUnitReviews).values(legacy.map(({ id }) => ({ id, applicationId: id, unit: "perpustakaan" as const })));
    for (const [role, account] of [["student", "student"], ["verifier", "verifier"]] as const) {
      const start = performance.now();
      const first = (await call(role, account, "?page=1")).body.data;
      const second = (await call(role, account, "?page=2")).body.data;
      assert.equal(first.rows.length, 20);
      assert.equal(first.hasNext, true);
      assert.equal(second.rows.length, role === "student" ? 1 : 2);
      assert.equal(second.hasNext, false);
      assert.equal(first.rows.filter(({ requirements }: { requirements: object }) => Object.keys(requirements).length > 0).length, role === "student" ? 1 : 2);
      console.info(`#130 ${role} two paginated reads including auth and contract check: ${Math.round(performance.now() - start)} ms`);
    }
    const execution = await db.execute(sql`explain (analyze, buffers) select requirements_snapshot from yudisium_applications
      where student_id = ${accounts.student.data.id} order by submitted_at desc limit 21`);
    assert.ok(execution.rows.length > 0);
    const timing = execution.rows.find((row) => String(row["QUERY PLAN"]).startsWith("Execution Time:"));
    assert.ok(timing);
    console.info(`#130 PostgreSQL snapshot lookup: ${timing["QUERY PLAN"]}`);
  } finally {
    await db.delete(yudisiumApplications).where(inArray(yudisiumApplications.periodId, fixturePeriods));
    await db.delete(yudisiumPeriods).where(inArray(yudisiumPeriods.id, fixturePeriods));
    if (seeded.length) await db.delete(yudisiumPeriods).where(inArray(yudisiumPeriods.id, seeded.map(({ id }) => id)));
    await db.update(users).set({ verifierStudyProgramCode: previous.program }).where(kaprodi);
  }
}
