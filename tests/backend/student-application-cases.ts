import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import type { AuthConfig } from "../../src/server/auth/config";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import {
  applicationDocumentContents,
  applicationDocuments,
  applicationDraftDocuments,
  applicationUnitReviews,
  users,
  yudisiumApplications,
  yudisiumPeriods,
} from "../../src/server/db/schema";
import { documentKey } from "../../src/server/storage";
import { memory } from "./memory-store";
import { assertContract } from "./api-contract";
import { origin, password, signIn, type Client } from "./fixture";

type SignedIn = Awaited<ReturnType<typeof signIn>>;

const VALID_PDF = new Uint8Array(
  Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8")
);
const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

export async function studentApplicationCases(
  db: Database,
  config: AuthConfig,
  client: Client,
  accounts: {
    admin: SignedIn;
    verifier: SignedIn;
    student: SignedIn;
  }
) {
  const routes = createAuthMetaRoutes(db, config);
  const appPath = "/api/students/me/application";

  async function overview(expectedStatus: number, cookies?: string[]) {
    const response = await routes.studentApplicationOverview(
      new Request(origin + appPath, {
        method: "GET",
        headers: { Cookie: cookies?.join("; ") ?? "" },
      })
    );
    assert.equal(
      response.status,
      expectedStatus,
      await response.clone().text()
    );
    await assertContract(appPath, "GET", response);
    return response.json();
  }

  async function submitMultipart(
    expectedStatus: number,
    cookies: string[] | undefined,
    formData: FormData,
    requestOrigin = origin
  ) {
    const response = await routes.submitStudentApplication(
      new Request(origin + appPath, {
        method: "POST",
        headers: {
          Cookie: cookies?.join("; ") ?? "",
          Origin: requestOrigin,
        },
        body: formData,
      })
    );
    assert.equal(
      response.status,
      expectedStatus,
      await response.clone().text()
    );
    await assertContract(appPath, "POST", response);
    return response.json();
  }

  async function fetchDocument(
    expectedStatus: number,
    cookies: string[] | undefined,
    documentId: string
  ) {
    const response = await routes.applicationDocument(
      new Request(`${origin}/api/documents/${encodeURIComponent(documentId)}`, {
        method: "GET",
        headers: { Cookie: cookies?.join("; ") ?? "" },
      })
    );
    assert.equal(
      response.status,
      expectedStatus,
      expectedStatus === 200 ? "Expected binary document 200" : await response.clone().text()
    );
    if (expectedStatus !== 200) {
      await assertContract("/api/documents/{documentId}", "GET", response);
    }
    return response;
  }

  // Seed second student (complete profile) + incomplete student via public sign-up
  const peerEmail = "sub-peer@example.test";
  await client("signUp", 201, {
    input: { name: "Mahasiswa Kedua", email: peerEmail, password },
  });
  const peerSignedIn = await signIn(client, peerEmail, password);
  await client("profile", 200, {
    cookies: peerSignedIn.session,
    input: {
      name: "Mahasiswa Kedua",
      nim: "3012310777",
      studyProgramCode: "IF",
    },
  });

  const incompleteEmail = "sub-incomplete@example.test";
  await client("signUp", 201, {
    input: { name: "Belum Onboarding", email: incompleteEmail, password },
  });
  const incompleteSignedIn = await signIn(client, incompleteEmail, password);

  // Seed a Kaprodi SI verifier (mismatched studyProgram with IF student) to verify cross-prodi document guard
  const kaprodiSiEmail = "sub-kaprodi-si@example.test";
  await client("signUp", 201, {
    input: { name: "Kaprodi SI", email: kaprodiSiEmail, password },
  });
  await db
    .update(users)
    .set({
      role: "verifikator",
      verifierUnit: "kaprodi",
      verifierStudyProgramCode: "SI",
    })
    .where(eq(users.email, kaprodiSiEmail));
  const kaprodiSi = await signIn(client, kaprodiSiEmail, password);

  // RBAC: unauthenticated -> 401; admin, verifier, incomplete student -> 403
  await overview(401);
  await overview(403, accounts.admin.session);
  await overview(403, accounts.verifier.session);
  await overview(403, incompleteSignedIn.session);

  // Origin & Media-Type guards on POST
  const emptyForm = new FormData();
  emptyForm.set("periodId", "missing-period");
  await submitMultipart(403, peerSignedIn.session, emptyForm, "https://evil.test");
  await submitMultipart(403, accounts.admin.session, emptyForm);

  const nonMultipart = await routes.submitStudentApplication(
    new Request(origin + appPath, {
      method: "POST",
      headers: {
        Cookie: peerSignedIn.session.join("; "),
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ periodId: "missing-period" }),
    })
  );
  assert.equal(nonMultipart.status, 415);
  await assertContract(appPath, "POST", nonMultipart);

  // Seed open and closed periods with configured unit requirements
  const openPeriodId = "sub-period-open";
  const closedPeriodId = "sub-period-closed";
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  await db.insert(yudisiumPeriods).values([
    {
      id: openPeriodId,
      code: "SUB-2026-OPEN",
      name: "Yudisium Terbuka 2026",
      startsAt: new Date(now - day),
      endsAt: new Date(now + 10 * day),
      isActive: true,
      requirements: {
        perpustakaan: [
          {
            name: "Surat Bebas Pustaka",
            instructions: "Unggah PDF bebas pustaka.",
          },
        ],
        kaprodi: [
          {
            name: "Lembar Pengesahan TA",
            instructions: "Unggah PNG/JPG pengesahan.",
          },
        ],
      },
    },
    {
      id: closedPeriodId,
      code: "SUB-2026-CLOSED",
      name: "Yudisium Tertutup 2026",
      startsAt: new Date(now - 20 * day),
      endsAt: new Date(now - 5 * day),
      isActive: true,
      requirements: {
        perpustakaan: [
          {
            name: "Surat Bebas Pustaka",
            instructions: "Unggah PDF bebas pustaka.",
          },
        ],
      },
    },
  ]);

  try {
    const initial = await overview(200, peerSignedIn.session);
    assert.equal(initial.data.isOpen, true);
    const targetPeriod = initial.data.openPeriods.find(
      (p: { id: string }) => p.id === openPeriodId
    );
    assert.ok(targetPeriod);
    assert.equal(targetPeriod.alreadySubmitted, false);

    // Closed period rejects submission with 409 YUDISIUM_PERIOD_CLOSED
    const closedForm = new FormData();
    closedForm.set("periodId", closedPeriodId);
    closedForm.set(
      "file:perpustakaan:0",
      new File([VALID_PDF], "bebas.pdf", { type: "application/pdf" })
    );
    const closedRes = await submitMultipart(409, peerSignedIn.session, closedForm);
    assert.equal(closedRes.error.code, "YUDISIUM_PERIOD_CLOSED");

    // Missing required file -> 422 VALIDATION_ERROR on kaprodi:0
    const missingFileForm = new FormData();
    missingFileForm.set("periodId", openPeriodId);
    missingFileForm.set(
      "file:perpustakaan:0",
      new File([VALID_PDF], "bebas.pdf", { type: "application/pdf" })
    );
    const missingRes = await submitMultipart(
      422,
      peerSignedIn.session,
      missingFileForm
    );
    assert.equal(missingRes.error.code, "VALIDATION_ERROR");
    assert.ok(
      missingRes.error.fields.some(
        (f: { field: string }) => f.field === "kaprodi:0"
      )
    );

    // Disguised executable pretending to be PDF -> 422 VALIDATION_ERROR
    const spoofedForm = new FormData();
    spoofedForm.set("periodId", openPeriodId);
    spoofedForm.set(
      "file:perpustakaan:0",
      new File([Buffer.from("MZ\x90\x00exe")], "virus.pdf", {
        type: "application/pdf",
      })
    );
    spoofedForm.set(
      "file:kaprodi:0",
      new File([VALID_PNG], "pengesahan.png", { type: "image/png" })
    );
    const spoofedRes = await submitMultipart(422, peerSignedIn.session, spoofedForm);
    assert.equal(spoofedRes.error.code, "VALIDATION_ERROR");

    // Drafts: one file per request, stored before the application is submitted
    const draftsPath = "/api/students/me/drafts";
    async function saveDraft(status: number, session: string[] | undefined, slot: string, file: File, periodId = openPeriodId, requestOrigin = origin) {
      const body = new FormData();
      body.set("periodId", periodId);
      body.set("slot", slot);
      body.set("file", file);
      const response = await routes.saveStudentDraft(new Request(origin + draftsPath, {
        method: "PUT", headers: { Cookie: session?.join("; ") ?? "", Origin: requestOrigin }, body,
      }));
      assert.equal(response.status, status, await response.clone().text());
      await assertContract(draftsPath, "PUT", response);
      return response.json();
    }
    async function draftFile(method: "GET" | "DELETE", status: number, session: string[], id: string) {
      const response = await routes[method === "GET" ? "studentDraft" : "deleteStudentDraft"](new Request(`${origin}${draftsPath}/${id}`, {
        method, headers: { Cookie: session.join("; "), Origin: origin, "Content-Type": "application/json" },
        body: method === "DELETE" ? "{}" : undefined,
      }));
      assert.equal(response.status, status);
      if (method === "GET" ? status !== 200 : true) await assertContract(`${draftsPath}/{draftId}`, method, response);
      return response;
    }
    const pdf = (name: string, bytes: Uint8Array<ArrayBuffer> = VALID_PDF) => new File([bytes], name, { type: "application/pdf" });
    const openDrafts = async () => (await overview(200, peerSignedIn.session)).data.openPeriods
      .find((p: { id: string }) => p.id === openPeriodId).drafts;
    const peer = peerSignedIn.session;

    const filesBefore = memory.files.size;
    await saveDraft(401, undefined, "perpustakaan:0", pdf("a.pdf"));
    await saveDraft(403, accounts.admin.session, "perpustakaan:0", pdf("a.pdf"));
    await saveDraft(403, incompleteSignedIn.session, "perpustakaan:0", pdf("a.pdf"));
    await saveDraft(403, peer, "perpustakaan:0", pdf("a.pdf"), openPeriodId, "https://evil.test");
    assert.equal((await saveDraft(409, peer, "perpustakaan:0", pdf("a.pdf"), closedPeriodId)).error.code, "YUDISIUM_PERIOD_CLOSED");
    await saveDraft(422, peer, "keuangan:7", pdf("a.pdf"));
    await saveDraft(422, peer, "perpustakaan:0", pdf("a.pdf", new Uint8Array(Buffer.from("MZ exe"))));
    await saveDraft(422, peer, "perpustakaan:0", pdf("a.pdf", new Uint8Array(3 * 1024 * 1024)));
    assert.deepEqual(await openDrafts(), []);
    assert.equal(memory.files.size, filesBefore, "A refused upload leaves nothing in Storage");
    memory.failing.put = true;
    await saveDraft(503, peer, "perpustakaan:0", pdf("a.pdf"));
    memory.failing.put = false;
    assert.deepEqual(await openDrafts(), [], "Without a stored file there is no draft");

    const maximum = new Uint8Array(2 * 1024 * 1024);
    maximum.set(VALID_PDF);
    const first = (await saveDraft(200, peer, "perpustakaan:0", pdf("lama.pdf", maximum))).data;
    const second = (await saveDraft(200, peer, "perpustakaan:0", pdf("bebas-pustaka.pdf"))).data;
    assert.notEqual(second.id, first.id);
    assert.deepEqual([first, second].map(({ id }) => memory.files.has(documentKey(id))), [false, true], "The replaced file is removed");
    assert.deepEqual(await openDrafts(), [second]);
    await draftFile("GET", 404, peer, first.id);
    const draftContent = await draftFile("GET", 200, peer, second.id);
    assert.equal(draftContent.headers.get("cache-control"), "no-store");
    assert.deepEqual(new Uint8Array(await draftContent.arrayBuffer()), VALID_PDF);

    // Only the owner can reach a draft. Verifikator and Admin see files after submission.
    await draftFile("GET", 404, accounts.student.session, second.id);
    await draftFile("DELETE", 404, accounts.student.session, second.id);
    await draftFile("GET", 403, accounts.verifier.session, second.id);
    await draftFile("GET", 403, accounts.admin.session, second.id);
    await fetchDocument(404, accounts.admin.session, second.id);

    // A draft whose requirement was renamed no longer counts
    const [{ requirements }] = await db.select({ requirements: yudisiumPeriods.requirements }).from(yudisiumPeriods).where(eq(yudisiumPeriods.id, openPeriodId));
    await db.update(yudisiumPeriods).set({ requirements: { ...requirements, perpustakaan: [{ name: "Nama Baru", instructions: "x" }] } }).where(eq(yudisiumPeriods.id, openPeriodId));
    assert.deepEqual(await openDrafts(), []);
    await db.update(yudisiumPeriods).set({ requirements }).where(eq(yudisiumPeriods.id, openPeriodId));

    // An incomplete draft set is refused and stays stored
    const onlyPeriod = new FormData();
    onlyPeriod.set("periodId", openPeriodId);
    const incomplete = await submitMultipart(422, peer, onlyPeriod);
    assert.deepEqual(incomplete.error.fields.map((f: { field: string }) => f.field), ["kaprodi:0"]);
    assert.equal((await openDrafts()).length, 1);

    const extra = (await saveDraft(200, peer, "kaprodi:0", new File([VALID_PNG], "salah.png", { type: "image/png" }))).data;
    await draftFile("DELETE", 204, peer, extra.id);
    await draftFile("DELETE", 404, peer, extra.id);
    assert.equal(memory.files.has(documentKey(extra.id)), false);
    const kaprodiDraft = (await saveDraft(200, peer, "kaprodi:0", new File([VALID_PNG], "pengesahan-ta.png", { type: "image/png" }))).data;
    // This draft is from before the move to Storage, so its bytes are only in the database.
    memory.files.delete(documentKey(second.id));
    await draftFile("GET", 404, peer, second.id);
    await db.update(applicationDraftDocuments).set({ content: Buffer.from(VALID_PDF) }).where(eq(applicationDraftDocuments.id, second.id));
    await draftFile("GET", 200, peer, second.id);

    // Valid submission from drafts -> 201 + initializes 6 units + saves 2 documents
    const validForm = new FormData();
    validForm.set("periodId", openPeriodId);
    validForm.set(
      "file:perpustakaan:0",
      new File([VALID_PDF], "bebas-pustaka.pdf", { type: "application/pdf" })
    );
    validForm.set(
      "file:kaprodi:0",
      new File([VALID_PNG], "pengesahan-ta.png", { type: "image/png" })
    );

    const created = await submitMultipart(201, peerSignedIn.session, onlyPeriod);
    assert.equal((await db.select({ id: applicationDraftDocuments.id }).from(applicationDraftDocuments)).length, 0);
    assert.deepEqual(created.data.documents.map((d: { fileName: string }) => d.fileName).sort(), ["bebas-pustaka.pdf", "pengesahan-ta.png"]);
    assert.deepEqual(created.data.documents.map((d: { id: string }) => d.id).sort(), [second.id, kaprodiDraft.id].sort(), "A sent draft keeps its id and its file");
    assert.deepEqual((await db.select({ id: applicationDocumentContents.documentId }).from(applicationDocumentContents)
      .where(eq(applicationDocumentContents.documentId, second.id))).length, 1, "The older copy follows the file");
    await fetchDocument(200, accounts.admin.session, second.id);
    await fetchDocument(200, accounts.admin.session, kaprodiDraft.id);
    await saveDraft(409, peer, "perpustakaan:0", pdf("telat.pdf"));
    assert.equal(memory.files.size, filesBefore + 1);
    assert.equal(created.data.periodId, openPeriodId);
    assert.equal(created.data.units.length, 6);
    assert.equal(created.data.progress.overallStatus, "menunggu");
    assert.equal(created.data.documents.length, 2);

    const perpusDoc = created.data.documents.find(
      (d: { unit: string }) => d.unit === "perpustakaan"
    );
    const kaprodiDoc = created.data.documents.find(
      (d: { unit: string }) => d.unit === "kaprodi"
    );
    assert.ok(perpusDoc);
    assert.ok(kaprodiDoc);

    // Duplicate submission for the same period -> 409 YUDISIUM_APPLICATION_EXISTS
    const dupRes = await submitMultipart(409, peerSignedIn.session, validForm);
    assert.equal(dupRes.error.code, "YUDISIUM_APPLICATION_EXISTS");
    const reviewScope = eq(applicationUnitReviews.applicationId, created.data.id);
    const reviews = await db.select({ unit: applicationUnitReviews.unit, status: applicationUnitReviews.status })
      .from(applicationUnitReviews).where(reviewScope);
    assert.equal(new Set(reviews.map((review) => review.unit)).size, 6);
    assert.ok(reviews.every((review) => review.status === "menunggu"));

    const checklistPath = "/api/verifiers/yudisium-requirements/detail";
    async function checklist(status: number, session: string[] = [], unit = "perpustakaan", applicationId = created.data.id) {
      const query = new URLSearchParams({ applicationId, unit });
      const response = await routes.verifierChecklist(new Request(`${origin}${checklistPath}?${query}`, {
        headers: { Cookie: session.join("; ") },
      }));
      assert.equal(response.status, status, await response.clone().text());
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      await assertContract(checklistPath, "GET", response);
      return response.json();
    }
    await checklist(401);
    await checklist(403, peerSignedIn.session);
    await checklist(403, accounts.verifier.session, "kaprodi");
    await checklist(403, kaprodiSi.session, "kaprodi");
    await checklist(422, accounts.verifier.session, "invalid");
    await checklist(404, accounts.verifier.session, "perpustakaan", "unknown-checklist");
    const day = 86_400_000;
    const perpusReview = and(reviewScope, eq(applicationUnitReviews.unit, "perpustakaan"));
    await db.update(yudisiumApplications).set({ submittedAt: new Date(Date.now() - 3.1 * day) })
      .where(eq(yudisiumApplications.id, created.data.id));
    const initialChecklist = (await checklist(200, accounts.verifier.session)).data;
    assert.equal(initialChecklist.waitingDays, 3);
    assert.equal(initialChecklist.statusTindakan, "belum_diverifikasi");
    assert.deepEqual(initialChecklist.items.map((item: { document: { id: string } }) => item.document.id), [perpusDoc.id]);
    await db.update(applicationUnitReviews).set({ resubmittedAt: new Date(Date.now() - 1.1 * day) }).where(perpusReview);
    assert.equal((await checklist(200, accounts.verifier.session)).data.waitingDays, 1);
    await db.update(applicationUnitReviews).set({ resubmittedAt: new Date(Date.now() + day) }).where(perpusReview);
    assert.equal((await checklist(200, accounts.verifier.session)).data.waitingDays, 0);
    await db.update(applicationUnitReviews).set({ status: "disetujui", decidedAt: new Date() }).where(perpusReview);
    const decided = (await checklist(200, accounts.verifier.session)).data;
    assert.equal(decided.statusTindakan, "sudah_diverifikasi");
    assert.equal(decided.waitingDays, 0);
    const untouched = await db.select({ unit: applicationUnitReviews.unit }).from(applicationUnitReviews)
      .where(and(reviewScope, eq(applicationUnitReviews.status, "menunggu")));
    assert.equal(untouched.length, 5);

    // Overview now reflects alreadySubmitted: true and lists the submitted application
    const afterSubmit = await overview(200, peerSignedIn.session);
    const updatedOpen = afterSubmit.data.openPeriods.find(
      (p: { id: string }) => p.id === openPeriodId
    );
    assert.equal(updatedOpen?.alreadySubmitted, true);
    assert.equal(afterSubmit.data.applications.length, 1);
    assert.equal(afterSubmit.data.applications[0].documents.length, 2);

    // Submitted application is immediately visible in Admin monitoring
    const adminList = await routes.adminApplications(
      new Request(`${origin}/api/admin/applications?periodId=${openPeriodId}`, {
        headers: { Cookie: accounts.admin.session.join("; ") },
      })
    );
    assert.equal(adminList.status, 200);
    const adminJson = await adminList.json();
    assert.equal(adminJson.data.applications.length, 1);
    assert.equal(adminJson.data.applications[0].id, created.data.id);

    // Document RBAC checks
    await fetchDocument(401, undefined, perpusDoc.id);
    await fetchDocument(404, accounts.admin.session, "nonexistent-doc-id");

    // Owner student can read own PDF
    const ownerRes = await fetchDocument(200, peerSignedIn.session, perpusDoc.id);
    assert.equal(ownerRes.headers.get("content-type"), "application/pdf");
    assert.equal(ownerRes.headers.get("cache-control"), "no-store");
    assert.equal(ownerRes.headers.get("x-content-type-options"), "nosniff");
    const ownerBytes = new Uint8Array(await ownerRes.arrayBuffer());
    assert.deepEqual(ownerBytes, VALID_PDF);

    // Another student cannot access peer's document
    await fetchDocument(403, accounts.student.session, perpusDoc.id);

    // Admin can access documents across units
    const adminDocRes = await fetchDocument(200, accounts.admin.session, kaprodiDoc.id);
    assert.equal(adminDocRes.headers.get("content-type"), "image/png");

    // Perpustakaan verifier can access perpustakaan document, NOT kaprodi document
    await fetchDocument(200, accounts.verifier.session, perpusDoc.id);
    const download = await routes.applicationDocument(new Request(`${origin}/api/documents/${perpusDoc.id}?download=1`, {
      headers: { Cookie: accounts.verifier.session.join("; ") },
    }));
    assert.equal(download.status, 200);
    assert.match(download.headers.get("content-disposition") ?? "", /^attachment;/);
    await fetchDocument(403, accounts.verifier.session, kaprodiDoc.id);

    // Kaprodi SI cannot access IF student's kaprodi document
    await fetchDocument(403, kaprodiSi.session, kaprodiDoc.id);
  } finally {
    await db
      .delete(applicationDocuments)
      .where(
        eq(
          applicationDocuments.applicationId,
          // Clean up if created
          (
            await db
              .select({ id: yudisiumApplications.id })
              .from(yudisiumApplications)
              .where(eq(yudisiumApplications.periodId, openPeriodId))
          )[0]?.id ?? "__none__"
        )
      );
    await db
      .delete(yudisiumApplications)
      .where(eq(yudisiumApplications.periodId, openPeriodId));
    await db
      .delete(yudisiumPeriods)
      .where(eq(yudisiumPeriods.id, openPeriodId));
    await db
      .delete(yudisiumPeriods)
      .where(eq(yudisiumPeriods.id, closedPeriodId));
  }
}
