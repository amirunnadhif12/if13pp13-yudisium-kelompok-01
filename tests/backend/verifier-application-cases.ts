import assert from "node:assert/strict";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { VerificationResult } from "../../src/server/auth/email-delivery";
import type { AuthConfig } from "../../src/server/auth/config";
import { verifierUnits } from "../../src/server/auth/policy";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import { createSessionService } from "../../src/server/auth/session";
import type { Database } from "../../src/server/db";
import { applicationDocuments, applicationDraftDocuments, applicationRequirementReviews as itemReviews, applicationVerificationEvents as events, applicationUnitReviews as reviews, users, yudisiumApplications as applications, yudisiumPeriods as periods } from "../../src/server/db/schema";
import { recordStudentResubmission } from "../../src/server/yudisium/verification-history";
import { documentKey } from "../../src/server/storage";
import { assertContract } from "./api-contract";
import { cookies, origin, staff, students, userByEmail } from "./fixture";
import { memory } from "./memory-store";

export async function verifierApplicationCases(db: Database, config: AuthConfig) {
  const emails: { email: string; result: VerificationResult }[] = [];
  const deliveries: Promise<void>[] = [];
  const bounces = "qa-bounce@student.uisi.ac.id";
  const routes = createAuthMetaRoutes(db, config, {
    sender: async (email, result) => {
      if (email === bounces) throw new Error("Test SMTP unavailable");
      emails.push({ email, result });
    },
    schedule: (task) => { deliveries.push(task()); },
  });
  const sentTo = async (email: string) => {
    await Promise.all(deliveries);
    return emails.filter((item) => item.email === email).map((item) => item.result);
  };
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
    const route = path === "/requirements/review" ? routes.verifierRequirementReview : path === "/decision" ? routes.verifierApplicationDecision : path === "/detail" ? routes.verifierApplicationDetail : routes.verifierApplications;
    const response = await route(new Request(url, {
      headers, method: path === "/requirements/review" ? "PUT" : input ? "POST" : "GET", body: input ? JSON.stringify(input) : undefined,
    }));
    assert.equal(response.status, expected, await response.clone().text());
    await assertContract(base + path, path === "/requirements/review" ? "PUT" : input ? "POST" : "GET", response);
    return response.json();
  }
  const list = (account = perpus, query: Record<string, string> = {}) => call("", 200, account, { periodId: period, ...query });
  const detail = (expected: number, account: typeof admin, applicationId = pending) => call("/detail", expected, account, { applicationId });
  const decide = (expected: number, account: typeof admin, applicationId: string, decision: string, reason?: string) =>
    call("/decision", expected, account, {}, { applicationId, decision, reason });

  const reviewItem = (expected: number, account: typeof admin | undefined, applicationId: string, status: string, reason?: string, requirementIndex = 0) => call("/requirements/review", expected, account, {}, { applicationId, requirementIndex, status, reason });
  const hybridIds = ["resubmit", "long-reason", "race"].map((suffix) => period + "-hybrid-" + suffix);
  try {
    await db.insert(periods).values({ id: period, code: "US07-QA", name: "US-07 QA", isActive: true, startsAt: new Date() });
    await db.insert(users).values(studentIds.map((id, index) => ({
      id, email: id === pending + "-student" ? "qa-pending@student.uisi.ac.id" : id === approved + "-student" ? bounces : id + "@example.test", name: ["QA %_", "QA Revisi", "QA Lulus", "QA Prodi Lain", "QA Tanpa Unit"][index],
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
    assert.deepEqual(initial.summary, { total: 4, menunggu: 2, resubmitted: 0, disetujui: 1, ditolak: 1 });
    assert.ok(initial.periods.some((item: { id: string; isOpen: boolean }) => item.id === period && item.isOpen));
    assert.deepEqual(initial.items.map((item: { applicationId: string }) => item.applicationId), [other, pending, approved, rejected]);
    const sorted = async (sort: string, direction = "asc") =>
      (await list(perpus, { sort, direction })).data.items.map((item: { applicationId: string }) => item.applicationId);
    const named = (order: string[]) => order.filter((id) => id !== pending);
    assert.deepEqual(named(await sorted("student")), [approved, other, rejected]);
    assert.deepEqual(named(await sorted("student", "desc")), [rejected, other, approved]);
    assert.equal((await sorted("files")).at(-1), pending);
    assert.equal((await sorted("files", "desc"))[0], pending);
    assert.deepEqual(await sorted("status"), [other, pending, approved, rejected]);
    assert.deepEqual(await sorted("status", "desc"), [rejected, approved, other, pending]);
    // Decided applications no longer wait, so they stay last either way.
    for (const direction of ["asc", "desc"]) assert.deepEqual(await sorted("waitingDays", direction), [other, pending, approved, rejected]);
    assert.equal((await sorted("period")).length, 4);
    await call("", 422, perpus, { periodId: period, sort: "nim" });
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
      revisionCount: 2,
    }).where(and(eq(reviews.applicationId, pending), eq(reviews.unit, "perpustakaan")));
    const resubmittedOnly = (await list(perpus, { status: "resubmitted" })).data;
    assert.equal(resubmittedOnly.summary.resubmitted, 1);
    assert.deepEqual(resubmittedOnly.items.map((item: { applicationId: string; revisionCount: number }) => [item.applicationId, item.revisionCount]), [[pending, 2]]);
    assert.ok(resubmittedOnly.items[0].resubmittedAt);
    const afterMidnight = (await detail(200, perpus)).data;
    assert.equal(afterMidnight.application.waitingDays, 0);
    const file = afterMidnight.checklist[0].document;
    assert.equal(file.version, 1);
    assert.deepEqual(afterMidnight.checklist[0].previousVersions, []);
    assert.equal(file.previewUrl, "/api/documents/" + pending + "-perpustakaan-file");
    assert.equal(file.downloadUrl, file.previewUrl + "?download=1");
    // Kaprodi from another study program cannot access old versions of another student's document (US-09).
    const oldDocId = other + "-kaprodi-old";
    await db.insert(applicationDocuments).values({
      id: oldDocId, applicationId: other, unit: "kaprodi", requirementIndex: 0, requirementName: requirement.name,
      fileName: "lama.pdf", mimeType: "application/pdf", sizeBytes: 12, version: 1,
      supersededAt: new Date(), rejectionReason: "Scan buram", rejectedAt: new Date(),
    });
    await memory.store.put(documentKey(oldDocId), Buffer.from("%PDF-1.7 old", "utf8"), "application/pdf");
    try {
      await db.update(users).set({ verifierStudyProgramCode: "IF" }).where(assignment);
      const crossProdiDoc = await routes.applicationDocument(new Request(origin + "/api/documents/" + oldDocId, {
        headers: { Cookie: kaprodi.session.join("; ") },
      }));
      assert.equal(crossProdiDoc.status, 403);
      await db.update(users).set({ verifierStudyProgramCode: "SI" }).where(assignment);
      const sameProdiDoc = await routes.applicationDocument(new Request(origin + "/api/documents/" + oldDocId, {
        headers: { Cookie: kaprodi.session.join("; ") },
      }));
      assert.equal(sameProdiDoc.status, 200);
      assert.equal(await sameProdiDoc.text(), "%PDF-1.7 old");
    } finally {
      // Back to the program set above, not the original one: the cases below still open IF applications as Kaprodi.
      await db.update(users).set({ verifierStudyProgramCode: "IF" }).where(assignment);
      await db.delete(applicationDocuments).where(eq(applicationDocuments.id, oldDocId));
      await memory.store.remove([documentKey(oldDocId)]);
    }

    const initialDetail = (await detail(200, perpus)).data;
    assert.equal(initialDetail.checklist[0].requirementIndex, 0);
    assert.equal(initialDetail.checklist[0].review.status, "menunggu");
    assert.equal(initialDetail.itemReviewSummary.menunggu, 1);
    await reviewItem(401, undefined, pending, "disetujui");
    await reviewItem(403, student, pending, "disetujui");
    await reviewItem(404, perpus, "missing", "disetujui");
    await reviewItem(404, perpus, pending, "disetujui", undefined, 1);
    await reviewItem(403, perpus, unassigned, "disetujui", undefined, 999);
    for (const reason of [undefined, "  ", "a".repeat(501)]) await reviewItem(422, perpus, pending, "ditolak", reason);
    await reviewItem(422, perpus, pending, "disetujui", "alasan");
    await reviewItem(422, perpus, pending, "menunggu", "alasan");
    const beforeReview = await db.select().from(reviews).where(and(eq(reviews.applicationId, pending), eq(reviews.unit, "perpustakaan")));
    const beforeEvents = await db.select().from(events).where(eq(events.applicationId, pending));
    const marked = (await reviewItem(200, perpus, pending, "ditolak", "  Perlu revisi  ")).data;
    assert.equal(marked.review.reason, "Perlu revisi");
    assert.deepEqual(await db.select().from(reviews).where(and(eq(reviews.applicationId, pending), eq(reviews.unit, "perpustakaan"))), beforeReview);
    assert.deepEqual(await db.select().from(events).where(eq(events.applicationId, pending)), beforeEvents);
    await reviewItem(200, perpus, pending, "menunggu");
    const [reset] = await db.select().from(itemReviews).where(eq(itemReviews.applicationId, pending));
    assert.equal(reset.reason, null); assert.equal(reset.reviewedBy, null); assert.equal(reset.reviewedAt, null);
    await decide(409, perpus, pending, "disetujui");
    await decide(409, perpus, pending, "ditolak");
    await reviewItem(200, perpus, pending, "disetujui");
    assert.deepEqual(await sentTo("qa-pending@student.uisi.ac.id"), [], "Reviewing one requirement never sends an email");

    await reviewItem(200, perpus, approved, "ditolak", "  Tidak jelas  ");
    assert.equal((await detail(200, perpus, approved)).data.hasUncommittedReviewChanges, true);
    const corrected = (await decide(200, perpus, approved, "ditolak")).data;
    assert.equal(corrected.reason, "Surat QA: Tidak jelas");
    await Promise.all(deliveries);
    assert.equal(deliveries.length, 1);
    assert.equal((await detail(200, perpus, approved)).data.hasUncommittedReviewChanges, false);
    await reviewItem(200, perpus, approved, "ditolak", "Revisi lain");
    assert.equal((await detail(200, perpus, approved)).data.hasUncommittedReviewChanges, false);
    await reviewItem(200, perpus, approved, "disetujui");
    await decide(200, perpus, approved, "disetujui");
    await reviewItem(200, perpus, approved, "ditolak", "Revisi lagi");
    assert.equal((await decide(200, perpus, approved, "ditolak", "Alasan khusus")).data.reason, "Alasan khusus");
    await reviewItem(200, perpus, approved, "disetujui");
    await decide(200, perpus, approved, "disetujui");
    const zeroUnit = byUnit.get("akademik")!;
    await decide(422, zeroUnit, pending, "ditolak");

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
    assert.deepEqual(afterParallel.capabilities, { canApprove: false, canReject: false, lockReason: null, approveBlockReason: null, rejectBlockReason: "Tandai minimal satu persyaratan perlu revisi sebelum menolak pengajuan." });

    for (const [index, unit] of verifierUnits.slice(1, -1).entries()) {
      const approval = (await decide(200, byUnit.get(unit)!, pending, "disetujui")).data;
      assert.equal(approval.unitProgress.approvedUnitsCount, index + 2);
      assert.equal(approval.completedAt, null);
    }
    assert.deepEqual(await sentTo("qa-pending@student.uisi.ac.id"), [], "An approval before the sixth sends no email");
    const last = byUnit.get(verifierUnits.at(-1)!)!;
    const finalReject = (await decide(200, last, pending, "ditolak", "  Berkas kurang jelas  ")).data;
    assert.equal(finalReject.reason, "Berkas kurang jelas");
    assert.deepEqual(finalReject.unitProgress, { approvedUnitsCount: 5, totalUnits: 6 });
    assert.equal(finalReject.completedAt, null);
    const rejectedDetail = (await detail(200, last)).data;
    assert.deepEqual(rejectedDetail.capabilities, { canApprove: true, canReject: false, lockReason: null, approveBlockReason: null, rejectBlockReason: null });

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
    const [rejection, ...others] = await sentTo("qa-pending@student.uisi.ac.id");
    assert.equal(others.length, 0);
    assert.ok(rejection.kind === "rejected");
    assert.equal(rejection.unit, verifierUnits.at(-1));
    assert.equal(rejection.reason, "Berkas kurang jelas");
    assert.equal(rejection.periodName, "US-07 QA");
    assert.equal(rejection.url.href, origin + "/dashboard/mahasiswa/perbaikan#perbaikan-" + pending + "-" + verifierUnits.at(-1));
    const finalApprove = (await decide(200, last, pending, "disetujui")).data;
    assert.equal(finalApprove.overallCompleted, true);
    assert.deepEqual(finalApprove.unitProgress, { approvedUnitsCount: 6, totalUnits: 6 });
    assert.equal(finalApprove.completedAt, finalApprove.decidedAt);
    await decide(409, last, pending, "disetujui");
    await decide(409, last, pending, "ditolak", "Koreksi setelah selesai");
    const received = await sentTo("qa-pending@student.uisi.ac.id");
    assert.deepEqual(received.map((result) => result.kind), ["rejected", "completed"]);
    assert.equal(received[1].url.href, origin + "/dashboard/mahasiswa");
    const locked = (await detail(200, last)).data;
    assert.equal(locked.application.completedAt, finalApprove.completedAt);
    assert.deepEqual(locked.capabilities, { canApprove: false, canReject: false, lockReason: "completed", approveBlockReason: null, rejectBlockReason: null });
    assert.deepEqual(locked.decisionHistory.map((entry: { decisionStatus: string }) => entry.decisionStatus), ["disetujui", "ditolak"]);
    const history = await adminGet("adminApplicationHistory", "/api/admin/applications/history", { applicationId: pending });
    assert.equal(history.events.length, 7);
    const after = await dashboard();
    assert.equal(after.statistics.ditolak, 1);
    assert.equal(after.statistics.lengkap, 1);
    assert.ok(after.recentActivities.some((event: { id: string }) => event.id === finalApprove.eventId));

    const hybridStudents = hybridIds.map((id) => `${id}-student`);
    await db.insert(users).values(hybridStudents.map((id, index) => ({ id, email: `${id}@example.test`, name: "Hybrid QA", role: "mahasiswa" as const, nim: String(3991000100 + index), studyProgramCode: "IF" })));
    await db.insert(applications).values(hybridIds.map((id, index) => ({ id, periodId: period, studentId: hybridStudents[index], requirementsSnapshot: { perpustakaan: [requirement, { name: "Surat kedua", instructions: "Berkas kedua" }] } })));
    await db.insert(reviews).values(hybridIds.map((applicationId) => ({ id: `${applicationId}-perpus`, applicationId, unit: "perpustakaan" as const, status: "menunggu" as const })));
    const [resubmitId, longId, raceId] = hybridIds;

    await reviewItem(200, perpus, resubmitId, "disetujui");
    await reviewItem(200, perpus, resubmitId, "ditolak", "Perbaiki", 1);
    await decide(200, perpus, resubmitId, "ditolak");
    await Promise.all(deliveries);
    assert.ok(emails.every(({ email }) => email === "qa-pending@student.uisi.ac.id"), "Reserved test addresses are skipped");
    const previousItems = await db.select().from(itemReviews).where(eq(itemReviews.applicationId, resubmitId));
    const approvedItem = previousItems.find((item) => item.requirementIndex === 0)!;
    await db.insert(applicationDraftDocuments).values({
      id: resubmitId + "-draft", studentId: hybridStudents[0], periodId: period, unit: "perpustakaan", requirementIndex: 1,
      requirementName: "Surat kedua", fileName: "baru.pdf", mimeType: "application/pdf", sizeBytes: 12, content: Buffer.from("%PDF-1.7 baru".slice(0, 12)),
    });
    await recordStudentResubmission(db, { applicationId: resubmitId, unit: "perpustakaan", studentId: hybridStudents[0] });
    const afterResubmit = await db.select().from(itemReviews).where(eq(itemReviews.applicationId, resubmitId));
    const kept = afterResubmit.find((item) => item.requirementIndex === 0)!;
    const cleared = afterResubmit.find((item) => item.requirementIndex === 1)!;
    assert.equal(kept.status, "disetujui"); assert.equal(kept.reviewedBy, approvedItem.reviewedBy); assert.deepEqual(kept.reviewedAt, approvedItem.reviewedAt);
    assert.equal(cleared.status, "menunggu"); assert.equal(cleared.reason, null); assert.equal(cleared.reviewedBy, null); assert.equal(cleared.reviewedAt, null);
    assert.equal((await detail(200, perpus, resubmitId)).data.application.unitStatus, "menunggu");
    assert.ok((await db.select().from(events).where(eq(events.applicationId, resubmitId))).some((event) => event.eventType === "resubmitted"));

    await reviewItem(200, perpus, longId, "ditolak", "a".repeat(260));
    await reviewItem(200, perpus, longId, "ditolak", "b".repeat(260), 1);
    assert.equal(typeof (await decide(422, perpus, longId, "ditolak")).error.fieldErrors.reason, "string");
    assert.equal((await detail(200, perpus, longId)).data.application.unitStatus, "menunggu");
    assert.equal((await db.select().from(events).where(eq(events.applicationId, longId))).filter((event) => event.eventType === "rejected").length, 0);

    await reviewItem(200, perpus, raceId, "disetujui");
    await reviewItem(200, perpus, raceId, "disetujui", undefined, 1);
    const headers = { Origin: origin, "Content-Type": "application/json", Cookie: perpus.session.join("; ") };
    const concurrent = await Promise.allSettled([
      routes.verifierRequirementReview(new Request(origin + base + "/requirements/review", { method: "PUT", headers, body: JSON.stringify({ applicationId: raceId, requirementIndex: 1, status: "ditolak", reason: "Revisi" }) })),
      routes.verifierApplicationDecision(new Request(origin + base + "/decision", { method: "POST", headers, body: JSON.stringify({ applicationId: raceId, decision: "disetujui" }) })),
    ]);
    assert.ok(concurrent.every((result) => result.status === "fulfilled"));
    const [put, post] = concurrent.map((result) => (result as PromiseFulfilledResult<Response>).value);
    assert.equal(put.status, 200); assert.ok([200, 409].includes(post.status));
    const raceDetail = (await detail(200, perpus, raceId)).data;
    assert.equal(raceDetail.checklist[1].review.status, "ditolak");
    const approvals = (await db.select().from(events).where(eq(events.applicationId, raceId))).filter((event) => event.eventType === "approved");
    if (post.status === 200) { assert.equal(raceDetail.application.unitStatus, "disetujui"); assert.equal(raceDetail.hasUncommittedReviewChanges, true); assert.equal(approvals.length, 1); }
    else { assert.equal(raceDetail.application.unitStatus, "menunggu"); assert.equal(approvals.length, 0); }

    // US-11: without periodId returns applications across closed and multiple open periods, respecting unit & Kaprodi scope.
    const secondPeriod = period + "-open-2";
    const secondStudent = period + "-open-2-student";
    const secondApp = period + "-open-2-app";
    try {
      await db.insert(periods).values({ id: secondPeriod, code: "US11-QA-2", name: "US-11 Open 2", isActive: true, startsAt: new Date() });
      await db.insert(users).values({ id: secondStudent, email: `${secondStudent}@example.test`, name: "US11 SI Student", role: "mahasiswa", nim: "3991000201", studyProgramCode: "SI" });
      await db.insert(applications).values({ id: secondApp, periodId: secondPeriod, studentId: secondStudent, requirementsSnapshot: { perpustakaan: [requirement], kaprodi: [requirement] } });
      await db.insert(reviews).values([
        { id: `${secondApp}-perpus`, applicationId: secondApp, unit: "perpustakaan", status: "menunggu" },
        { id: `${secondApp}-kaprodi`, applicationId: secondApp, unit: "kaprodi", status: "menunggu" },
      ]);
      // Close both periods: pending applications from all periods must still be returned without periodId.
      await db.update(periods).set({ isActive: false }).where(inArray(periods.id, [period, secondPeriod]));
      const allPeriodsClosed = (await call("", 200, perpus, { status: "menunggu" })).data;
      assert.ok(allPeriodsClosed.items.some((item: { applicationId: string }) => item.applicationId === secondApp));
      assert.ok(allPeriodsClosed.items.some((item: { applicationId: string }) => item.applicationId === resubmitId));
      // Open both periods: still returns both periods without periodId.
      await db.update(periods).set({ isActive: true }).where(inArray(periods.id, [period, secondPeriod]));
      const allPeriodsOpen = (await call("", 200, perpus, { status: "menunggu" })).data;
      assert.ok(allPeriodsOpen.items.some((item: { applicationId: string }) => item.applicationId === secondApp));
      assert.ok(allPeriodsOpen.items.some((item: { applicationId: string }) => item.applicationId === resubmitId));
      // Selecting one period filters strictly to that period.
      const onlySecond = (await call("", 200, perpus, { periodId: secondPeriod })).data;
      assert.deepEqual(onlySecond.items.map((item: { applicationId: string }) => item.applicationId), [secondApp]);
      // Kaprodi restriction applies across all periods.
      await db.update(users).set({ verifierStudyProgramCode: "IF" }).where(assignment);
      const kaprodiIf = (await call("", 200, kaprodi)).data;
      assert.ok(!kaprodiIf.items.some((item: { applicationId: string }) => item.applicationId === secondApp));
      await db.update(users).set({ verifierStudyProgramCode: "SI" }).where(assignment);
      const kaprodiSi = (await call("", 200, kaprodi)).data;
      assert.ok(kaprodiSi.items.some((item: { applicationId: string }) => item.applicationId === secondApp));
    } finally {
      await db.delete(applications).where(eq(applications.id, secondApp));
      await db.delete(users).where(eq(users.id, secondStudent));
      await db.delete(periods).where(eq(periods.id, secondPeriod));
      await db.update(users).set({ verifierStudyProgramCode: original.program }).where(assignment);
    }

  } finally {
    await db.delete(applications).where(inArray(applications.id, hybridIds));
    await db.delete(users).where(inArray(users.id, hybridIds.map((id) => `${id}-student`)));
    await db.delete(applications).where(inArray(applications.id, ids));
    await db.delete(users).where(inArray(users.id, studentIds));
    await db.delete(periods).where(eq(periods.id, period));
    await db.update(users).set({ verifierStudyProgramCode: original.program }).where(assignment);
  }
}
