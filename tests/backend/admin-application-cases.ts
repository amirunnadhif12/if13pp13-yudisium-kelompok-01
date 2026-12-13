import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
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

  // RBAC: unauthenticated -> 401, mahasiswa & verifikator -> 403
  await list(401);
  await list(403, accounts.student.session);
  await list(403, accounts.verifier.session);
  await detail(401, undefined, "missing-app");
  await detail(403, accounts.student.session, "missing-app");
  await detail(403, accounts.verifier.session, "missing-app");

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
}
