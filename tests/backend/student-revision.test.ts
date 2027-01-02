import assert from "node:assert/strict";
import test from "node:test";
import { deriveApplicationProgress, type UnitReviewState } from "../../src/lib/admin-applications";
import { VERIFIER_UNITS } from "../../src/lib/auth-types";
import {
  applyResubmission, countPendingRevisions, type StudentDraftDocument, type StudentSubmittedApplication,
} from "../../src/lib/student-applications";

const at = "2026-12-20T12:00:00.000Z";
const draft = (id: string, unit: StudentDraftDocument["unit"], requirementIndex: number): StudentDraftDocument => ({
  id, unit, requirementIndex, requirementName: "Surat", fileName: id + ".pdf", mimeType: "application/pdf", sizeBytes: 10, uploadedAt: at,
});
const rejectedUnits = ["perpustakaan", "akademik", "keuangan"];
const units: UnitReviewState[] = VERIFIER_UNITS.map((unit) => ({
  unit, status: rejectedUnits.includes(unit) ? "ditolak" : "disetujui", note: "Catatan", reviewerName: "Petugas", decidedAt: at, resubmittedAt: null, revisionCount: 0,
}));
const application: StudentSubmittedApplication = {
  id: "app", periodId: "period", periodCode: "P", periodName: "Periode", periodEndsAt: null, canRevise: true, submittedAt: at, completedAt: null, stoppedAt: null, stopReason: null,
  requirementsSnapshot: {}, units, progress: deriveApplicationProgress(units),
  documents: [draft("lama-0", "perpustakaan", 0), draft("lama-1", "perpustakaan", 1), draft("lama-2", "akademik", 0)]
    .map((document) => ({ ...document, applicationId: "app", version: 1 })),
  activities: [],
  rejectedRequirements: [
    { unit: "perpustakaan", requirementIndex: 0, reason: "Buram", reviewedAt: at, draft: null },
    { unit: "akademik", requirementIndex: 0, reason: "Salah berkas", reviewedAt: at, draft: null },
  ],
};

test("countPendingRevisions counts rejected files, units without files, and only what can still be sent", () => {
  assert.equal(countPendingRevisions([application]), 3);
  assert.equal(countPendingRevisions([{ ...application, canRevise: false }]), 0);
  assert.equal(countPendingRevisions([]), 0);
});

test("applyResubmission changes the sent unit only and keeps replacements uploaded for other units", () => {
  const drafts = { "perpustakaan:0": draft("baru-0", "perpustakaan", 0), "akademik:0": draft("baru-2", "akademik", 0) };
  const next = applyResubmission(application, { applicationId: "app", unit: "perpustakaan", status: "menunggu", resubmittedAt: at }, drafts);
  assert.deepEqual(next.documents.map(({ id, version }) => [id, version]), [["baru-0", 2], ["lama-1", 1], ["lama-2", 1]]);
  assert.deepEqual(next.rejectedRequirements.map((item) => [item.unit, item.draft?.id]), [["akademik", "baru-2"]]);
  const sent = next.units.find(({ unit }) => unit === "perpustakaan")!;
  assert.deepEqual([sent.status, sent.revisionCount, sent.note], ["menunggu", 1, null]);
  assert.deepEqual(next.units.filter(({ unit }) => unit !== "perpustakaan"), units.filter(({ unit }) => unit !== "perpustakaan"));
  assert.equal(next.progress.rejectedCount, 2);
});
