import assert from "node:assert/strict";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { StudentApplicationOverview } from "../../src/lib/student-applications";
import type { AuthConfig } from "../../src/server/auth/config";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import {
  applicationDocumentContents as contents, applicationDocuments as documents, applicationDraftDocuments as drafts,
  applicationUnitReviews as reviews, applicationVerificationEvents as events, users,
  yudisiumApplications as applications, yudisiumPeriods as periods,
} from "../../src/server/db/schema";
import { documentKey } from "../../src/server/storage";
import { memory } from "./memory-store";
import { assertContract } from "./api-contract";
import { origin, password, signIn, staff, type Client } from "./fixture";

type SignedIn = Awaited<ReturnType<typeof signIn>>;
const pdf = (label: string) => new Uint8Array(Buffer.from(`%PDF-1.7\n${label}\n`, "utf8"));

export async function studentRevisionCases(db: Database, config: AuthConfig, client: Client) {
  const routes = createAuthMetaRoutes(db, config);
  const periodId = "us08-period";
  const upcomingIds = ["us13-far", "us13-near", "us13-inactive"];
  const emails = ["us08-owner@example.test", "us08-peer@example.test"];

  async function call(handler: keyof typeof routes, method: string, path: string, status: number, session?: string[], body?: BodyInit, headers: Record<string, string> = {}, contract = path) {
    const response = await routes[handler](new Request(origin + path, {
      method, body, headers: { Origin: origin, Cookie: session?.join("; ") ?? "", ...headers },
    }));
    assert.equal(response.status, status, status === 200 ? undefined : await response.clone().text());
    await assertContract(contract, method, response);
    return response;
  }
  const json = { "Content-Type": "application/json" };
  const resend = async (status: number, who: SignedIn | undefined, input: unknown, headers = {}) =>
    (await call("submitStudentRevision", "POST", "/api/students/me/revisions", status, who?.session, JSON.stringify(input), { ...json, ...headers })).json();
  async function upload(status: number, who: SignedIn, slot: string, bytes: Uint8Array<ArrayBuffer>, name = "pengganti.pdf") {
    const form = new FormData();
    form.set("periodId", periodId);
    form.set("slot", slot);
    form.set("file", new File([bytes], name, { type: "application/pdf" }));
    return (await call("saveStudentDraft", "PUT", "/api/students/me/drafts", status, who.session, form)).json();
  }
  async function current(who: SignedIn) {
    const { data } = await (await call("studentApplicationOverview", "GET", "/api/students/me/application", 200, who.session)).json() as { data: StudentApplicationOverview };
    const application = data.applications.find((item) => item.periodId === periodId);
    assert.ok(application);
    return application;
  }
  const verifierCall = (who: SignedIn, path: string, method: string, handler: "verifierRequirementReview" | "verifierApplicationDecision", input: unknown) =>
    call(handler, method, "/api/verifiers/applications" + path, 200, who.session, JSON.stringify(input), json);
  const mark = (who: SignedIn, applicationId: string, requirementIndex: number, status: string, reason?: string) =>
    verifierCall(who, "/requirements/review", "PUT", "verifierRequirementReview", { applicationId, requirementIndex, status, reason });
  const decide = (who: SignedIn, applicationId: string, decision: string) =>
    verifierCall(who, "/decision", "POST", "verifierApplicationDecision", { applicationId, decision });
  const verifier = (unit: string) => {
    const account = staff.find((member) => member.verifierUnit === unit)!;
    return signIn(client, account.email, account.password);
  };

  const item = (name: string) => ({ name, instructions: "Berkas pengujian" });
  try {
    await db.insert(periods).values({
      id: periodId, code: "US08-QA", name: "US-08 QA", isActive: true, startsAt: new Date(Date.now() - 60_000),
      requirements: { perpustakaan: [item("Surat Bebas Pustaka"), item("Bukti Serah Skripsi")], akademik: [item("Transkrip Nilai")] },
    });
    const accounts: SignedIn[] = [];
    for (const [index, email] of emails.entries()) {
      await client("signUp", 201, { input: { name: `Revisi ${index}`, email, password } });
      const account = await signIn(client, email);
      await client("profile", 200, { cookies: account.session, input: { name: `Revisi ${index}`, nim: String(3012310880 + index), studyProgramCode: "IF" } });
      accounts.push(account);
    }
    const [owner, peer] = accounts;
    const [library, academic] = [await verifier("perpustakaan"), await verifier("akademik")];

    const form = new FormData();
    form.set("periodId", periodId);
    for (const slot of ["perpustakaan:0", "perpustakaan:1", "akademik:0"]) {
      form.set("file:" + slot, new File([pdf("asli " + slot)], "asli.pdf", { type: "application/pdf" }));
    }
    const submitted = (await (await call("submitStudentApplication", "POST", "/api/students/me/application", 201, owner.session, form)).json()).data;
    const applicationId: string = submitted.id;
    const original = new Map<string, string>(submitted.documents.map((doc: { id: string; unit: string; requirementIndex: number }) => [`${doc.unit}:${doc.requirementIndex}`, doc.id]));
    const target = { applicationId, unit: "perpustakaan" };

    // A mark without a decision is the verifier's unfinished work, so the student must not see or use it.
    await mark(library, applicationId, 0, "ditolak", "Tanda tangan tidak ada.");
    assert.deepEqual((await current(owner)).rejectedRequirements, []);
    assert.equal((await upload(409, owner, "perpustakaan:0", pdf("dini"))).error.code, "YUDISIUM_APPLICATION_EXISTS");
    await resend(422, owner, target);

    await mark(library, applicationId, 1, "ditolak", "Hasil pindai buram.");
    await decide(library, applicationId, "ditolak");
    await mark(academic, applicationId, 0, "disetujui");
    await decide(academic, applicationId, "disetujui");

    const rejected = await current(owner);
    assert.equal(rejected.canRevise, true);
    assert.deepEqual(rejected.rejectedRequirements.map(({ unit, requirementIndex, reason, draft }) => ({ unit, requirementIndex, reason, draft })), [
      { unit: "perpustakaan", requirementIndex: 0, reason: "Tanda tangan tidak ada.", draft: null },
      { unit: "perpustakaan", requirementIndex: 1, reason: "Hasil pindai buram.", draft: null },
    ]);
    assert.ok(rejected.rejectedRequirements.every(({ reviewedAt }) => reviewedAt));

    // Access and input guards.
    await resend(401, undefined, target);
    await resend(403, library, target);
    await resend(403, owner, target, { Origin: "https://evil.test" });
    await resend(415, owner, target, { "Content-Type": "text/plain" });
    await resend(422, owner, { ...target, unit: "rektorat" });
    await resend(422, owner, { ...target, studentId: "lain" });
    await resend(404, owner, { ...target, applicationId: "us08-missing" });
    assert.equal((await resend(403, peer, target)).error.code, "FORBIDDEN");

    // Only rejected files can be replaced, with the same file checks as the first submission.
    assert.equal((await upload(409, owner, "akademik:0", pdf("sudah setuju"))).error.code, "YUDISIUM_APPLICATION_EXISTS");
    await upload(422, owner, "perpustakaan:9", pdf("tidak ada"));
    await upload(422, owner, "perpustakaan:0", new Uint8Array(Buffer.from("bukan pdf")));
    const first = (await upload(200, owner, "perpustakaan:0", pdf("baru 0"))).data;
    assert.equal((await current(owner)).rejectedRequirements[0].draft?.id, first.id);

    // The other student's file must not complete this unit, and a refused resend changes nothing.
    await upload(200, peer, "perpustakaan:1", pdf("milik orang lain"));
    const incomplete = await resend(422, owner, target);
    assert.deepEqual(incomplete.error.fields.map(({ field }: { field: string }) => field), ["perpustakaan:1"]);
    assert.match(incomplete.error.fields[0].message, /Bukti Serah Skripsi/);
    const untouched = await db.select().from(documents).where(eq(documents.applicationId, applicationId));
    assert.equal(untouched.length, 3);
    assert.ok(untouched.every((doc) => doc.version === 1 && !doc.supersededAt));

    // Two clicks at once give one revision.
    const second = (await upload(200, owner, "perpustakaan:1", pdf("baru 1"))).data;
    const before = await db.select().from(reviews).where(and(eq(reviews.applicationId, applicationId), eq(reviews.unit, "akademik")));
    const race = await Promise.all([1, 2].map(() => routes.submitStudentRevision(new Request(origin + "/api/students/me/revisions", {
      method: "POST", body: JSON.stringify(target), headers: { ...json, Origin: origin, Cookie: owner.session.join("; ") },
    }))));
    assert.deepEqual(race.map(({ status }) => status).sort(), [201, 422]);
    for (const response of race) await assertContract("/api/students/me/revisions", "POST", response);

    const after = await current(owner);
    const unit = after.units.find((review) => review.unit === "perpustakaan")!;
    assert.equal(unit.status, "menunggu");
    assert.equal(unit.revisionCount, 1);
    assert.deepEqual(after.rejectedRequirements, []);
    assert.deepEqual(after.documents.map(({ id, version }) => [id, version]), [[first.id, 2], [second.id, 2], [original.get("akademik:0"), 1]]);
    assert.deepEqual(await db.select().from(reviews).where(and(eq(reviews.applicationId, applicationId), eq(reviews.unit, "akademik"))), before);
    assert.equal((await db.select().from(events).where(and(eq(events.applicationId, applicationId), eq(events.eventType, "resubmitted")))).length, 1);

    // The old file and why it was rejected stay stored.
    const history = await db.select().from(documents).where(and(eq(documents.applicationId, applicationId), eq(documents.unit, "perpustakaan")))
      .orderBy(asc(documents.requirementIndex), asc(documents.version));
    assert.deepEqual(history.map(({ version, rejectionReason, supersededAt, rejectedAt }) => [version, rejectionReason, Boolean(supersededAt), Boolean(rejectedAt)]), [
      [1, "Tanda tangan tidak ada.", true, true], [2, null, false, false], [1, "Hasil pindai buram.", true, true], [2, null, false, false],
    ]);
    const open = async (who: SignedIn, id: string, status = 200) => {
      const response = await routes.applicationDocument(new Request(`${origin}/api/documents/${id}`, { headers: { Cookie: who.session.join("; ") } }));
      assert.equal(response.status, status);
      return response.text();
    };
    assert.match(await open(owner, original.get("perpustakaan:0")!), /asli perpustakaan:0/);
    assert.match(await open(library, original.get("perpustakaan:0")!), /asli perpustakaan:0/);
    assert.match(await open(library, first.id), /baru 0/);
    await open(academic, original.get("perpustakaan:0")!, 403);
    await open(academic, first.id, 403);
    await open(peer, first.id, 403);
    assert.ok(history.every(({ id }) => memory.files.has(documentKey(id))), "Old and new versions are all in Storage");
    assert.equal((await db.select({ id: contents.documentId }).from(contents).where(inArray(contents.documentId, history.map(({ id }) => id)))).length, 0);
    assert.equal((await db.select({ id: drafts.id }).from(drafts).where(eq(drafts.studentId, await ownerId()))).length, 0);

    // The verifier sees the new file as main document and previous versions in order (US-09).
    const detailPath = "/api/verifiers/applications/detail";
    const detail = (await (await call("verifierApplicationDetail", "GET", `${detailPath}?applicationId=${applicationId}`, 200, library.session, undefined, {}, detailPath)).json()).data;
    assert.deepEqual(detail.checklist.map((entry: { document: { id: string; version: number }; review: { status: string }; previousVersions: { id: string; version: number }[] }) => [entry.document.id, entry.document.version, entry.review.status, entry.previousVersions.map((v) => [v.id, v.version])]), [
      [first.id, 2, "menunggu", [[original.get("perpustakaan:0"), 1]]],
      [second.id, 2, "menunggu", [[original.get("perpustakaan:1"), 1]]],
    ]);
    assert.ok(detail.checklist[0].previousVersions[0].rejectionReason);
    assert.equal(detail.checklist[0].previousVersions[0].previewUrl, `/api/documents/${original.get("perpustakaan:0")}`);
    const academicDetail = (await (await call("verifierApplicationDetail", "GET", `${detailPath}?applicationId=${applicationId}`, 200, academic.session, undefined, {}, detailPath)).json()).data;
    assert.equal(academicDetail.checklist[0].document.version, 1);
    assert.deepEqual(academicDetail.checklist[0].previousVersions, []);
    const queue = (await (await call("verifierApplications", "GET", `/api/verifiers/applications?periodId=${periodId}`, 200, library.session, undefined, {}, "/api/verifiers/applications")).json()).data;
    assert.equal(queue.items.find((row: { applicationId: string }) => row.applicationId === applicationId).uploadedFilesCount, 2);

    // Second round: only one file is rejected, and a draft from before that decision does not count.
    await mark(library, applicationId, 0, "disetujui");
    await mark(library, applicationId, 1, "ditolak", "Halaman kedua hilang.");
    await db.insert(drafts).values({
      id: "us08-stale", studentId: await ownerId(), periodId, unit: "perpustakaan", requirementIndex: 1, requirementName: "Bukti Serah Skripsi",
      fileName: "lama.pdf", mimeType: "application/pdf", sizeBytes: 5, content: Buffer.from("%PDF-"), uploadedAt: new Date(Date.now() - 1000),
    });
    await decide(library, applicationId, "ditolak");
    assert.equal((await current(owner)).rejectedRequirements[0].draft, null);
    await resend(422, owner, target);
    await upload(409, owner, "perpustakaan:0", pdf("sudah setuju"));
    const third = (await upload(200, owner, "perpustakaan:1", pdf("ketiga"))).data;

    // Closing the period stops both steps and keeps the uploaded replacement.
    await db.update(periods).set({ isActive: false }).where(eq(periods.id, periodId));
    assert.equal((await current(owner)).canRevise, false);
    assert.equal((await upload(409, owner, "perpustakaan:1", pdf("telat"))).error.code, "YUDISIUM_REVISION_CLOSED");
    assert.equal((await resend(409, owner, target)).error.code, "YUDISIUM_REVISION_CLOSED");
    await db.update(periods).set({ isActive: true }).where(eq(periods.id, periodId));
    await resend(201, owner, target);
    const final = await current(owner);
    assert.deepEqual(final.documents.map(({ id, version }) => [id, version]), [[first.id, 2], [third.id, 3], [original.get("akademik:0"), 1]]);
    assert.equal(final.units.find((review) => review.unit === "perpustakaan")!.revisionCount, 2);
    const multiDetail = (await (await call("verifierApplicationDetail", "GET", `${detailPath}?applicationId=${applicationId}`, 200, library.session, undefined, {}, detailPath)).json()).data;
    assert.equal(multiDetail.checklist[1].document.id, third.id);
    assert.equal(multiDetail.checklist[1].document.version, 3);
    assert.deepEqual(
      multiDetail.checklist[1].previousVersions.map((v: { id: string; version: number; rejectionReason: string | null }) => [v.id, v.version, v.rejectionReason]),
      [
        [second.id, 2, "Halaman kedua hilang."],
        [original.get("perpustakaan:1"), 1, multiDetail.checklist[1].previousVersions[1].rejectionReason],
      ],
    );
    assert.ok(multiDetail.checklist[1].previousVersions[1].rejectionReason);
    assert.match(await open(library, second.id), /baru 1/);
    await open(academic, second.id, 403);

    // Beranda gets the latest history without the verifier's identity, and only the student's own.
    assert.deepEqual(final.activities.map(({ unit, eventType }) => [unit, eventType]), [
      ["perpustakaan", "resubmitted"], ["perpustakaan", "rejected"], ["perpustakaan", "resubmitted"], ["akademik", "approved"], ["perpustakaan", "rejected"],
    ]);
    assert.ok(final.activities.every((activity) => Object.keys(activity).sort().join() === "createdAt,eventType,id,unit"));
    const extra = Array.from({ length: 50 }, (_, index) => ({
      id: `us13-extra-${index}`, applicationId, unit: "keuangan" as const, eventType: "approved" as const, decisionStatus: "disetujui" as const,
      actorName: "Petugas", actorRole: "verifikator" as const, createdAt: new Date(Date.now() + (index + 1) * 60_000),
    }));
    await db.insert(events).values(extra);
    const latest = (await current(owner)).activities;
    assert.equal(latest.length, 50);
    assert.deepEqual(latest.slice(0, 3).map(({ id }) => id), ["us13-extra-49", "us13-extra-48", "us13-extra-47"]);

    // The peer never sent an application. Their draft counts only while the period is not open.
    const peerOverview = async () => (await (await call("studentApplicationOverview", "GET", "/api/students/me/application", 200, peer.session)).json()).data as StudentApplicationOverview;
    assert.deepEqual((await peerOverview()).applications, []);
    assert.equal((await peerOverview()).closedDrafts.some((entry) => entry.periodId === periodId), false);
    const [far, near] = [40, 20].map((days) => new Date(Date.now() + days * 86_400_000));
    await db.insert(periods).values([
      { id: upcomingIds[0], code: "US13-JAUH", name: "US-13 Jauh", isActive: true, startsAt: far },
      { id: upcomingIds[1], code: "US13-DEKAT", name: "US-13 Dekat", isActive: true, startsAt: near },
      { id: upcomingIds[2], code: "US13-MATI", name: "US-13 Tidak aktif", isActive: false, startsAt: new Date(Date.now() + 86_400_000) },
    ]);
    await db.update(periods).set({ isActive: false }).where(eq(periods.id, periodId));
    const closed = await peerOverview();
    assert.deepEqual(closed.closedDrafts.find((entry) => entry.periodId === periodId), { periodId, periodName: "US-08 QA", fileCount: 1 });
    assert.deepEqual(closed.upcomingPeriod, { id: upcomingIds[1], code: "US13-DEKAT", name: "US-13 Dekat", startsAt: near.toISOString(), endsAt: null });
    await db.update(periods).set({ isActive: true }).where(eq(periods.id, periodId));
    const reopened = await peerOverview();
    assert.equal(reopened.openPeriods.find((entry) => entry.id === periodId)?.drafts.length, 1, "The old draft can be continued");

    // The database itself refuses a second current file.
    await assert.rejects(db.insert(documents).values({
      id: "us08-duplicate", applicationId, unit: "perpustakaan", requirementIndex: 0, requirementName: "x", fileName: "x.pdf",
      mimeType: "application/pdf", sizeBytes: 5, version: 9,
    }));
  } finally {
    await db.delete(applications).where(eq(applications.periodId, periodId));
    await db.delete(periods).where(inArray(periods.id, [periodId, ...upcomingIds]));
  }

  async function ownerId() {
    const [row] = await db.select({ id: users.id }).from(users).where(eq(users.email, emails[0]));
    return row.id;
  }
}
