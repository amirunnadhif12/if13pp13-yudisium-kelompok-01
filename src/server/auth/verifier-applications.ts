import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { APPLICATION_UNIT_STATUSES, APPLICATION_VERIFICATION_EVENT_TYPES } from "../../lib/admin-applications";
import { STUDENT_DOCUMENT_ALLOWED_MIME_TYPES } from "../../lib/student-applications";
import type { Database } from "../db";
import { applicationDocuments as documents, applicationUnitReviews as reviews, applicationVerificationEvents as events, users, yudisiumApplications as applications, yudisiumPeriods as periods } from "../db/schema";
import { isYudisiumPeriodOpen } from "../yudisium/period-status";
import { recordVerifierDecision } from "../yudisium/verification-history";
import type { AuthConfig } from "./config";
import { endpoint, HttpError, ok, readInput } from "./http";
import { verifierUnits } from "./policy";
import { requireSession } from "./require-session";
import type { SessionService } from "./session";
import { readVerifierChecklist, verifierWaitingDays, type VerifierApplicationScope } from "./yudisium-requirements";

const id = z.string().trim().min(1).max(128).refine((value) => !value.includes("\0"));
const status = z.enum(APPLICATION_UNIT_STATUSES);
const decision = z.enum(["disetujui", "ditolak"]);
const count = z.number().int().nonnegative();
const timestamp = z.iso.datetime();
const actionStatus = z.enum(["belum_diverifikasi", "sudah_diverifikasi"]);
export const verifierApplicationsQuery = z.strictObject({
  q: z.string().max(100).trim().refine((value) => !value.includes("\0")).optional(),
  status: z.enum(["all", ...APPLICATION_UNIT_STATUSES]).default("all"),
  periodId: id.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export const verifierApplicationDetailQuery = z.strictObject({ applicationId: id });
export const verifierDecisionInput = z.strictObject({
  applicationId: id,
  decision,
  reason: z.string().trim().max(500).refine((value) => !value.includes("\0")).nullish(),
}).superRefine((input, context) => {
  if (input.decision === "ditolak" && !input.reason) {
    context.addIssue({ code: "custom", path: ["reason"], message: "Alasan penolakan wajib diisi." });
  }
});

const student = z.strictObject({ name: z.string(), nim: z.string().nullable(), studyProgramCode: z.string().nullable() });
export const verifierApplicationsResponse = z.strictObject({
  scope: z.strictObject({ unit: z.enum(verifierUnits), studyProgramCode: z.string().optional() }),
  summary: z.strictObject({ total: count, menunggu: count, disetujui: count, ditolak: count }),
  items: z.array(z.strictObject({
    applicationId: z.string(), student, period: z.strictObject({ id: z.string(), name: z.string() }),
    submittedAt: timestamp, uploadedFilesCount: count, requiredFilesCount: count,
    status, verified: z.boolean(), actionStatus, waitingDays: count.nullable(),
  })),
  pagination: z.strictObject({ page: count, pageSize: count, totalItems: count, totalPages: count }),
});
export const verifierApplicationDetailResponse = z.strictObject({
  application: z.strictObject({
    applicationId: z.string(), submittedAt: timestamp, completedAt: timestamp.nullable(),
    unitStatus: status, waitingDays: count.nullable(), decidedAt: timestamp.nullable(),
    decidedByName: z.string().nullable(), note: z.string().nullable(),
  }),
  student,
  checklist: z.array(z.strictObject({
    name: z.string(), instructions: z.string(), document: z.strictObject({
      id: z.string(), fileName: z.string(), mimeType: z.enum(STUDENT_DOCUMENT_ALLOWED_MIME_TYPES), sizeBytes: count,
      previewUrl: z.string(), downloadUrl: z.string(),
    }).nullable(),
  })),
  decisionHistory: z.array(z.strictObject({
    id: z.string(), eventType: z.enum(APPLICATION_VERIFICATION_EVENT_TYPES), decisionStatus: status,
    reason: z.string().nullable(), actorName: z.string(), createdAt: timestamp,
  })),
  capabilities: z.strictObject({ canApprove: z.boolean(), canReject: z.boolean(), lockReason: z.union([z.literal("completed"), z.null()]) }),
});
export const verifierDecisionResponse = z.strictObject({
  applicationId: z.string(), unit: z.enum(verifierUnits), decision, reason: z.string().nullable(),
  decidedAt: timestamp, eventId: z.string(),
  unitProgress: z.strictObject({ approvedUnitsCount: count, totalUnits: z.literal(6) }),
  completedAt: timestamp.nullable(), overallCompleted: z.boolean(),
});

function queryInput<T>(request: Request, schema: z.ZodType<T>) {
  const params = new URL(request.url).searchParams;
  const values = Object.fromEntries(params);
  const parsed = schema.safeParse(values);
  if (!parsed.success || Object.keys(values).length !== params.size) throw new HttpError("VALIDATION_ERROR");
  return parsed.data;
}

export function createVerifierApplicationRoutes(db: Database, config: AuthConfig, auth: SessionService) {
  async function authorize(request: Request) {
    const { principal } = await requireSession(auth, request.headers, "verifikator");
    const unit = z.enum(verifierUnits).safeParse(principal.verifierUnit);
    if (!unit.success) throw new HttpError("FORBIDDEN");
    const scope: VerifierApplicationScope = { unit: unit.data };
    if (unit.data === "kaprodi") {
      const [assignment] = await db.select({ program: users.verifierStudyProgramCode }).from(users)
        .where(and(eq(users.id, principal.id), eq(users.verifierUnit, unit.data)));
      if (!assignment?.program?.trim()) throw new HttpError("FORBIDDEN");
      scope.studyProgramCode = assignment.program;
    }
    return { scope, verifierId: principal.id };
  }

  return {
    verifierApplications: endpoint(async (request) => {
      const { scope } = await authorize(request);
      const query = queryInput(request, verifierApplicationsQuery);
      const { page, pageSize } = query;
      const [period] = await db.select({ id: periods.id }).from(periods)
        .where(query.periodId ? eq(periods.id, query.periodId) : isYudisiumPeriodOpen)
        .orderBy(sql`${periods.startsAt} desc nulls last`, desc(periods.createdAt), desc(periods.id)).limit(1);
      if (query.periodId && !period) throw new HttpError("YUDISIUM_PERIOD_NOT_FOUND");

      const pagination = { page, pageSize, totalItems: 0, totalPages: 0 };
      if (!period) return ok({ scope, summary: { total: 0, menunggu: 0, disetujui: 0, ditolak: 0 }, items: [], pagination });

      const unitReview = and(eq(reviews.applicationId, applications.id), eq(reviews.unit, scope.unit));
      const base = and(eq(applications.periodId, period.id),
        scope.studyProgramCode ? eq(users.studyProgramCode, scope.studyProgramCode) : undefined);
      const pattern = query.q ? `%${query.q.replace(/[\\%_]/g, "\\$&")}%` : undefined;
      const filters = and(
        pattern ? or(ilike(users.name, pattern), ilike(users.nim, pattern)) : undefined,
        query.status === "all" ? undefined : eq(reviews.status, query.status),
      );
      const [counts] = await db.select({
        total: sql<number>`count(*)`.mapWith(Number),
        menunggu: sql<number>`count(*) filter (where ${reviews.status} = 'menunggu')`.mapWith(Number),
        disetujui: sql<number>`count(*) filter (where ${reviews.status} = 'disetujui')`.mapWith(Number),
        ditolak: sql<number>`count(*) filter (where ${reviews.status} = 'ditolak')`.mapWith(Number),
        totalItems: sql<number>`count(*) filter (where ${filters ?? sql`true`})`.mapWith(Number),
      }).from(applications).innerJoin(users, eq(users.id, applications.studentId))
        .innerJoin(reviews, unitReview).where(base);
      const { totalItems, ...summary } = counts;
      pagination.totalItems = totalItems;
      pagination.totalPages = Math.ceil(totalItems / pageSize);

      const rows = await db.select({
        applicationId: applications.id, submittedAt: applications.submittedAt,
        student: { name: users.name, nim: users.nim, studyProgramCode: users.studyProgramCode },
        period: { id: periods.id, name: periods.name },
        status: reviews.status, waitingDays: verifierWaitingDays,
        requiredFilesCount: sql<number>`jsonb_array_length(coalesce(${applications.requirementsSnapshot} -> ${scope.unit}::text, '[]'::jsonb))`,
      }).from(applications).innerJoin(users, eq(users.id, applications.studentId))
        .innerJoin(reviews, unitReview).innerJoin(periods, eq(periods.id, applications.periodId))
        .where(and(base, filters))
        .orderBy(sql`case when ${reviews.status} = 'menunggu' then 0 else 1 end`, applications.submittedAt, applications.id)
        .limit(pageSize).offset((page - 1) * pageSize);

      const files = rows.length ? await db.select({
        applicationId: documents.applicationId, count: sql<number>`count(*)`.mapWith(Number),
      }).from(documents).where(and(eq(documents.unit, scope.unit), inArray(documents.applicationId, rows.map((row) => row.applicationId))))
        .groupBy(documents.applicationId) : [];
      const uploaded = new Map(files.map((file) => [file.applicationId, file.count]));
      const items = rows.map((row) => ({
        ...row, submittedAt: row.submittedAt.toISOString(),
        uploadedFilesCount: uploaded.get(row.applicationId) ?? 0,
        verified: row.status !== "menunggu",
        actionStatus: row.status === "menunggu" ? "belum_diverifikasi" : "sudah_diverifikasi",
      }));
      return ok({ scope, summary, items, pagination });
    }, false, true),

    verifierApplicationDetail: endpoint(async (request) => {
      const { scope } = await authorize(request);
      const { applicationId } = queryInput(request, verifierApplicationDetailQuery);
      const { row, items } = await readVerifierChecklist(db, scope, applicationId, true);
      const history = await db.select({
        id: events.id, eventType: events.eventType, decisionStatus: events.decisionStatus,
        reason: events.reason, actorName: events.actorName, createdAt: events.createdAt,
      }).from(events).where(and(eq(events.applicationId, applicationId), eq(events.unit, scope.unit)))
        .orderBy(desc(events.createdAt), desc(events.id));
      const locked = row.completedAt !== null;
      return ok({
        application: {
          applicationId, submittedAt: row.submittedAt.toISOString(), completedAt: row.completedAt?.toISOString() ?? null,
          unitStatus: row.status, waitingDays: row.calendarWaitingDays, decidedAt: row.decidedAt?.toISOString() ?? null,
          decidedByName: row.reviewerName, note: row.note,
        },
        student: { name: row.student, nim: row.nim, studyProgramCode: row.program },
        checklist: items.map((item) => {
          if (!item.document) return item;
          const previewUrl = `/api/documents/${encodeURIComponent(item.document.id)}`;
          return { ...item, document: { ...item.document, previewUrl, downloadUrl: `${previewUrl}?download=1` } };
        }),
        decisionHistory: history.map((entry) => ({ ...entry, createdAt: entry.createdAt.toISOString() })),
        capabilities: {
          canApprove: !locked && row.status !== "disetujui", canReject: !locked && row.status !== "ditolak",
          lockReason: locked ? "completed" : null,
        },
      });
    }, false, true),

    verifierApplicationDecision: endpoint(async (request) => {
      const { scope, verifierId } = await authorize(request);
      const input = await readInput(request, config.origin, verifierDecisionInput);
      const [target] = await db.select({ reviewId: reviews.id, program: users.studyProgramCode })
        .from(applications).innerJoin(users, eq(users.id, applications.studentId))
        .leftJoin(reviews, and(eq(reviews.applicationId, applications.id), eq(reviews.unit, scope.unit)))
        .where(eq(applications.id, input.applicationId));
      if (!target) throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
      if (!target.reviewId || (scope.studyProgramCode && target.program !== scope.studyProgramCode)) throw new HttpError("FORBIDDEN");
      const { event, progress, completedAt } = await recordVerifierDecision(db, { ...input, unit: scope.unit, verifierId });
      return ok({
        applicationId: event.applicationId, unit: event.unit, decision: input.decision, reason: event.reason,
        decidedAt: event.createdAt, eventId: event.id, completedAt, overallCompleted: completedAt !== null,
        unitProgress: { approvedUnitsCount: progress.approvedCount, totalUnits: progress.totalUnits },
      });
    }, false, true),
  };
}
