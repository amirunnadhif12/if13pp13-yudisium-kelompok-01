import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  ADMIN_APPLICATIONS_PAGE_SIZE,
  ADMIN_APPLICATION_SEARCH_MAX_LENGTH,
  APPLICATION_OVERALL_STATUSES,
  deriveApplicationProgress,
  normalizeUnitReviews,
  type AdminApplicationDetail,
  type AdminApplicationHistoryResponse,
  type AdminApplicationListItem,
  type AdminApplicationPage,
  type AdminPeriodOption,
  type UnitReviewState,
} from "../../lib/admin-applications";
import { isStudyProgramCode } from "../../lib/study-programs";
import type { Database } from "../db";
import {
  applicationUnitReviews,
  users,
  yudisiumApplications,
  yudisiumPeriods,
} from "../db/schema";
import { isYudisiumPeriodOpen } from "../yudisium/period-status";
import { listVerificationEvents } from "../yudisium/verification-history";
import { endpoint, HttpError, ok } from "./http";
import { canMonitorApplicants, verifierUnits } from "./policy";
import { requireSession } from "./require-session";
import type { SessionService } from "./session";

export const adminApplicationQuery = z.object({
  q: z
    .string()
    .trim()
    .max(ADMIN_APPLICATION_SEARCH_MAX_LENGTH)
    .refine((value) => !value.includes("\u0000"))
    .describe("Cari pengajuan berdasarkan nama atau NIM mahasiswa (mengabaikan kapitalisasi).")
    .optional(),
  periodId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe("Filter berdasarkan ID periode yudisium.")
    .optional(),
  studyProgramCode: z
    .string()
    .trim()
    .refine(isStudyProgramCode, "Kode Program Studi tidak terdaftar.")
    .describe("Filter berdasarkan kode Program Studi resmi.")
    .optional(),
  status: z
    .enum(APPLICATION_OVERALL_STATUSES)
    .describe("Filter berdasarkan status pengajuan keseluruhan (menunggu, ditolak, lengkap).")
    .optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});

export const adminApplicationDetailQuery = z.object({
  applicationId: z.string().trim().min(1).max(128),
});

export const adminApplicationHistoryQuery = z.object({
  applicationId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe("ID pengajuan yudisium."),
  unit: z
    .enum(verifierUnits)
    .describe("Filter riwayat keputusan berdasarkan unit verifikator tertentu.")
    .optional(),
});

function escapeLike(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

function parseQuery<T>(request: Request, schema: z.ZodType<T>): T {
  const url = new URL(request.url);
  const raw: Record<string, string> = {};
  for (const [key, value] of url.searchParams.entries()) {
    if (value.trim() !== "") {
      raw[key] = value;
    }
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(
      "VALIDATION_ERROR",
      parsed.error.issues.map((issue) => ({
        field: issue.path.join(".") || "$",
        message: issue.message || "Parameter query tidak valid.",
      }))
    );
  }
  return parsed.data;
}

function toUnitReviewState(
  row: typeof applicationUnitReviews.$inferSelect
): UnitReviewState {
  return {
    unit: row.unit,
    status: row.status,
    note: row.note,
    reviewerName: row.reviewerName,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    resubmittedAt: row.resubmittedAt ? row.resubmittedAt.toISOString() : null,
    revisionCount: row.revisionCount,
  };
}

export function createAdminApplicationRoutes(
  db: Database,
  auth: SessionService
) {
  return {
    adminApplications: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      if (!canMonitorApplicants(principal)) {
        throw new HttpError("FORBIDDEN");
      }

      const query = parseQuery(request, adminApplicationQuery);

      const conditions = [eq(users.role, "mahasiswa")];
      if (query.periodId) {
        conditions.push(eq(yudisiumApplications.periodId, query.periodId));
      }
      if (query.studyProgramCode) {
        conditions.push(eq(users.studyProgramCode, query.studyProgramCode));
      }
      if (query.q) {
        const pattern = `%${escapeLike(query.q)}%`;
        const searchCondition = or(
          ilike(users.name, pattern),
          ilike(sql`coalesce(${users.nim}, '')`, pattern)
        );
        if (searchCondition) conditions.push(searchCondition);
      }

      const [periodRows, appRows] = await Promise.all([
        db
          .select({
            id: yudisiumPeriods.id,
            code: yudisiumPeriods.code,
            name: yudisiumPeriods.name,
            isActive: isYudisiumPeriodOpen,
          })
          .from(yudisiumPeriods)
          .orderBy(
            desc(isYudisiumPeriodOpen),
            desc(yudisiumPeriods.startsAt),
            desc(yudisiumPeriods.createdAt)
          ),
        db
          .select({
            id: yudisiumApplications.id,
            studentId: yudisiumApplications.studentId,
            studentName: users.name,
            nim: users.nim,
            studyProgramCode: users.studyProgramCode,
            periodId: yudisiumApplications.periodId,
            periodCode: yudisiumPeriods.code,
            periodName: yudisiumPeriods.name,
            submittedAt: yudisiumApplications.submittedAt,
            completedAt: yudisiumApplications.completedAt,
            updatedAt: yudisiumApplications.updatedAt,
          })
          .from(yudisiumApplications)
          .innerJoin(users, eq(users.id, yudisiumApplications.studentId))
          .innerJoin(
            yudisiumPeriods,
            eq(yudisiumPeriods.id, yudisiumApplications.periodId)
          )
          .where(and(...conditions))
          .orderBy(
            desc(yudisiumApplications.submittedAt),
            desc(yudisiumApplications.updatedAt)
          ),
      ]);

      const periods: AdminPeriodOption[] = periodRows;

      const applicationIds = appRows.map((row) => row.id);
      const reviewRows =
        applicationIds.length > 0
          ? await db
              .select({
                applicationId: applicationUnitReviews.applicationId,
                unit: applicationUnitReviews.unit,
                status: applicationUnitReviews.status,
              })
              .from(applicationUnitReviews)
              .where(inArray(applicationUnitReviews.applicationId, applicationIds))
          : [];

      const reviewsByApp = new Map<
        string,
        Array<{ unit: (typeof reviewRows)[number]["unit"]; status: (typeof reviewRows)[number]["status"] }>
      >();
      for (const review of reviewRows) {
        const list = reviewsByApp.get(review.applicationId) ?? [];
        list.push({ unit: review.unit, status: review.status });
        reviewsByApp.set(review.applicationId, list);
      }

      const allItems: AdminApplicationListItem[] = appRows.map((row) => {
        const progress = deriveApplicationProgress(
          reviewsByApp.get(row.id) ?? []
        );
        return {
          id: row.id,
          studentId: row.studentId,
          studentName: row.studentName,
          nim: row.nim ?? "-",
          studyProgramCode: row.studyProgramCode ?? "-",
          periodId: row.periodId,
          periodCode: row.periodCode,
          periodName: row.periodName,
          submittedAt: row.submittedAt.toISOString(),
          completedAt: row.completedAt ? row.completedAt.toISOString() : null,
          updatedAt: row.updatedAt.toISOString(),
          ...progress,
        };
      });

      const filtered = query.status
        ? allItems.filter((item) => item.overallStatus === query.status)
        : allItems;

      const total = filtered.length;
      const totalPages = Math.max(
        1,
        Math.ceil(total / ADMIN_APPLICATIONS_PAGE_SIZE)
      );
      const page = Math.min(query.page, totalPages);
      const start = (page - 1) * ADMIN_APPLICATIONS_PAGE_SIZE;
      const applications = filtered.slice(
        start,
        start + ADMIN_APPLICATIONS_PAGE_SIZE
      );

      const response: AdminApplicationPage = {
        applications,
        periods,
        page,
        total,
        totalPages,
      };
      return ok(response);
    }),

    adminApplicationDetail: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      if (!canMonitorApplicants(principal)) {
        throw new HttpError("FORBIDDEN");
      }

      const query = parseQuery(request, adminApplicationDetailQuery);

      const [row] = await db
        .select({
          id: yudisiumApplications.id,
          studentId: yudisiumApplications.studentId,
          studentName: users.name,
          studentEmail: users.email,
          nim: users.nim,
          studyProgramCode: users.studyProgramCode,
          periodId: yudisiumApplications.periodId,
          periodCode: yudisiumPeriods.code,
          periodName: yudisiumPeriods.name,
          submittedAt: yudisiumApplications.submittedAt,
          completedAt: yudisiumApplications.completedAt,
          updatedAt: yudisiumApplications.updatedAt,
        })
        .from(yudisiumApplications)
        .innerJoin(users, eq(users.id, yudisiumApplications.studentId))
        .innerJoin(
          yudisiumPeriods,
          eq(yudisiumPeriods.id, yudisiumApplications.periodId)
        )
        .where(eq(yudisiumApplications.id, query.applicationId));

      if (!row) {
        throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
      }

      const unitRows = await db
        .select()
        .from(applicationUnitReviews)
        .where(eq(applicationUnitReviews.applicationId, row.id));

      const units = normalizeUnitReviews(unitRows.map(toUnitReviewState));
      const progress = deriveApplicationProgress(units);

      const detail: AdminApplicationDetail = {
        id: row.id,
        studentId: row.studentId,
        studentName: row.studentName,
        studentEmail: row.studentEmail,
        nim: row.nim ?? "-",
        studyProgramCode: row.studyProgramCode ?? "-",
        periodId: row.periodId,
        periodCode: row.periodCode,
        periodName: row.periodName,
        submittedAt: row.submittedAt.toISOString(),
        completedAt: row.completedAt ? row.completedAt.toISOString() : null,
        updatedAt: row.updatedAt.toISOString(),
        ...progress,
        units,
        permissions: {
          canReadSummary: true,
          canReadDocuments: principal.role === "admin",
          canDecide: principal.role === "admin",
        },
      };

      return ok(detail);
    }),

    adminApplicationHistory: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      if (!canMonitorApplicants(principal)) {
        throw new HttpError("FORBIDDEN");
      }

      const query = parseQuery(request, adminApplicationHistoryQuery);

      const [application] = await db
        .select({ id: yudisiumApplications.id })
        .from(yudisiumApplications)
        .where(eq(yudisiumApplications.id, query.applicationId));

      if (!application) {
        throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
      }

      const events = await listVerificationEvents(
        db,
        application.id,
        query.unit
      );

      const response: AdminApplicationHistoryResponse = {
        applicationId: application.id,
        unit: query.unit ?? null,
        events,
      };
      return ok(response);
    }),
  };
}
