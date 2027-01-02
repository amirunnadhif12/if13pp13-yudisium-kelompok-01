import assert from "node:assert/strict";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { inArray, sql } from "drizzle-orm";
import { app } from "../../src/server/api/app";
import { adminDashboardResponse, adminDashboardStatement } from "../../src/server/auth/admin-dashboard";
import type { AuthConfig } from "../../src/server/auth/config";
import { verifierUnits } from "../../src/server/auth/policy";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import { applicationUnitReviews, applicationVerificationEvents, users, yudisiumApplications, yudisiumPeriods } from "../../src/server/db/schema";
import { assertContract } from "./api-contract";
import { origin, type signIn } from "./fixture";

type Accounts = Record<"admin" | "student" | "verifier", Awaited<ReturnType<typeof signIn>>>;

export async function adminDashboardCases(db: Database, config: AuthConfig, accounts: Accounts) {
  const route = createAuthMetaRoutes(db, config).adminDashboard;
  const path = "/api/admin/dashboard";
  const openapi = await app.request("/api/doc");
  assert.equal(openapi.status, 200);
  const document = await openapi.json();
  const { responses } = document.paths[path].get;
  const validator = addFormats(new Ajv2020({ strict: false, allErrors: true }));
  const uri = "https://dashboard.test/openapi";
  validator.addSchema(document, uri, undefined, false);
  const scalar = await app.request("/api/docs");
  assert.equal(scalar.status, 200);
  assert.match(await scalar.text(), /\/api\/doc/);
  async function get(status: number, role?: keyof Accounts, query = "") {
    const response = await route(new Request(origin + path + query, {
      headers: { Cookie: role ? accounts[role].session.join("; ") : "" },
    }));
    assert.equal(response.status, status, await response.clone().text());
    await assertContract(path, "GET", response);
    assert.ok(responses[status].headers["Cache-Control"]);
    const validate = validator.compile({
      $ref: uri + "#/paths/~1api~1admin~1dashboard/get/responses/" + status + "/content/application~1json/schema",
    });
    const body = await response.json();
    assert.ok(validate(body), JSON.stringify(validate.errors));
    return body;
  }
  async function dashboard(query = "") {
    const body = await get(200, "admin", query) as { data: unknown };
    return adminDashboardResponse.parse(body.data);
  }

  await get(401, undefined, "?periodId=");
  await get(403, "student");
  await get(403, "verifier");
  await get(404, "admin", "?periodId=dashboard-missing");
  await get(422, "admin", "?periodId=");
  await get(422, "admin", "?periodId=a&periodId=b");
  const empty = await dashboard();
  assert.deepEqual(empty, {
    period: null, statistics: { total: 0, menunggu: 0, ditolak: 0, lengkap: 0, dihentikan: 0 }, stuckApplications: 0,
    unitQueues: verifierUnits.map((unit) => ({ unit, menunggu: 0 })),
    unattendedApplications: [], recentActivities: [],
  });

  const now = Date.now();
  const day = 86_400_000;
  const back = (days: number) => new Date(now - days * day - 3_600_000);
  const periodId = "dashboard-active";
  const pastId = "dashboard-past";
  const scheduledId = "dashboard-scheduled";
  const periodIds = [periodId, pastId, scheduledId];
  const untreated = Array.from({ length: 21 }, (_, index) => `untouched-${String(index).padStart(2, "0")}`);
  const appIds = [...untreated, "partial", "rejected", "complete", "legacy", "resubmitted", "historical", "stopped"].map((id) => "dashboard-" + id);
  const studentIds = appIds.map((id) => id + "-student");
  try {
    await db.insert(yudisiumPeriods).values([
      { id: periodId, code: "DASH-A", name: "Aktif", isActive: true, startsAt: back(5) },
      { id: pastId, code: "DASH-P", name: "Arsip", isActive: true, startsAt: back(40), endsAt: back(25) },
      { id: scheduledId, code: "DASH-S", name: "Mendatang", isActive: true, startsAt: new Date(now + day) },
    ]);
    await db.insert(users).values(studentIds.map((id) => ({ id, email: id + "@example.test", name: id, role: "mahasiswa" as const })));
    await db.insert(yudisiumApplications).values(appIds.map((id, index) => ({
      id, studentId: studentIds[index], periodId: id.endsWith("historical") ? pastId : periodId, submittedAt: back(25 - index),
      stoppedAt: id.endsWith("stopped") ? back(1) : null,
    })));
    await db.insert(applicationUnitReviews).values([
      ...verifierUnits.map((unit) => ({ id: "dashboard-complete-" + unit, applicationId: "dashboard-complete", unit, status: "disetujui" as const })),
      { id: "dashboard-partial-review", applicationId: "dashboard-partial", unit: "akademik", status: "disetujui" },
      { id: "dashboard-rejected-review", applicationId: "dashboard-rejected", unit: "perpustakaan", status: "ditolak" },
      { id: "dashboard-legacy-review", applicationId: "dashboard-legacy", unit: "keuangan", decidedAt: back(1) },
      ...verifierUnits.map((unit) => ({ id: "dashboard-stopped-" + unit, applicationId: "dashboard-stopped", unit, status: unit === "akademik" ? "ditolak" as const : "disetujui" as const })),
    ]);
    await db.insert(applicationVerificationEvents).values([
      ...Array.from({ length: 11 }, (_, index) => ({
        id: `dashboard-event-${String(index).padStart(2, "0")}`, applicationId: "dashboard-resubmitted", unit: "perpustakaan" as const,
        eventType: "resubmitted" as const, decisionStatus: "menunggu" as const, actorName: "Mahasiswa QA", actorRole: "mahasiswa" as const, createdAt: back(0),
      })),
      {
        id: "dashboard-event-stop", applicationId: "dashboard-stopped", eventType: "stopped", reason: "Atas permintaan mahasiswa",
        actorName: "Admin QA", actorRole: "admin", createdAt: new Date(now),
      },
      {
        id: "dashboard-event-old", applicationId: "dashboard-historical", unit: "perpustakaan", eventType: "approved",
        decisionStatus: "disetujui", actorName: "Verifikator QA", actorRole: "verifikator", createdAt: new Date(now),
      },
    ]);

    const data = await dashboard();
    assert.deepEqual(data.period, { id: periodId, name: "Aktif", code: "DASH-A", isActive: true });
    assert.deepEqual(data.statistics, { total: 26, menunggu: 24, ditolak: 1, lengkap: 1, dihentikan: 1 });
    assert.equal(data.stuckApplications, 0);
    assert.deepEqual(data.unitQueues, verifierUnits.map((unit) => ({
      unit, menunggu: unit === "perpustakaan" || unit === "akademik" ? 24 : 25,
    })));
    assert.deepEqual(data.unattendedApplications.map(({ applicationId, waitingDays, status }) =>
      [applicationId, waitingDays, status]), untreated.slice(0, 20).map((id, index) => ["dashboard-" + id, 25 - index, "menunggu"]));
    assert.deepEqual(data.recentActivities.map(({ id, applicationId }) => [id, applicationId]),
      [["dashboard-event-stop", "dashboard-stopped"], ...Array.from({ length: 9 }, (_, index) => [`dashboard-event-${String(10 - index).padStart(2, "0")}`, "dashboard-resubmitted"])]);

    const historical = await dashboard("?periodId=" + pastId);
    assert.equal(historical.period?.isActive, false);
    assert.equal(historical.statistics.total, 1);
    assert.deepEqual(historical.unattendedApplications, []);
    assert.equal(historical.recentActivities[0].applicationId, "dashboard-historical");
    const scheduled = await dashboard("?periodId=" + scheduledId);
    assert.equal(scheduled.statistics.total, 0);
    assert.equal(scheduled.period?.isActive, false);

    const timings: number[] = [];
    for (let attempt = 0; attempt < 5; attempt++) {
      const { rows } = await db.execute(sql`explain (analyze, buffers) ${adminDashboardStatement(periodId)}`);
      const timing = rows.map((row) => /^Execution Time: ([\d.]+) ms$/.exec(String(row["QUERY PLAN"]))).find(Boolean);
      assert.ok(timing);
      timings.push(Number(timing[1]));
    }
    console.info("Dashboard query execution time (local fixture, 26 applications, 5 runs in ms):", timings);
  } finally {
    await db.delete(yudisiumApplications).where(inArray(yudisiumApplications.id, appIds));
    await db.delete(yudisiumPeriods).where(inArray(yudisiumPeriods.id, periodIds));
    await db.delete(users).where(inArray(users.id, studentIds));
  }
}
