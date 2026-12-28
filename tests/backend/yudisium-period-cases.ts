import assert from "node:assert/strict";
import { eq, inArray } from "drizzle-orm";
import type { AuthConfig } from "../../src/server/auth/config";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import { requireOpenYudisiumPeriod, submitApplication } from "../../src/server/yudisium/submission";
import type { Database } from "../../src/server/db";
import { applicationUnitReviews, yudisiumApplications, yudisiumPeriods } from "../../src/server/db/schema";
import { verifierUnits } from "../../src/server/auth/policy";
import { assertContract } from "./api-contract";
import { origin, type signIn } from "./fixture";

type Accounts = Record<"admin" | "student" | "verifier", Awaited<ReturnType<typeof signIn>>>;

export async function yudisiumPeriodCases(db: Database, config: AuthConfig, accounts: Accounts) {
  const routes = createAuthMetaRoutes(db, config);
  const path = "/api/admin/yudisium-periods";
  const methods = { GET: routes.adminYudisiumPeriods, POST: routes.createYudisiumPeriod, PATCH: routes.setYudisiumPeriodStatus };

  async function call(method: keyof typeof methods, expected: number, session?: string[], body?: unknown, requestOrigin = origin, query = "") {
    const response = await methods[method](new Request(origin + path + query, {
      method,
      headers: { cookie: session?.join("; ") ?? "", origin: requestOrigin, "content-type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify(body),
    }));
    assert.equal(response.status, expected, await response.clone().text());
    await assertContract(path, method, response);
    return response.json();
  }

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const date = (days: number) => new Date(now + days * day).toISOString();
  const draft = { code: "TEST-PERIOD", name: "Periode uji", startsAt: date(1), endsAt: date(2) };
  const admin = accounts.admin.session;
  const studentId = accounts.student.data.id as string;
  async function checkAvailability(isOpen: boolean) {
    const studentPath = "/api/students/yudisium-availability";
    const response = await routes.studentYudisiumAvailability(new Request(origin + studentPath, {
      headers: { cookie: accounts.student.session.join("; ") },
    }));
    assert.equal(response.status, 200);
    await assertContract(studentPath, "GET", response);
    assert.deepEqual((await response.json()).data, { isOpen });
  }
  await call("GET", 401);
  await call("GET", 403, accounts.student.session);
  const { data: empty } = await call("GET", 200, admin);
  assert.deepEqual(empty, { periods: [], total: 0, hasNext: false });
  await call("POST", 403, accounts.verifier.session, draft);
  await call("POST", 403, admin, draft, "https://example.test");
  await call("POST", 422, admin, { ...draft, isActive: true });
  await call("POST", 422, admin, { code: draft.code, name: draft.name });
  const januaryStartWib = "2027-01-01T00:15:00+07:00";
  const previousYearUtc = "2026-12-31T17:15:00Z";
  const orderError = [{ field: "endsAt", message: "Batas pendaftaran harus setelah waktu mulai pendaftaran." }];
  const equalInstants = await call("POST", 422, admin, { ...draft, startsAt: januaryStartWib, endsAt: previousYearUtc });
  assert.deepEqual(equalInstants.error.fields, orderError);
  await call("POST", 422, admin, { ...draft, startsAt: "2027-01-01T08:00" });
  const { data: period } = await call("POST", 201, admin, draft);
  const fixtures = Array.from({ length: 20 }, (_, index) => ({
    id: `period-page-${index}`, code: `PAGE-${index}`, name: `Periode ${index}`,
    startsAt: index === 0 ? null : new Date(date(index + 1)),
  }));
  try {
    assert.equal(period.isActive, false);
    assert.equal(period.status, "closed");
    assert.equal(period.startsAt, draft.startsAt);
    assert.equal(period.endsAt, draft.endsAt);
    await checkAvailability(false);
    const { data: first } = await call("GET", 200, admin);
    assert.equal(first.periods[0].id, period.id);
    assert.equal(first.total, 1);
    await db.insert(yudisiumPeriods).values(fixtures.slice(0, 19));
    const { data: twenty } = await call("GET", 200, admin);
    assert.equal(twenty.periods.length, 20);
    assert.equal(twenty.total, 20);
    assert.equal(twenty.hasNext, false);
    await db.insert(yudisiumPeriods).values(fixtures[19]);
    const { data: twentyOne } = await call("GET", 200, admin);
    assert.equal(twentyOne.total, 21);
    assert.equal(twentyOne.hasNext, true);
    assert.deepEqual(twentyOne.periods.map((row: { id: string }) => row.id), [...fixtures.slice(1)].reverse().map(({ id }) => id).concat(period.id));
    const { data: second } = await call("GET", 200, admin, undefined, origin, "?page=2");
    assert.equal(second.total, 21);
    assert.equal(second.hasNext, false);
    assert.deepEqual(second.periods.map((row: { id: string }) => row.id), [fixtures[0].id]);
    const { data: beyond } = await call("GET", 200, admin, undefined, origin, "?page=3");
    assert.deepEqual(beyond, { periods: [], total: 21, hasNext: false });
    const sorted = async (sort: string, direction: string) =>
      (await call("GET", 200, admin, undefined, origin, `?sort=${sort}&direction=${direction}`)).data.periods.map((row: { id: string }) => row.id);
    assert.equal((await sorted("name", "desc"))[0], period.id);
    assert.equal((await sorted("name", "asc"))[0], fixtures[0].id);
    assert.equal((await sorted("startsAt", "asc"))[0], period.id);
    assert.equal((await sorted("endsAt", "asc"))[0], period.id);
    assert.equal((await sorted("endsAt", "desc"))[0], period.id);
    await db.update(yudisiumPeriods).set({ isActive: true }).where(eq(yudisiumPeriods.id, fixtures[0].id));
    assert.equal((await sorted("status", "asc"))[0], fixtures[0].id);
    assert.ok(!(await sorted("status", "desc")).includes(fixtures[0].id));
    await db.update(yudisiumPeriods).set({ isActive: false }).where(eq(yudisiumPeriods.id, fixtures[0].id));
    await call("GET", 422, admin, undefined, origin, "?sort=code");
    await call("POST", 409, admin, draft);
    await assert.rejects(submitApplication(db, studentId, period.id), { code: "YUDISIUM_PERIOD_CLOSED" });
    const open = { periodId: period.id, isActive: true, expectedUpdatedAt: period.updatedAt, confirmed: true };
    await call("PATCH", 403, accounts.verifier.session, open);
    await call("PATCH", 422, admin, { ...open, confirmed: false });
    const { data: scheduled } = await call("PATCH", 200, admin, open);
    assert.equal(scheduled.isActive, true);
    assert.equal(scheduled.status, "scheduled");
    await checkAvailability(false);
    await assert.rejects(submitApplication(db, studentId, period.id), { code: "YUDISIUM_PERIOD_CLOSED" });
    await assert.rejects(db.transaction((tx) => requireOpenYudisiumPeriod(tx, period.id, "revision")), { code: "YUDISIUM_REVISION_CLOSED" });

    const schedule = { periodId: period.id, expectedUpdatedAt: scheduled.updatedAt, confirmed: true, startsAt: date(-2), endsAt: date(-1) };
    const earlierEnd = await call("PATCH", 422, admin, { ...schedule, startsAt: januaryStartWib, endsAt: "2026-12-31T17:14:00Z" });
    assert.deepEqual(earlierEnd.error.fields, orderError);
    await call("PATCH", 409, admin, { ...schedule, expectedUpdatedAt: period.updatedAt });
    const { data: expired } = await call("PATCH", 200, admin, schedule);
    assert.equal(expired.isActive, true);
    assert.equal(expired.status, "closed");
    await checkAvailability(false);
    await assert.rejects(submitApplication(db, studentId, period.id), { code: "YUDISIUM_PERIOD_CLOSED" });
    await assert.rejects(db.transaction((tx) => requireOpenYudisiumPeriod(tx, period.id, "revision")), { code: "YUDISIUM_REVISION_CLOSED" });

    const { data: opened } = await call("PATCH", 200, admin, { ...schedule, expectedUpdatedAt: expired.updatedAt, endsAt: date(1) });
    assert.equal(opened.status, "open");
    await checkAvailability(true);
    await db.transaction((tx) => requireOpenYudisiumPeriod(tx, period.id, "revision"));
    await assert.rejects(submitApplication(db, accounts.verifier.data.id, period.id), { code: "FORBIDDEN" });
    const submissions = await Promise.allSettled([
      submitApplication(db, studentId, period.id),
      submitApplication(db, studentId, period.id),
    ]);
    const application = submissions.find((result) => result.status === "fulfilled");
    assert.ok(application);
    assert.equal(application.value.periodId, period.id);
    const rejected = submissions.find((result) => result.status === "rejected");
    assert.equal(rejected?.reason.code, "YUDISIUM_APPLICATION_EXISTS");
    const reviews = await db.select().from(applicationUnitReviews).where(eq(applicationUnitReviews.applicationId, application.value.id));
    assert.deepEqual(reviews.map((review) => review.unit).sort(), [...verifierUnits].sort());
    assert.ok(reviews.every((review) => review.status === "menunggu"));
    const close = { ...open, isActive: false };
    await call("PATCH", 409, admin, close);
    const { data: closed } = await call("PATCH", 200, admin, { ...close, expectedUpdatedAt: opened.updatedAt });
    assert.equal(closed.isActive, false);
    assert.equal(closed.status, "closed");
    await checkAvailability(false);
    await assert.rejects(submitApplication(db, studentId, period.id), { code: "YUDISIUM_PERIOD_CLOSED" });
    await assert.rejects(db.transaction((tx) => requireOpenYudisiumPeriod(tx, period.id, "revision")), { code: "YUDISIUM_REVISION_CLOSED" });
    const monitoring = await routes.adminApplications(new Request(origin + "/api/admin/applications?periodId=" + period.id, {
      headers: { cookie: admin.join("; ") },
    }));
    assert.equal(monitoring.status, 200);
    assert.equal((await monitoring.json()).data.applications[0].id, application.value.id);
  } finally {
    await db.delete(yudisiumApplications).where(eq(yudisiumApplications.periodId, period.id));
    await db.delete(yudisiumPeriods).where(inArray(yudisiumPeriods.id, fixtures.map(({ id }) => id)));
    await db.delete(yudisiumPeriods).where(eq(yudisiumPeriods.id, period.id));
  }
}
