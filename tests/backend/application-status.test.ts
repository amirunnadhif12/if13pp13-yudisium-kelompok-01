import assert from "node:assert/strict";
import test from "node:test";
import {
  applyRejectedUnitResubmission,
  deriveApplicationProgress,
  filterVerificationEventsChronologically,
  normalizeUnitReviews,
  type AdminApplicationVerificationEvent,
  type UnitReviewState,
} from "../../src/lib/admin-applications";
import { VERIFIER_UNITS } from "../../src/lib/auth-types";
import {
  adminApplicationDetailQuery,
  adminApplicationHistoryQuery,
  adminApplicationQuery,
} from "../../src/server/auth/admin-applications";
import { canMonitorApplicants } from "../../src/server/auth/policy";
import { assertContract } from "./api-contract";

test("deriveApplicationProgress treats missing units as menunggu and shows independent unit decisions immediately", () => {
  const progress = deriveApplicationProgress([
    { unit: "perpustakaan", status: "disetujui" },
  ]);

  assert.equal(progress.overallStatus, "menunggu");
  assert.equal(progress.approvedCount, 1);
  assert.equal(progress.pendingCount, 5);
  assert.equal(progress.rejectedCount, 0);
  assert.equal(progress.totalUnits, 6);
  assert.equal(progress.unitStatuses.perpustakaan, "disetujui");
  assert.equal(progress.unitStatuses.keuangan, "menunggu");
});

test("deriveApplicationProgress marks application lengkap only when all 6 units approve", () => {
  const fiveApproved = deriveApplicationProgress(
    VERIFIER_UNITS.slice(0, 5).map((unit) => ({ unit, status: "disetujui" }))
  );
  assert.equal(fiveApproved.overallStatus, "menunggu");
  assert.equal(fiveApproved.approvedCount, 5);

  const allApproved = deriveApplicationProgress(
    VERIFIER_UNITS.map((unit) => ({ unit, status: "disetujui" }))
  );
  assert.equal(allApproved.overallStatus, "lengkap");
  assert.equal(allApproved.approvedCount, 6);
  assert.equal(allApproved.pendingCount, 0);
  assert.equal(allApproved.rejectedCount, 0);
});

test("applyRejectedUnitResubmission resets only the targeted rejected unit back to menunggu", () => {
  const initial: UnitReviewState[] = normalizeUnitReviews([
    {
      unit: "perpustakaan",
      status: "disetujui",
      note: null,
      reviewerName: "Staf Perpus",
      decidedAt: "2026-12-10T08:00:00.000Z",
      resubmittedAt: null,
      revisionCount: 0,
    },
    {
      unit: "keuangan",
      status: "ditolak",
      note: "Bukti pelunasan UKT belum terbaca",
      reviewerName: "Staf Keuangan",
      decidedAt: "2026-12-10T09:00:00.000Z",
      resubmittedAt: null,
      revisionCount: 0,
    },
    {
      unit: "laboratorium",
      status: "ditolak",
      note: "Surat bebas lab belum ditandatangani",
      reviewerName: "Staf Lab",
      decidedAt: "2026-12-10T09:30:00.000Z",
      resubmittedAt: null,
      revisionCount: 0,
    },
  ]);

  const afterResubmit = applyRejectedUnitResubmission(
    initial,
    "keuangan",
    "2026-12-11T10:00:00.000Z"
  );

  const byUnit = new Map(afterResubmit.map((item) => [item.unit, item]));
  assert.equal(byUnit.get("perpustakaan")?.status, "disetujui");
  assert.equal(byUnit.get("keuangan")?.status, "menunggu");
  assert.equal(byUnit.get("keuangan")?.note, null);
  assert.equal(byUnit.get("keuangan")?.revisionCount, 1);
  assert.equal(byUnit.get("keuangan")?.resubmittedAt, "2026-12-11T10:00:00.000Z");
  assert.equal(byUnit.get("laboratorium")?.status, "ditolak");
  assert.equal(byUnit.get("akademik")?.status, "menunggu");

  const progress = deriveApplicationProgress(afterResubmit);
  assert.equal(progress.overallStatus, "ditolak");
  assert.equal(progress.approvedCount, 1);
  assert.equal(progress.rejectedCount, 1);
  assert.equal(progress.pendingCount, 4);

  assert.throws(
    () =>
      applyRejectedUnitResubmission(
        afterResubmit,
        "perpustakaan",
        "2026-12-11T11:00:00.000Z"
      ),
    /UNIT_NOT_REJECTED/
  );
});

test("adminApplicationQuery validates search, period, studyProgramCode, status, and pagination", () => {
  const valid = adminApplicationQuery.safeParse({
    q: "3012310019",
    periodId: "period-2026-gasal",
    studyProgramCode: "IF",
    status: "lengkap",
    page: "2",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.page, 2);
    assert.equal(valid.data.studyProgramCode, "IF");
  }

  const badProdi = adminApplicationQuery.safeParse({ studyProgramCode: "UNKNOWN" });
  assert.equal(badProdi.success, false);

  const badStatus = adminApplicationQuery.safeParse({ status: "invalid" });
  assert.equal(badStatus.success, false);

  const emptyId = adminApplicationDetailQuery.safeParse({ applicationId: "   " });
  assert.equal(emptyId.success, false);
});

test("canMonitorApplicants permits only admin role", () => {
  assert.equal(
    canMonitorApplicants({
      id: "a",
      name: "Admin",
      email: "admin@uisi.ac.id",
      role: "admin",
      verifierUnit: null,
      profileComplete: null,
      nextPath: "/dashboard/admin",
    }),
    true
  );
  assert.equal(
    canMonitorApplicants({
      id: "m",
      name: "Mahasiswa",
      email: "mhs@student.uisi.ac.id",
      role: "mahasiswa",
      verifierUnit: null,
      profileComplete: true,
      nextPath: "/dashboard/mahasiswa",
    }),
    false
  );
  assert.equal(
    canMonitorApplicants({
      id: "v",
      name: "Verifikator",
      email: "verif@uisi.ac.id",
      role: "verifikator",
      verifierUnit: "kaprodi",
      profileComplete: null,
      nextPath: "/dashboard/verifikator/kaprodi",
    }),
    false
  );
});

test("filterVerificationEventsChronologically orders events oldest-first and filters by unit while preserving prior records", () => {
  const events: AdminApplicationVerificationEvent[] = [
    {
      id: "evt-3",
      applicationId: "app-1",
      unit: "keuangan",
      eventType: "approved",
      decisionStatus: "disetujui",
      reason: null,
      actorId: "verif-keu",
      actorName: "Staf Keuangan",
      actorEmail: "keuangan@uisi.ac.id",
      actorRole: "verifikator",
      createdAt: "2026-12-12T08:00:00.000Z",
    },
    {
      id: "evt-1",
      applicationId: "app-1",
      unit: "keuangan",
      eventType: "rejected",
      decisionStatus: "ditolak",
      reason: "Bukti pelunasan UKT belum jelas",
      actorId: "verif-keu",
      actorName: "Staf Keuangan",
      actorEmail: "keuangan@uisi.ac.id",
      actorRole: "verifikator",
      createdAt: "2026-12-10T09:00:00.000Z",
    },
    {
      id: "evt-2",
      applicationId: "app-1",
      unit: "keuangan",
      eventType: "resubmitted",
      decisionStatus: "menunggu",
      reason: "Unggah ulang bukti UKT PDF",
      actorId: "mhs-1",
      actorName: "Nadia Kusuma",
      actorEmail: "nadia@student.uisi.ac.id",
      actorRole: "mahasiswa",
      createdAt: "2026-12-11T10:00:00.000Z",
    },
    {
      id: "evt-perpus",
      applicationId: "app-1",
      unit: "perpustakaan",
      eventType: "approved",
      decisionStatus: "disetujui",
      reason: null,
      actorId: "verif-perpus",
      actorName: "Staf Perpus",
      actorEmail: "perpus@uisi.ac.id",
      actorRole: "verifikator",
      createdAt: "2026-12-10T08:30:00.000Z",
    },
  ];

  const chronological = filterVerificationEventsChronologically(events);
  assert.deepEqual(
    chronological.map((item) => item.id),
    ["evt-perpus", "evt-1", "evt-2", "evt-3"]
  );

  const keuanganOnly = filterVerificationEventsChronologically(events, "keuangan");
  assert.deepEqual(
    keuanganOnly.map((item) => item.eventType),
    ["rejected", "resubmitted", "approved"]
  );
  assert.equal(keuanganOnly[0]?.reason, "Bukti pelunasan UKT belum jelas");
});

test("adminApplicationHistoryQuery validates required applicationId and optional verifier unit", () => {
  const allUnits = adminApplicationHistoryQuery.safeParse({
    applicationId: "app-123",
  });
  assert.equal(allUnits.success, true);
  if (allUnits.success) {
    assert.equal(allUnits.data.applicationId, "app-123");
    assert.equal(allUnits.data.unit, undefined);
  }

  const singleUnit = adminApplicationHistoryQuery.safeParse({
    applicationId: "app-123",
    unit: "keuangan",
  });
  assert.equal(singleUnit.success, true);
  if (singleUnit.success) {
    assert.equal(singleUnit.data.unit, "keuangan");
  }

  const invalidUnit = adminApplicationHistoryQuery.safeParse({
    applicationId: "app-123",
    unit: "rektorat",
  });
  assert.equal(invalidUnit.success, false);

  const missingApplicationId = adminApplicationHistoryQuery.safeParse({
    applicationId: "   ",
  });
  assert.equal(missingApplicationId.success, false);
});

test("GET /api/admin/applications/history OpenAPI contract validates chronological history responses", async () => {
  const response = new Response(
    JSON.stringify({
      data: {
        applicationId: "app-1",
        unit: "keuangan",
        events: [
          {
            id: "evt-1",
            applicationId: "app-1",
            unit: "keuangan",
            eventType: "rejected",
            decisionStatus: "ditolak",
            reason: "Bukti pelunasan UKT belum jelas",
            actorId: "verif-keu",
            actorName: "Staf Keuangan",
            actorEmail: "keuangan@uisi.ac.id",
            actorRole: "verifikator",
            createdAt: "2026-12-10T09:00:00.000Z",
          },
          {
            id: "evt-2",
            applicationId: "app-1",
            unit: "keuangan",
            eventType: "resubmitted",
            decisionStatus: "menunggu",
            reason: null,
            actorId: null,
            actorName: "Nadia Kusuma",
            actorEmail: null,
            actorRole: "mahasiswa",
            createdAt: "2026-12-11T10:00:00.000Z",
          },
          {
            id: "evt-3",
            applicationId: "app-1",
            unit: "keuangan",
            eventType: "approved",
            decisionStatus: "disetujui",
            reason: null,
            actorId: "verif-keu",
            actorName: "Staf Keuangan",
            actorEmail: "keuangan@uisi.ac.id",
            actorRole: "verifikator",
            createdAt: "2026-12-12T08:00:00.000Z",
          },
        ],
      },
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    }
  );

  await assertContract("/api/admin/applications/history", "GET", response);
});

test("A stopped application keeps its unit decisions", () => {
  const reviews = VERIFIER_UNITS.map((unit) => ({ unit, status: "disetujui" as const }));
  const progress = deriveApplicationProgress(reviews, "2027-01-02T00:00:00.000Z");
  assert.equal(progress.overallStatus, "dihentikan");
  assert.equal(progress.approvedCount, 6);
  assert.equal(deriveApplicationProgress(reviews).overallStatus, "lengkap");
});

test("Filtering history by unit keeps events about the whole application", () => {
  const event = (id: string, change: Partial<AdminApplicationVerificationEvent>): AdminApplicationVerificationEvent => ({
    id, applicationId: "app", unit: "akademik", eventType: "approved", decisionStatus: "disetujui", reason: null,
    actorId: null, actorName: "Petugas", actorEmail: null, actorRole: "verifikator", createdAt: "2027-01-02T00:00:00.000Z", ...change,
  });
  const events = [
    event("akademik", { createdAt: "2027-01-01T00:00:00.000Z" }),
    event("perpustakaan", { unit: "perpustakaan" }),
    event("stopped", { unit: null, eventType: "stopped", decisionStatus: null, reason: "Atas permintaan mahasiswa", actorRole: "admin" }),
  ];
  assert.deepEqual(filterVerificationEventsChronologically(events, "akademik").map(({ id }) => id), ["akademik", "stopped"]);
});
