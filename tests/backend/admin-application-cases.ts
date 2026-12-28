import assert from "node:assert/strict";
import { and, eq, inArray } from "drizzle-orm";
import type { AuthConfig } from "../../src/server/auth/config";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import {
  applicationUnitReviews,
  users,
  yudisiumApplications,
  yudisiumPeriods,
} from "../../src/server/db/schema";
import { VERIFIER_UNITS } from "../../src/lib/auth-types";
import {
  recordStudentResubmission,
  recordVerifierDecision,
} from "../../src/server/yudisium/verification-history";
import { assertContract } from "./api-contract";
import { origin, type signIn } from "./fixture";

type SignedIn = Awaited<ReturnType<typeof signIn>>;

export async function adminApplicationCases(
  db: Database,
  config: AuthConfig,
  accounts: {
    admin: SignedIn;
    verifier: SignedIn;
    student: SignedIn;
  }
) {
  const routes = createAuthMetaRoutes(db, config);
  const listPath = "/api/admin/applications";
  const detailPath = "/api/admin/applications/detail";
  const historyPath = "/api/admin/applications/history";

  async function list(status: number, cookies?: string[], query = "") {
    const response = await routes.adminApplications(
      new Request(origin + listPath + query, {
        method: "GET",
        headers: {
          Cookie: cookies?.join("; ") ?? "",
        },
      })
    );
    assert.equal(response.status, status, await response.clone().text());
    await assertContract(listPath, "GET", response);
    return response.json();
  }

  async function detail(
    status: number,
    cookies: string[] | undefined,
    applicationId: string
  ) {
    const query = new URLSearchParams({ applicationId });
    const response = await routes.adminApplicationDetail(
      new Request(`${origin}${detailPath}?${query}`, {
        method: "GET",
        headers: {
          Cookie: cookies?.join("; ") ?? "",
        },
      })
    );
    assert.equal(response.status, status, await response.clone().text());
    await assertContract(detailPath, "GET", response);
    return response.json();
  }

  async function history(
    status: number,
    cookies: string[] | undefined,
    params: Record<string, string>
  ) {
    const query = new URLSearchParams(params);
    const response = await routes.adminApplicationHistory(
      new Request(`${origin}${historyPath}?${query}`, {
        method: "GET",
        headers: {
          Cookie: cookies?.join("; ") ?? "",
        },
      })
    );
    assert.equal(response.status, status, await response.clone().text());
    await assertContract(historyPath, "GET", response);
    return response.json();
  }

  // RBAC: unauthenticated -> 401, mahasiswa & verifikator -> 403
  await list(401);
  await list(403, accounts.student.session);
  await list(403, accounts.verifier.session);
  await detail(401, undefined, "missing-app");
  await detail(403, accounts.student.session, "missing-app");
  await detail(403, accounts.verifier.session, "missing-app");
  await history(401, undefined, { applicationId: "missing-app" });
  await history(403, accounts.student.session, { applicationId: "missing-app" });
  await history(403, accounts.verifier.session, { applicationId: "missing-app" });

  // Seed two periods and two completed student profiles
  const activePeriodId = "period-2026-gasal";
  const oldPeriodId = "period-2025-genap";
  await db.insert(yudisiumPeriods).values([
    {
      id: activePeriodId,
      code: "2026-GASAL",
      name: "Yudisium Gasal 2026/2027",
      isActive: true,
    },
    {
      id: oldPeriodId,
      code: "2025-GENAP",
      name: "Yudisium Genap 2025/2026",
      isActive: false,
    },
  ]);

  const studentAId = "mon-student-if";
  const studentBId = "mon-student-si";
  await db.insert(users).values([
    {
      id: studentAId,
      name: "Aulia Rahma",
      email: "aulia.rahma@example.test",
      role: "mahasiswa",
      emailVerified: true,
      nim: "3012310099",
      studyProgramCode: "IF",
    },
    {
      id: studentBId,
      name: "Bima Pratama",
      email: "bima.pratama@example.test",
      role: "mahasiswa",
      emailVerified: true,
      nim: "3022310088",
      studyProgramCode: "SI",
    },
  ]);

  const appAId = "app-mon-a";
  const appBId = "app-mon-b";
  await db.insert(yudisiumApplications).values([
    { id: appAId, studentId: studentAId, periodId: activePeriodId },
    {
      id: appBId,
      studentId: studentBId,
      periodId: oldPeriodId,
      completedAt: new Date("2026-06-15T10:00:00.000Z"),
    },
  ]);

  // App A: 1 approved, 1 rejected, 4 pending (shows independent decisions without waiting)
  await db.insert(applicationUnitReviews).values([
    {
      id: "rev-a-perpus",
      applicationId: appAId,
      unit: "perpustakaan",
      status: "disetujui",
      reviewerName: "Staf Perpus",
      decidedAt: new Date("2026-12-10T08:00:00.000Z"),
    },
    {
      id: "rev-a-keuangan",
      applicationId: appAId,
      unit: "keuangan",
      status: "ditolak",
      note: "Bukti UKT buram",
      reviewerName: "Staf Keuangan",
      decidedAt: new Date("2026-12-10T09:00:00.000Z"),
    },
  ]);

  // App B: all 6 units approved -> lengkap
  await db.insert(applicationUnitReviews).values(
    VERIFIER_UNITS.map((unit) => ({
      id: `rev-b-${unit}`,
      applicationId: appBId,
      unit,
      status: "disetujui" as const,
      reviewerName: `Staf ${unit}`,
      decidedAt: new Date("2026-06-15T09:00:00.000Z"),
    }))
  );

  const admin = accounts.admin.session;

  // Search by name & NIM
  const byName = await list(200, admin, "?q=aulia");
  assert.equal(byName.data.applications.length, 1);
  assert.equal(byName.data.applications[0].id, appAId);
  assert.equal(byName.data.applications[0].overallStatus, "ditolak");
  assert.equal(byName.data.applications[0].approvedCount, 1);
  assert.equal(byName.data.applications[0].rejectedCount, 1);
  assert.equal(byName.data.applications[0].pendingCount, 4);

  const byNim = await list(200, admin, "?q=3022310088");
  assert.equal(byNim.data.applications.length, 1);
  assert.equal(byNim.data.applications[0].id, appBId);
  assert.equal(byNim.data.applications[0].overallStatus, "lengkap");
  assert.equal(byNim.data.applications[0].approvedCount, 6);

  // Filters by period, studyProgramCode, and status
  const byPeriod = await list(200, admin, `?periodId=${activePeriodId}`);
  assert.equal(byPeriod.data.applications.length, 1);
  assert.equal(byPeriod.data.applications[0].id, appAId);

  const byProdi = await list(200, admin, "?studyProgramCode=SI");
  assert.equal(byProdi.data.applications.length, 1);
  assert.equal(byProdi.data.applications[0].id, appBId);

  const byStatusComplete = await list(200, admin, "?status=lengkap");
  assert.equal(byStatusComplete.data.applications.length, 1);
  assert.equal(byStatusComplete.data.applications[0].id, appBId);

  // Every column sorts both ways. Aulia: Informatika, Gasal, 1 approval. Bima: Sistem Informasi, Genap, complete.
  await db.update(yudisiumApplications).set({ submittedAt: new Date("2026-01-01T00:00:00.000Z") }).where(eq(yudisiumApplications.id, appAId));
  for (const sort of ["studentName", "studyProgramCode", "periodName", "progress", "overallStatus", "submittedAt"]) {
    for (const direction of ["asc", "desc"]) {
      const { data } = await list(200, admin, `?sort=${sort}&direction=${direction}`);
      const order = data.applications.map((row: { id: string }) => row.id).filter((id: string) => id === appAId || id === appBId);
      assert.deepEqual(order, direction === "asc" ? [appAId, appBId] : [appBId, appAId], `${sort} ${direction}`);
    }
  }
  await list(422, admin, "?sort=nim");
  await list(422, admin, "?direction=up");

  const pagingPeriodId = "test-application-pagination";
  const pagingIds = Array.from({ length: 22 }, (_, index) =>
    `pagination-app-${String(index).padStart(2, "0")}`);
  const pagingStudentIds = pagingIds.map((id) => `${id}-student`);
  try {
    await db.insert(yudisiumPeriods).values({ id: pagingPeriodId, code: "APP-PAGING", name: "Pagination fixture" });
    await db.insert(users).values(pagingStudentIds.map((id) => ({ id, name: id, email: `${id}@example.test` })));
    const timestamp = new Date("2026-01-01T00:00:00.000Z");
    await db.insert(yudisiumApplications).values(pagingIds.map((id, index) => ({
      id, studentId: pagingStudentIds[index], periodId: pagingPeriodId, submittedAt: timestamp, updatedAt: timestamp,
    })));
    await db.insert(applicationUnitReviews).values({
      id: "pagination-app-rejected", applicationId: pagingIds[21], unit: "akademik", status: "ditolak",
    });

    const query = `?periodId=${pagingPeriodId}&status=menunggu`;
    const firstPage = (await list(200, admin, query)).data;
    const lastPage = (await list(200, admin, `${query}&page=99`)).data;
    assert.equal(firstPage.total, 21);
    assert.deepEqual(firstPage.applications.map((row: { id: string }) => row.id), pagingIds.slice(1, 21).reverse());
    assert.equal(lastPage.page, 2);
    assert.deepEqual(lastPage.applications.map((row: { id: string }) => row.id), [pagingIds[0]]);
    const ascending = `${query}&sort=studentName&direction=asc`;
    const sortedIds = [...(await list(200, admin, ascending)).data.applications, ...(await list(200, admin, `${ascending}&page=2`)).data.applications]
      .map((row: { id: string }) => row.id);
    assert.deepEqual(sortedIds, pagingIds.slice(0, 21));
    const empty = (await list(200, admin, `?periodId=${pagingPeriodId}&status=lengkap&page=99`)).data;
    assert.equal(empty.total, 0);
    assert.equal(empty.page, 1);
    assert.deepEqual(empty.applications, []);
  } finally {
    await db.delete(yudisiumApplications).where(inArray(yudisiumApplications.id, pagingIds));
    await db.delete(users).where(inArray(users.id, pagingStudentIds));
    await db.delete(yudisiumPeriods).where(eq(yudisiumPeriods.id, pagingPeriodId));
  }

  // Invalid studyProgramCode -> 422
  await list(422, admin, "?studyProgramCode=INVALID");

  // Detail returns all 6 units and RBAC permissions; missing -> 404
  await detail(404, admin, "nonexistent-app-id");
  const detailA = await detail(200, admin, appAId);
  assert.equal(detailA.data.units.length, 6);
  assert.equal(detailA.data.permissions.canReadSummary, true);
  const perpus = detailA.data.units.find((u: { unit: string }) => u.unit === "perpustakaan");
  const keuangan = detailA.data.units.find((u: { unit: string }) => u.unit === "keuangan");
  assert.equal(perpus.status, "disetujui");
  assert.equal(keuangan.status, "ditolak");
  assert.equal(keuangan.note, "Bukti UKT buram");

  // Resubmit rejected unit (keuangan) -> only keuangan returns to menunggu; perpus stays disetujui
  await db
    .update(applicationUnitReviews)
    .set({
      status: "menunggu",
      note: null,
      reviewerName: null,
      decidedAt: null,
      resubmittedAt: new Date("2026-12-11T08:00:00.000Z"),
      revisionCount: 1,
    })
    .where(
      and(
        eq(applicationUnitReviews.applicationId, appAId),
        eq(applicationUnitReviews.unit, "keuangan")
      )
    );

  const afterResubmit = await detail(200, admin, appAId);
  assert.equal(afterResubmit.data.overallStatus, "menunggu");
  assert.equal(afterResubmit.data.approvedCount, 1);
  assert.equal(afterResubmit.data.rejectedCount, 0);
  assert.equal(afterResubmit.data.pendingCount, 5);
  assert.equal(
    afterResubmit.data.units.find((u: { unit: string }) => u.unit === "perpustakaan").status,
    "disetujui"
  );
  assert.equal(
    afterResubmit.data.units.find((u: { unit: string }) => u.unit === "keuangan").status,
    "menunggu"
  );

  // Issue #129: Verification decision history (append-only, chronological, unit filter, decision authority)
  await history(422, admin, { applicationId: "   " });
  await history(422, admin, { applicationId: appAId, unit: "invalid-unit" });
  await history(404, admin, { applicationId: "nonexistent-app-id" });

  const studentCId = "hist-student-if";
  const verifPerpusId = "hist-verif-perpus";
  const verifKeuId = "hist-verif-keu";
  const verifKaprodiIfId = "hist-verif-kaprodi-if";
  const verifKaprodiSiId = "hist-verif-kaprodi-si";

  await db.insert(users).values([
    {
      id: studentCId,
      name: "Citra Lestari",
      email: "citra.lestari@example.test",
      role: "mahasiswa",
      emailVerified: true,
      nim: "3012310077",
      studyProgramCode: "IF",
    },
    {
      id: verifPerpusId,
      name: "Staf Perpustakaan Riwayat",
      email: "perpus.hist@example.test",
      role: "verifikator",
      verifierUnit: "perpustakaan",
      emailVerified: true,
    },
    {
      id: verifKeuId,
      name: "Staf Keuangan Riwayat",
      email: "keuangan.hist@example.test",
      role: "verifikator",
      verifierUnit: "keuangan",
      emailVerified: true,
    },
    {
      id: verifKaprodiIfId,
      name: "Kaprodi IF Riwayat",
      email: "kaprodi.if@example.test",
      role: "verifikator",
      verifierUnit: "kaprodi",
      verifierStudyProgramCode: "IF",
      emailVerified: true,
    },
    {
      id: verifKaprodiSiId,
      name: "Kaprodi SI Riwayat",
      email: "kaprodi.si@example.test",
      role: "verifikator",
      verifierUnit: "kaprodi",
      verifierStudyProgramCode: "SI",
      emailVerified: true,
    },
  ]);

  const appCId = "app-hist-c";
  await db.insert(yudisiumApplications).values({
    id: appCId,
    studentId: studentCId,
    periodId: activePeriodId,
  });

  const emptyHistory = await history(200, admin, { applicationId: appCId });
  assert.equal(emptyHistory.data.applicationId, appCId);
  assert.equal(emptyHistory.data.unit, null);
  assert.deepEqual(emptyHistory.data.events, []);

  // AC 4: Only active Verifikator assigned to the unit (and matching studyProgram for Kaprodi) may decide
  await assert.rejects(
    () =>
      recordVerifierDecision(db, {
        applicationId: appCId,
        unit: "keuangan",
        verifierId: accounts.admin.data.id,
        decision: "disetujui",
      }),
    (error: unknown) => (error as { code?: string }).code === "FORBIDDEN"
  );
  await assert.rejects(
    () =>
      recordVerifierDecision(db, {
        applicationId: appCId,
        unit: "keuangan",
        verifierId: verifPerpusId,
        decision: "disetujui",
      }),
    (error: unknown) => (error as { code?: string }).code === "FORBIDDEN"
  );
  await assert.rejects(
    () =>
      recordVerifierDecision(db, {
        applicationId: appCId,
        unit: "kaprodi",
        verifierId: verifKaprodiSiId,
        decision: "disetujui",
      }),
    (error: unknown) => (error as { code?: string }).code === "FORBIDDEN"
  );

  // AC 1: Rejection requires non-empty reason
  await assert.rejects(
    () =>
      recordVerifierDecision(db, {
        applicationId: appCId,
        unit: "keuangan",
        verifierId: verifKeuId,
        decision: "ditolak",
        reason: "   ",
      }),
    (error: unknown) => (error as { code?: string }).code === "VALIDATION_ERROR"
  );

  // Record chronological decisions across units
  await recordVerifierDecision(db, {
    applicationId: appCId,
    unit: "kaprodi",
    verifierId: verifKaprodiIfId,
    decision: "disetujui",
    decidedAt: new Date("2026-12-10T08:00:00.000Z"),
  });
  await recordVerifierDecision(db, {
    applicationId: appCId,
    unit: "keuangan",
    verifierId: verifKeuId,
    decision: "ditolak",
    reason: "Bukti pelunasan UKT belum jelas",
    decidedAt: new Date("2026-12-10T09:00:00.000Z"),
  });
  await recordVerifierDecision(db, {
    applicationId: appCId,
    unit: "perpustakaan",
    verifierId: verifPerpusId,
    decision: "disetujui",
    decidedAt: new Date("2026-12-10T09:30:00.000Z"),
  });

  // AC 3: Resubmitting an already-approved unit is rejected; resubmitting rejected unit appends history
  await assert.rejects(
    () =>
      recordStudentResubmission(db, {
        applicationId: appCId,
        unit: "perpustakaan",
        studentId: studentCId,
      }),
    (error: unknown) => (error as { code?: string }).code === "VALIDATION_ERROR"
  );

  await recordStudentResubmission(db, {
    applicationId: appCId,
    unit: "keuangan",
    studentId: studentCId,
    note: "Unggah ulang bukti UKT terbaru",
    resubmittedAt: new Date("2026-12-11T08:00:00.000Z"),
  });

  const detailCAfterResubmit = await detail(200, admin, appCId);
  assert.equal(
    detailCAfterResubmit.data.units.find((u: { unit: string }) => u.unit === "keuangan").status,
    "menunggu"
  );
  assert.equal(
    detailCAfterResubmit.data.units.find((u: { unit: string }) => u.unit === "kaprodi").status,
    "disetujui"
  );

  // Subsequent decision on keuangan appends a new event without overwriting prior rejection
  await recordVerifierDecision(db, {
    applicationId: appCId,
    unit: "keuangan",
    verifierId: verifKeuId,
    decision: "disetujui",
    decidedAt: new Date("2026-12-12T10:00:00.000Z"),
  });

  // AC 2: Admin reads full chronological history and filters by unit
  const allHistory = await history(200, admin, { applicationId: appCId });
  assert.equal(allHistory.data.unit, null);
  assert.equal(allHistory.data.events.length, 5);
  assert.deepEqual(
    allHistory.data.events.map((event: { unit: string; eventType: string }) => `${event.unit}:${event.eventType}`),
    [
      "kaprodi:approved",
      "keuangan:rejected",
      "perpustakaan:approved",
      "keuangan:resubmitted",
      "keuangan:approved",
    ]
  );
  assert.equal(allHistory.data.events[0].actorName, "Kaprodi IF Riwayat");
  assert.equal(allHistory.data.events[0].actorEmail, "kaprodi.if@example.test");
  assert.equal(allHistory.data.events[1].reason, "Bukti pelunasan UKT belum jelas");
  assert.equal(allHistory.data.events[3].actorRole, "mahasiswa");
  assert.equal(allHistory.data.events[3].actorName, "Citra Lestari");

  const keuanganHistory = await history(200, admin, {
    applicationId: appCId,
    unit: "keuangan",
  });
  assert.equal(keuanganHistory.data.unit, "keuangan");
  assert.deepEqual(
    keuanganHistory.data.events.map((event: { eventType: string }) => event.eventType),
    ["rejected", "resubmitted", "approved"]
  );
  assert.equal(keuanganHistory.data.events[0].reason, "Bukti pelunasan UKT belum jelas");
  assert.equal(keuanganHistory.data.events[1].reason, "Unggah ulang bukti UKT terbaru");
  assert.equal(keuanganHistory.data.events[2].reason, null);

  const emptyUnitHistory = await history(200, admin, {
    applicationId: appCId,
    unit: "laboratorium",
  });
  assert.equal(emptyUnitHistory.data.unit, "laboratorium");
  assert.deepEqual(emptyUnitHistory.data.events, []);
}
