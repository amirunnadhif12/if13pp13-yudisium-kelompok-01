import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  ADMIN_APPLICATIONS_PAGE_SIZE,
  ADMIN_APPLICATION_SEARCH_MAX_LENGTH,
  ADMIN_APPLICATION_STATUS_FILTERS,
  STOP_APPLICATIONS_MAX,
  STOP_REASON_MAX,
  deriveApplicationProgress,
  normalizeUnitReviews,
  type AdminApplicationDetail,
  type AdminApplicationHistoryResponse,
  type AdminApplicationListItem,
  type AdminApplicationPage,
  type ApplicationProgressSummary,
  type StopApplicationsResult,
  type UnitReviewState,
} from "../../lib/admin-applications";
import { userAvatarUrl } from "../../lib/account-settings";
import { isStudyProgramCode, STUDY_PROGRAM_NAMES } from "../../lib/study-programs";
import { ADMIN_APPLICATION_SORT_FIELDS, SORT_DIRECTIONS } from "../../lib/table-sort";
import type { Database } from "../db";
import {
  applicationUnitReviews,
  applicationVerificationEvents,
  userProfiles,
  users,
  yudisiumApplications,
  yudisiumPeriods,
} from "../db/schema";
import { stuckApplicationIds } from "../yudisium/application-state";
import { isYudisiumPeriodOpen } from "../yudisium/period-status";
import { scheduleStatusEmails, type ResultEmailDelivery } from "../yudisium/result-email";
import { findOtherActiveApplication, reactivateApplication, stopApplication } from "../yudisium/stop-application";
import { listVerificationEvents } from "../yudisium/verification-history";
import type { AuthConfig } from "./config";
import { audit, endpoint, HttpError, ok, readInput } from "./http";
import { canMonitorApplicants, verifierUnits, type AuthUser } from "./policy";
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
    .enum(ADMIN_APPLICATION_STATUS_FILTERS)
    .describe("Filter berdasarkan status keseluruhan. macet berarti ada unit yang menolak dan periodenya tidak terbuka.")
    .optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  sort: z.enum(ADMIN_APPLICATION_SORT_FIELDS).default("submittedAt"),
  direction: z.enum(SORT_DIRECTIONS).default("desc"),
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

const applicationVersion = z.strictObject({
  applicationId: z.string().trim().min(1).max(128),
  expectedUpdatedAt: z.iso.datetime().describe("Nilai updatedAt yang terakhir dilihat Admin."),
});

export const stopApplicationsInput = z.strictObject({
  applications: z
    .array(applicationVersion)
    .min(1)
    .max(STOP_APPLICATIONS_MAX)
    .refine((items) => new Set(items.map(({ applicationId }) => applicationId)).size === items.length)
    .describe("Setiap pengajuan hanya boleh muncul satu kali."),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(STOP_REASON_MAX)
    .refine((value) => !value.includes("\u0000"))
    .describe("Dibaca Admin dan mahasiswa."),
});

export const reactivateApplicationInput = applicationVersion;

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

// Sorted by the name on screen. A code without a name is shown as is.
const studyProgramName = sql`lower(case ${users.studyProgramCode} ${sql.join(
  Object.entries(STUDY_PROGRAM_NAMES).map(([code, name]) => sql`when ${code} then ${name}`), sql` `,
)} else ${users.studyProgramCode} end)`;
// Read from the "scoped" and "progress" steps of the list query.
const listStatus = sql`case when scoped.stopped_at is not null then 'dihentikan' else coalesce(progress.status, 'menunggu') end`;
const sortKeys = {
  studentName: sql`scoped.student_name`,
  studyProgramCode: sql`scoped.study_program`,
  periodName: sql`scoped.period_name`,
  submittedAt: sql`scoped.submitted_at`,
  // More approvals first, then fewer rejections.
  progress: sql`coalesce(progress.approved * 10 - progress.rejected, 0)`,
  overallStatus: sql`array_position(array['menunggu', 'ditolak', 'lengkap', 'dihentikan'], ${listStatus})`,
};

type ApplicationPageRow = Omit<AdminApplicationListItem, keyof ApplicationProgressSummary | "nim" | "studyProgramCode"> & {
  nim: string | null;
  studyProgramCode: string | null;
  reviews: Pick<UnitReviewState, "unit" | "status">[];
};

export function createAdminApplicationRoutes(
  db: Database,
  config: AuthConfig,
  auth: SessionService,
  resultDelivery?: ResultEmailDelivery
) {
  async function readStop(applicationId: string): Promise<AdminApplicationDetail["stop"]> {
    const [event] = await db
      .select({
        at: applicationVerificationEvents.createdAt,
        reason: applicationVerificationEvents.reason,
        actorName: applicationVerificationEvents.actorName,
        actorRole: applicationVerificationEvents.actorRole,
      })
      .from(applicationVerificationEvents)
      .where(and(eq(applicationVerificationEvents.applicationId, applicationId), eq(applicationVerificationEvents.eventType, "stopped")))
      .orderBy(desc(applicationVerificationEvents.createdAt), desc(applicationVerificationEvents.id))
      .limit(1);
    if (!event) return null;
    return {
      at: event.at.toISOString(),
      reason: event.reason ?? "",
      actorName: event.actorName,
      actorRole: event.actorRole === "mahasiswa" ? "mahasiswa" : "admin",
    };
  }

  async function readDetail(applicationId: string, principal: AuthUser): Promise<AdminApplicationDetail> {
    const rows = await db
      .select({
        id: yudisiumApplications.id,
        studentId: yudisiumApplications.studentId,
        studentName: users.name,
        studentEmail: users.email,
        avatarUpdatedAt: userProfiles.avatarUpdatedAt,
        nim: users.nim,
        studyProgramCode: users.studyProgramCode,
        periodId: yudisiumApplications.periodId,
        periodCode: yudisiumPeriods.code,
        periodName: yudisiumPeriods.name,
        submittedAt: yudisiumApplications.submittedAt,
        completedAt: yudisiumApplications.completedAt,
        stoppedAt: yudisiumApplications.stoppedAt,
        updatedAt: yudisiumApplications.updatedAt,
        review: applicationUnitReviews,
      })
      .from(yudisiumApplications)
      .innerJoin(users, eq(users.id, yudisiumApplications.studentId))
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .innerJoin(
        yudisiumPeriods,
        eq(yudisiumPeriods.id, yudisiumApplications.periodId)
      )
      .leftJoin(applicationUnitReviews, eq(applicationUnitReviews.applicationId, yudisiumApplications.id))
      .where(eq(yudisiumApplications.id, applicationId));

    const [row] = rows;
    if (!row) {
      throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
    }

    const units = normalizeUnitReviews(rows.flatMap(({ review }) => review ? [toUnitReviewState(review)] : []));
    const progress = deriveApplicationProgress(units, row.stoppedAt);
    const [stop, otherActive] = row.stoppedAt
      ? await Promise.all([readStop(row.id), findOtherActiveApplication(db, row.studentId, row.id)])
      : [null, null];

    return {
      id: row.id,
      studentId: row.studentId,
      studentName: row.studentName,
      studentEmail: row.studentEmail,
      studentAvatarUrl: userAvatarUrl(row.studentId, row.avatarUpdatedAt),
      nim: row.nim ?? "-",
      studyProgramCode: row.studyProgramCode ?? "-",
      periodId: row.periodId,
      periodCode: row.periodCode,
      periodName: row.periodName,
      submittedAt: row.submittedAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      stoppedAt: row.stoppedAt ? row.stoppedAt.toISOString() : null,
      updatedAt: row.updatedAt.toISOString(),
      ...progress,
      units,
      stop,
      otherActive,
      permissions: {
        canReadSummary: true,
        canReadDocuments: principal.role === "admin",
        canDecide: principal.role === "admin",
      },
    };
  }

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

      // "macet" is a condition of its own, next to the status shown in the list.
      const status = query.status === "macet" ? undefined : query.status;
      if (query.status === "macet") conditions.push(inArray(yudisiumApplications.id, stuckApplicationIds));

      const size = ADMIN_APPLICATIONS_PAGE_SIZE;
      const direction = query.direction === "desc" ? sql`desc` : sql`asc`;
      const order = (step: string) => {
        const from = sql.identifier(step);
        return sql`${from}.sort_key ${direction} nulls last, ${from}.submitted_at desc, ${from}.updated_at desc, ${from}.id desc`;
      };
      const progress = status || query.sort === "progress" || query.sort === "overallStatus" ? sql`
        left join (
          select application_id,
            count(*) filter (where status = 'disetujui') as approved,
            count(*) filter (where status = 'ditolak') as rejected,
            case
              when count(*) filter (where status = 'disetujui') = ${verifierUnits.length} then 'lengkap'
              when bool_or(status = 'ditolak') then 'ditolak'
              else 'menunggu'
            end as status
          from ${applicationUnitReviews} join scoped on scoped.id = application_id
          group by application_id
        ) progress on progress.application_id = scoped.id
      ` : sql``;
      const statusFilter = status ? sql`where ${listStatus} = ${status}` : sql``;

      const [periods, { rows: [summary] }] = await Promise.all([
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
        db.execute<{ total: number; page: number; totalPages: number; applications: ApplicationPageRow[] }>(sql`
          with scoped as (
            select ${yudisiumApplications.id}, ${yudisiumApplications.submittedAt}, ${yudisiumApplications.updatedAt}, ${yudisiumApplications.stoppedAt},
              lower(${users.name}) as student_name, ${studyProgramName} as study_program, lower(${yudisiumPeriods.name}) as period_name
            from ${yudisiumApplications} join ${users} on ${users.id} = ${yudisiumApplications.studentId}
              join ${yudisiumPeriods} on ${yudisiumPeriods.id} = ${yudisiumApplications.periodId}
            where ${and(...conditions)}
          ), matched as (
            select scoped.*, ${sortKeys[query.sort]} as sort_key from scoped ${progress} ${statusFilter}
          ), totals as (
            select count(*)::integer as total, greatest(1, ceil(count(*)::numeric / ${size}))::integer as total_pages
            from matched
          ), paging as (
            select total, total_pages, least(${query.page}::integer, total_pages) as page from totals
          ), selected as (
            select id, sort_key, submitted_at, updated_at from matched
            order by ${order("matched")}
            limit ${size} offset (select (page - 1) * ${size} from paging)
          ), page_reviews as (
            select application_id, jsonb_agg(jsonb_build_object('unit', unit, 'status', status)) as reviews
            from ${applicationUnitReviews} join selected on selected.id = application_id
            group by application_id
          )
          select total, page, total_pages as "totalPages",
            coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', ${yudisiumApplications.id}, 'studentId', ${users.id}, 'studentName', ${users.name},
                'nim', ${users.nim}, 'studyProgramCode', ${users.studyProgramCode},
                'periodId', ${yudisiumPeriods.id}, 'periodCode', ${yudisiumPeriods.code}, 'periodName', ${yudisiumPeriods.name},
                'submittedAt', ${yudisiumApplications.submittedAt}, 'completedAt', ${yudisiumApplications.completedAt},
                'stoppedAt', ${yudisiumApplications.stoppedAt}, 'updatedAt', ${yudisiumApplications.updatedAt}, 'reviews', coalesce(page_reviews.reviews, '[]'::jsonb)
              ) order by ${order("selected")})
              from selected
              join ${yudisiumApplications} on ${yudisiumApplications.id} = selected.id
              join ${users} on ${users.id} = ${yudisiumApplications.studentId}
              join ${yudisiumPeriods} on ${yudisiumPeriods.id} = ${yudisiumApplications.periodId}
              left join page_reviews on page_reviews.application_id = selected.id
            ), '[]'::jsonb) as applications
          from paging
        `),
      ]);

      const response: AdminApplicationPage = {
        ...summary,
        periods,
        applications: summary.applications.map(({ reviews, ...row }) => ({
          ...row,
          nim: row.nim ?? "-",
          studyProgramCode: row.studyProgramCode ?? "-",
          submittedAt: new Date(row.submittedAt).toISOString(),
          completedAt: row.completedAt ? new Date(row.completedAt).toISOString() : null,
          stoppedAt: row.stoppedAt ? new Date(row.stoppedAt).toISOString() : null,
          updatedAt: new Date(row.updatedAt).toISOString(),
          ...deriveApplicationProgress(reviews, row.stoppedAt),
        })),
      };
      return ok(response);
    }),

    adminApplicationDetail: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      if (!canMonitorApplicants(principal)) {
        throw new HttpError("FORBIDDEN");
      }

      const query = parseQuery(request, adminApplicationDetailQuery);

      return ok(await readDetail(query.applicationId, principal));
    }),

    stopAdminApplications: endpoint(async (request, id) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      const input = await readInput(request, config.origin, stopApplicationsInput);

      const result: StopApplicationsResult = { stopped: [], skipped: [] };
      // One transaction each, so a change in one application does not undo the others.
      try {
        for (const application of input.applications) {
          const { applicationId } = application;
          const outcome = await stopApplication(db, { ...application, reason: input.reason, actor: { ...principal, role: "admin" } });
          if (outcome === "stopped") result.stopped.push(applicationId);
          else result.skipped.push({ applicationId, reason: outcome });
        }
      } finally {
        // Also when a later one failed: trying again finds these stopped already and would tell nobody.
        if (result.stopped.length > 0) audit("APPLICATIONS_STOPPED", id, principal.id);
        scheduleStatusEmails(db, resultDelivery, config.origin, id, { kind: "stopped", reason: input.reason }, result.stopped);
      }
      return ok(result);
    }),

    reactivateAdminApplication: endpoint(async (request, id) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      const input = await readInput(request, config.origin, reactivateApplicationInput);
      const changed = await reactivateApplication(db, { ...input, actor: { ...principal, role: "admin" } });
      if (changed) {
        audit("APPLICATION_REACTIVATED", id, principal.id);
        scheduleStatusEmails(db, resultDelivery, config.origin, id, { kind: "reactivated" }, [input.applicationId]);
      }
      return ok(await readDetail(input.applicationId, principal));
    }),

    adminApplicationHistory: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      if (!canMonitorApplicants(principal)) {
        throw new HttpError("FORBIDDEN");
      }

      const query = parseQuery(request, adminApplicationHistoryQuery);

      const events = await listVerificationEvents(
        db,
        query.applicationId,
        query.unit
      );
      if (!events) throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");

      const response: AdminApplicationHistoryResponse = {
        applicationId: query.applicationId,
        unit: query.unit ?? null,
        events,
      };
      return ok(response);
    }),
  };
}
