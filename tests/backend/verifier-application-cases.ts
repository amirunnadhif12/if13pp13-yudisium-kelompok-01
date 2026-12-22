import assert from "node:assert/strict";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { AuthConfig } from "../../src/server/auth/config";
import { verifierUnits } from "../../src/server/auth/policy";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import { createSessionService } from "../../src/server/auth/session";
import type { Database } from "../../src/server/db";
import { applicationDocuments, applicationUnitReviews as reviews, users, yudisiumApplications as applications, yudisiumPeriods as periods } from "../../src/server/db/schema";
import { assertContract } from "./api-contract";
import { cookies, origin, staff, students, userByEmail } from "./fixture";

export async function verifierApplicationCases(db: Database, config: AuthConfig) {
  const routes = createAuthMetaRoutes(db, config);
  const auth = createSessionService(db, config);
  async function session(email: string) {
    const user = await userByEmail(db, email);
    const result = await auth.issue(new Headers(), user.id);
    return { session: cookies(new Response(null, { headers: result.headers })), data: { id: user.id } };
  }
  const sessions = await Promise.all(staff.map((member) => session(member.email)));
  const admin = sessions[0];
  const student = await session(students.first);
  const byUnit = new Map(verifierUnits.map((unit) => [unit, sessions[staff.findIndex((member) => member.verifierUnit === unit)]]));
  const kaprodi = byUnit.get("kaprodi")!;
  const perpus = byUnit.get("perpustakaan")!;
  const assignment = eq(users.id, kaprodi.data.id);
  const [original] = await db.select({ program: users.verifierStudyProgramCode }).from(users).where(assignment);

  const base = "/api/verifiers/applications";
  const period = "us07-qa";
  const ids = ["pending", "rejected", "approved", "other", "unassigned"].map((id) => period + "-" + id);
  const [pending, rejected, approved, other, unassigned] = ids;
  const studentIds = ids.map((id) => id + "-student");

  async function call(path: string, expected: number, account?: typeof admin, query: Record<string, string> = {}, input?: object) {
    const url = new URL(origin + base + path);
    url.search = new URLSearchParams(query).toString();
    const headers = new Headers({ Cookie: account?.session.join("; ") ?? "" });
    if (input) {
      headers.set("Origin", origin);
      headers.set("Content-Type", "application/json");
    }
    const route = path === "/decision" ? routes.verifierApplicationDecision : path === "/detail" ? routes.verifierApplicationDetail : routes.verifierApplications;
    const response = await route(new Request(url, {
      headers, method: input ? "POST" : "GET", body: input ? JSON.stringify(input) : undefined,
    }));
    assert.equal(response.status, expected, await response.clone().text());
    await assertContract(base + path, input ? "POST" : "GET", response);
    return response.json();
  }
  const list = (account = perpus, query: Record<string, string> = {}) => call("", 200, account, { periodId: period, ...query });
  const detail = (expected: number, account: typeof admin, applicationId = pending) => call("/detail", expected, account, { applicationId });
  const decide = (expected: number, account: typeof admin, applicationId: string, decision: string, reason?: string) =>
    call("/decision", expected, account, {}, { applicationId, decision, reason });

  try {
    await db.insert(periods).values({ id: period, code: "US07-QA", name: "US-07 QA", isActive: true, startsAt: new Date() });
    await db.insert(users).values(studentIds.map((id, index) => ({
      id, email: id + "@example.test", name: ["QA %_", "QA Revisi", "QA Lulus", "QA Prodi Lain", "QA Tanpa Unit"][index],
      role: "mahasiswa" as const, nim: String(3891000100 + index), studyProgramCode: index === 3 ? "SI" : "IF",
    })));
    const requirement = { name: "Surat QA", instructions: "Berkas pengujian" };
    await db.insert(applications).values(ids.map((id, index) => ({
      id, periodId: period, studentId: studentIds[index],
      submittedAt: sql`((statement_timestamp() at time zone 'Asia/Jakarta')::date - 1 + time '23:55') at time zone 'Asia/Jakarta'`,
      requirementsSnapshot: { perpustakaan: [requirement] },
    })));
    await db.insert(reviews).values(ids.flatMap((applicationId) => verifierUnits
      .filter((unit) => applicationId !== unassigned || unit !== "perpustakaan")
      .map((unit) => ({
        id: applicationId + "-" + unit, applicationId, unit,
        status: unit !== "perpustakaan" ? "menunggu" as const
          : applicationId === rejected ? "ditolak" as const : applicationId === approved ? "disetujui" as const : "menunggu" as const,
      }))));
    await db.insert(applicationDocuments).values(["perpustakaan", "akademik"].map((unit) => ({
      id: pending + "-" + unit + "-file", applicationId: pending, unit: unit as "perpustakaan" | "akademik",
      requirementIndex: 0, requirementName: requirement.name, fileName: "qa.pdf", mimeType: "application/pdf" as const, sizeBytes: 12,
    })));

    for (const path of ["", "/detail", "/decision"]) {
      const input = path === "/decision" ? {} : undefined;
      await call(path, 401, undefined, {}, input);
      await call(path, 403, student, {}, input);
      await call(path, 403, admin, {}, input);
      await db.update(users).set({ verifierStudyProgramCode: null }).where(assignment);
      await call(path, 403, kaprodi, {}, input);
    }
    await call("", 404, perpus, { periodId: "us07-missing" });
    await call("", 422, perpus, { pageSize: "101" });
    await detail(422, perpus, " ");
    await detail(404, perpus, "us07-missing");
    await decide(404, perpus, "us07-missing", "disetujui");
    await detail(403, perpus, unassigned);
    await decide(403, perpus, unassigned, "disetujui");

    await db.update(users).set({ verifierStudyProgramCode: "IF" }).where(assignment);
    assert.ok(!(await list(kaprodi)).data.items.some((item: { applicationId: string }) => item.applicationId === other));
    await detail(403, kaprodi, other);
    await decide(403, kaprodi, other, "disetujui");
    await db.update(users).set({ verifierStudyProgramCode: "SI" }).where(assignment);
    assert.deepEqual((await list(kaprodi)).data.items.map((item: { applicationId: string }) => item.applicationId), [other]);
    await detail(403, kaprodi, pending);
    await detail(200, kaprodi, other);
    await decide(200, kaprodi, other, "disetujui");
    await db.update(users).set({ verifierStudyProgramCode: "IF" }).where(assignment);

    const initial = (await list()).data;
    assert.deepEqual(initial.summary, { total: 4, menunggu: 2, disetujui: 1, ditolak: 1 });
    assert.deepEqual(initial.items.map((item: { applicationId: string }) => item.applicationId), [other, pending, approved, rejected]);
    for (const q of ["%", "_", "3891000100"]) {
      const result = (await list(perpus, { q, status: "menunggu", pageSize: "1" })).data;
      assert.deepEqual(result.summary, initial.summary);
      assert.equal(result.pagination.totalItems, 1);
      assert.equal(result.items[0].applicationId, pending);
      assert.equal(result.items[0].uploadedFilesCount, 1);
      assert.equal(result.items[0].requiredFilesCount, 1);
      assert.equal(result.items[0].waitingDays, 1);
    }
    for (const [status, applicationId, q] of [["disetujui", approved, "lulus"], ["ditolak", rejected, "revisi"]]) {
      const result = (await list(perpus, { q, status, pageSize: "1" })).data;
      assert.equal(result.pagination.totalItems, 1);
      assert.equal(result.items[0].applicationId, applicationId);
      assert.equal(result.items[0].waitingDays, null);
    }
    assert.deepEqual((await list(perpus, { q: "%", page: "2", pageSize: "1" })).data.items, []);
    await db.update(reviews).set({
      resubmittedAt: sql`((statement_timestamp() at time zone 'Asia/Jakarta')::date + time '00:05') at time zone 'Asia/Jakarta'`,
    }).where(and(eq(reviews.applicationId, pending), eq(reviews.unit, "perpustakaan")));
    const afterMidnight = (await detail(200, perpus)).data;
    assert.equal(afterMidnight.application.waitingDays, 0);
    const file = afterMidnight.checklist[0].document;
    assert.equal(file.previewUrl, "/api/documents/" + pending + "-perpustakaan-file");
    assert.equal(file.downloadUrl, file.previewUrl + "?download=1");

    for (const reason of [undefined, "  ", "a".repeat(501)]) {
      assert.equal(typeof (await decide(422, perpus, pending, "ditolak", reason)).error.fieldErrors.reason, "string");
    }

    for (const unit of verifierUnits) {
      const account = byUnit.get(unit)!;
      await detail(200, account);
      const [removed] = await db.delete(reviews)
        .where(and(eq(reviews.applicationId, unassigned), eq(reviews.unit, unit))).returning();
      await detail(403, account, unassigned);
      await decide(403, account, unassigned, "disetujui");
      if (removed) await db.insert(reviews).values(removed);
      await call("/decision", 422, account, {}, { applicationId: pending, unit, decision: "disetujui" });
    }
    const parallel = await Promise.all([1, 2].map(() => routes.verifierApplicationDecision(new Request(origin + base + "/decision", {
      headers: { Origin: origin, "Content-Type": "application/json", Cookie: perpus.session.join("; ") },
      method: "POST", body: JSON.stringify({ applicationId: pending, decision: "disetujui", reason: " " }),
    }))));
    assert.deepEqual(parallel.map((response) => response.status).sort(), [200, 409]);
    for (const response of parallel) await assertContract(base + "/decision", "POST", response);
    const first = (await parallel.find((response) => response.ok)!.json()).data;
    assert.equal(first.reason, null);
    assert.equal(first.completedAt, null);
    const afterParallel = (await detail(200, perpus)).data;
    assert.equal(afterParallel.application.waitingDays, null);
    assert.equal(afterParallel.decisionHistory.length, 1);
    assert.deepEqual(afterParallel.capabilities, { canApprove: false, canReject: true, lockReason: null });

    for (const [index, unit] of verifierUnits.slice(1, -1).entries()) {
      const approval = (await decide(200, byUnit.get(unit)!, pending, "disetujui")).data;
      assert.equal(approval.unitProgress.approvedUnitsCount, index + 2);
      assert.equal(approval.completedAt, null);
    }
    const last = byUnit.get(verifierUnits.at(-1)!)!;
    const finalReject = (await decide(200, last, pending, "ditolak", "  Berkas kurang jelas  ")).data;
    assert.equal(finalReject.reason, "Berkas kurang jelas");
    assert.deepEqual(finalReject.unitProgress, { approvedUnitsCount: 5, totalUnits: 6 });
    assert.equal(finalReject.completedAt, null);
    const rejectedDetail = (await detail(200, last)).data;
    assert.deepEqual(rejectedDetail.capabilities, { canApprove: true, canReject: false, lockReason: null });

    async function adminGet(handler: "adminDashboard" | "adminApplicationHistory", path: string, query: Record<string, string>) {
      const response = await routes[handler](new Request(origin + path + "?" + new URLSearchParams(query), {
        headers: { Cookie: admin.session.join("; ") },
      }));
      assert.equal(response.status, 200, await response.clone().text());
      return (await response.json()).data;
    }
    const dashboard = () => adminGet("adminDashboard", "/api/admin/dashboard", { periodId: period });
    const before = await dashboard();
    assert.equal(before.statistics.ditolak, 2);
    const finalApprove = (await decide(200, last, pending, "disetujui")).data;
    assert.equal(finalApprove.overallCompleted, true);
    assert.deepEqual(finalApprove.unitProgress, { approvedUnitsCount: 6, totalUnits: 6 });
    assert.equal(finalApprove.completedAt, finalApprove.decidedAt);
    await decide(409, last, pending, "disetujui");
    await decide(409, last, pending, "ditolak", "Koreksi setelah selesai");
    const locked = (await detail(200, last)).data;
    assert.equal(locked.application.completedAt, finalApprove.completedAt);
    assert.deepEqual(locked.capabilities, { canApprove: false, canReject: false, lockReason: "completed" });
    assert.deepEqual(locked.decisionHistory.map((entry: { decisionStatus: string }) => entry.decisionStatus), ["disetujui", "ditolak"]);
    const history = await adminGet("adminApplicationHistory", "/api/admin/applications/history", { applicationId: pending });
    assert.equal(history.events.length, 7);
    const after = await dashboard();
    assert.equal(after.statistics.ditolak, 1);
    assert.equal(after.statistics.lengkap, 1);
    assert.ok(after.recentActivities.some((event: { id: string }) => event.id === finalApprove.eventId));
  } finally {
    await db.delete(applications).where(inArray(applications.id, ids));
    await db.delete(users).where(inArray(users.id, studentIds));
    await db.delete(periods).where(eq(periods.id, period));
    await db.update(users).set({ verifierStudyProgramCode: original.program }).where(assignment);
  }
}
