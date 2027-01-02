import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { userAvatarUrl } from "../../lib/account-settings";
import { APPLICATION_UNIT_STATUSES, APPLICATION_VERIFICATION_EVENT_TYPES } from "../../lib/admin-applications";
import { STUDENT_DOCUMENT_ALLOWED_MIME_TYPES } from "../../lib/student-applications";
import { SORT_DIRECTIONS, VERIFIER_QUEUE_SORT_FIELDS } from "../../lib/table-sort";
import type { Database } from "../db";
import { applicationRequirementReviews as itemReviews, applicationDocuments as documents, applicationUnitReviews as reviews, applicationVerificationEvents as events, userProfiles, users, yudisiumApplications as applications, yudisiumPeriods as periods } from "../db/schema";
import { isActiveApplication } from "../yudisium/application-state";
import { isYudisiumPeriodOpen } from "../yudisium/period-status";
import { scheduleResultEmail, type ResultEmailDelivery } from "../yudisium/result-email";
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
  status: z.enum(["all", ...APPLICATION_UNIT_STATUSES, "resubmitted"]).default("all"),
  periodId: id.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(VERIFIER_QUEUE_SORT_FIELDS).optional().describe("Tanpa sort, pengajuan yang menunggu tampil lebih dulu, dari yang paling lama diajukan."),
  direction: z.enum(SORT_DIRECTIONS).default("asc"),
});
export const verifierApplicationDetailQuery = z.strictObject({ applicationId: id });
export const verifierDecisionInput = z.strictObject({
  applicationId: id,
  decision,
  reason: z.string().trim().max(500).refine((value) => !value.includes("\0")).nullish(),
});

export const requirementReviewInput = z.strictObject({ applicationId: id, requirementIndex: count, status, reason: z.string().trim().max(500).refine((v) => !v.includes("\0")).nullish() }).superRefine((v, ctx) => {
  if (v.status === "ditolak" && !v.reason) ctx.addIssue({ code: "custom", path: ["reason"], message: "Alasan wajib diisi saat menandai perlu revisi." });
  if (v.status !== "ditolak" && v.reason) ctx.addIssue({ code: "custom", path: ["reason"], message: "Alasan hanya boleh diisi saat status ditolak." });
});
const reviewSchema = z.strictObject({ status, reason: z.string().nullable(), reviewedByName: z.string().nullable(), reviewedAt: timestamp.nullable() });
const summarySchema = z.strictObject({ total: count, menunggu: count, disetujui: count, ditolak: count });
const capabilitiesSchema = z.strictObject({ canApprove: z.boolean(), canReject: z.boolean(), lockReason: z.enum(["completed", "stopped"]).nullable(), approveBlockReason: z.string().nullable(), rejectBlockReason: z.string().nullable() });
export const verifierRequirementReviewResponse = z.strictObject({ applicationId: z.string(), requirementIndex: count, unit: z.enum(verifierUnits), review: reviewSchema, itemReviewSummary: summarySchema, hasUncommittedReviewChanges: z.boolean(), capabilities: capabilitiesSchema });
function lockReasonOf({ stoppedAt, completedAt }: { stoppedAt: Date | null; completedAt: Date | null }) {
  return stoppedAt ? "stopped" as const : completedAt ? "completed" as const : null;
}
function reviewState(total: number, unitStatus: z.infer<typeof status>, lockReason: ReturnType<typeof lockReasonOf>, rows: { requirementIndex: number; status: z.infer<typeof status>; reason: string | null; reviewedAt: Date | null; reviewedByName: string | null }[]) {
  const map = new Map(rows.map((r) => [r.requirementIndex, r]));
  const checklistReviews = Array.from({ length: total }, (_, i) => { const r = map.get(i); return { status: r?.status ?? "menunggu" as const, reason: r?.reason ?? null, reviewedByName: r?.reviewedByName ?? null, reviewedAt: r?.reviewedAt?.toISOString() ?? null }; });
  const summary = { total, menunggu: 0, disetujui: 0, ditolak: 0 };
  for (const item of checklistReviews) summary[item.status]++;
  const hasUncommittedReviewChanges = total > 0 && (unitStatus === "menunggu" ? summary.disetujui + summary.ditolak > 0 : unitStatus === "disetujui" ? summary.menunggu + summary.ditolak > 0 : summary.ditolak === 0);
  const approveBlockReason = !lockReason && total > 0 && summary.disetujui !== total ? "Seluruh persyaratan unit harus disetujui terlebih dahulu." : null;
  const rejectBlockReason = !lockReason && total > 0 && summary.ditolak === 0 ? "Tandai minimal satu persyaratan perlu revisi sebelum menolak pengajuan." : null;
  return { checklistReviews, itemReviewSummary: summary, hasUncommittedReviewChanges, capabilities: { canApprove: !lockReason && unitStatus !== "disetujui" && !approveBlockReason, canReject: !lockReason && unitStatus !== "ditolak" && !rejectBlockReason, lockReason, approveBlockReason, rejectBlockReason } };
}

const student = z.strictObject({ name: z.string(), avatarUrl: z.string().nullable(), nim: z.string().nullable(), studyProgramCode: z.string().nullable() });
export const verifierApplicationsResponse = z.strictObject({
  scope: z.strictObject({ unit: z.enum(verifierUnits), studyProgramCode: z.string().optional() }),
  summary: z.strictObject({ total: count, menunggu: count, resubmitted: count, disetujui: count, ditolak: count }),
  periods: z.array(z.strictObject({ id: z.string(), name: z.string(), isOpen: z.boolean() })),
  items: z.array(z.strictObject({
    applicationId: z.string(), student, period: z.strictObject({ id: z.string(), name: z.string() }),
    submittedAt: timestamp, uploadedFilesCount: count, requiredFilesCount: count,
    status, verified: z.boolean(), actionStatus, waitingDays: count.nullable(),
    resubmittedAt: timestamp.nullable(), revisionCount: count,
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
    name: z.string(), instructions: z.string(), requirementIndex: count, review: reviewSchema, document: z.strictObject({
      id: z.string(), version: count.min(1), fileName: z.string(), mimeType: z.enum(STUDENT_DOCUMENT_ALLOWED_MIME_TYPES), sizeBytes: count,
      uploadedAt: timestamp, previewUrl: z.string(), downloadUrl: z.string(),
    }).nullable(),
    previousVersions: z.array(z.strictObject({
      id: z.string(), version: count.min(1), fileName: z.string(), mimeType: z.enum(STUDENT_DOCUMENT_ALLOWED_MIME_TYPES), sizeBytes: count,
      uploadedAt: timestamp, supersededAt: timestamp, rejectionReason: z.string().nullable(), rejectedAt: timestamp.nullable(),
      previewUrl: z.string(), downloadUrl: z.string(),
    })),
  })),
  itemReviewSummary: summarySchema,
  hasUncommittedReviewChanges: z.boolean(),
  decisionHistory: z.array(z.strictObject({
    id: z.string(), eventType: z.enum(APPLICATION_VERIFICATION_EVENT_TYPES), decisionStatus: status.nullable(),
    reason: z.string().nullable(), actorName: z.string(), createdAt: timestamp,
  })),
  capabilities: capabilitiesSchema,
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

export function createVerifierApplicationRoutes(db: Database, config: AuthConfig, auth: SessionService, resultDelivery?: ResultEmailDelivery) {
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
      const allPeriods = await db.select({ id: periods.id, name: periods.name, isOpen: isYudisiumPeriodOpen })
        .from(periods)
        .orderBy(sql`${periods.startsAt} desc nulls last`, desc(periods.createdAt), desc(periods.id));
      if (query.periodId && !allPeriods.some((period) => period.id === query.periodId)) {
        throw new HttpError("YUDISIUM_PERIOD_NOT_FOUND");
      }

      const pagination = { page, pageSize, totalItems: 0, totalPages: 0 };
      const unitReview = and(eq(reviews.applicationId, applications.id), eq(reviews.unit, scope.unit));
      const base = and(
        isActiveApplication,
        query.periodId ? eq(applications.periodId, query.periodId) : undefined,
        scope.studyProgramCode ? eq(users.studyProgramCode, scope.studyProgramCode) : undefined,
      );
      const pattern = query.q ? `%${query.q.replace(/[\\%_]/g, "\\$&")}%` : undefined;
      const statusFilter = query.status === "all"
        ? undefined
        : query.status === "resubmitted"
          ? and(eq(reviews.status, "menunggu"), isNotNull(reviews.resubmittedAt))
          : eq(reviews.status, query.status);
      const filters = and(
        pattern ? or(ilike(users.name, pattern), ilike(users.nim, pattern)) : undefined,
        statusFilter,
      );
      const [counts] = await db.select({
        total: sql<number>`count(*)`.mapWith(Number),
        menunggu: sql<number>`count(*) filter (where ${reviews.status} = 'menunggu')`.mapWith(Number),
        resubmitted: sql<number>`count(*) filter (where ${reviews.status} = 'menunggu' and ${reviews.resubmittedAt} is not null)`.mapWith(Number),
        disetujui: sql<number>`count(*) filter (where ${reviews.status} = 'disetujui')`.mapWith(Number),
        ditolak: sql<number>`count(*) filter (where ${reviews.status} = 'ditolak')`.mapWith(Number),
        totalItems: sql<number>`count(*) filter (where ${filters ?? sql`true`})`.mapWith(Number),
      }).from(applications).innerJoin(users, eq(users.id, applications.studentId))
        .innerJoin(reviews, unitReview).where(base);
      const { totalItems, ...summary } = counts;
      pagination.totalItems = totalItems;
      pagination.totalPages = Math.ceil(totalItems / pageSize);

      const requiredFiles = sql<number>`jsonb_array_length(coalesce(${applications.requirementsSnapshot} -> ${scope.unit}::text, '[]'::jsonb))`;
      const sortFields = {
        student: sql`lower(${users.name})`,
        period: sql`lower(${periods.name})`,
        files: sql`(select count(*) from ${documents} where ${documents.applicationId} = ${applications.id} and ${documents.unit} = ${scope.unit} and ${documents.supersededAt} is null)::numeric / nullif(${requiredFiles}, 0)`,
        status: sql`array_position(array['menunggu', 'disetujui', 'ditolak'], ${reviews.status})`,
        waitingDays: verifierWaitingDays,
      };
      const order = query.sort
        ? sql`${sortFields[query.sort]} ${query.direction === "desc" ? sql`desc` : sql`asc`} nulls last`
        : sql`case when ${reviews.status} = 'menunggu' then 0 else 1 end`;
      const rows = await db.select({
        applicationId: applications.id, submittedAt: applications.submittedAt,
        student: { id: users.id, name: users.name, nim: users.nim, studyProgramCode: users.studyProgramCode },
        avatarUpdatedAt: userProfiles.avatarUpdatedAt,
        period: { id: periods.id, name: periods.name },
        status: reviews.status, waitingDays: verifierWaitingDays,
        resubmittedAt: reviews.resubmittedAt, revisionCount: reviews.revisionCount,
        requiredFilesCount: requiredFiles,
      }).from(applications).innerJoin(users, eq(users.id, applications.studentId))
        .innerJoin(reviews, unitReview).innerJoin(periods, eq(periods.id, applications.periodId))
        .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
        .where(and(base, filters))
        .orderBy(order, applications.submittedAt, applications.id)
        .limit(pageSize).offset((page - 1) * pageSize);

      const files = rows.length ? await db.select({
        applicationId: documents.applicationId, count: sql<number>`count(*)`.mapWith(Number),
      }).from(documents).where(and(eq(documents.unit, scope.unit), isNull(documents.supersededAt), inArray(documents.applicationId, rows.map((row) => row.applicationId))))
        .groupBy(documents.applicationId) : [];
      const uploaded = new Map(files.map((file) => [file.applicationId, file.count]));
      const items = rows.map(({ avatarUpdatedAt, resubmittedAt, student: { id, ...identity }, ...row }) => ({
        ...row, student: { ...identity, avatarUrl: userAvatarUrl(id, avatarUpdatedAt) }, submittedAt: row.submittedAt.toISOString(),
        uploadedFilesCount: uploaded.get(row.applicationId) ?? 0,
        verified: row.status !== "menunggu",
        actionStatus: row.status === "menunggu" ? "belum_diverifikasi" : "sudah_diverifikasi",
        resubmittedAt: resubmittedAt?.toISOString() ?? null,
      }));
      return ok({ scope, summary, periods: allPeriods, items, pagination });
    }, false, true),

    verifierApplicationDetail: endpoint(async (request) => {
      const { scope } = await authorize(request);
      const { applicationId } = queryInput(request, verifierApplicationDetailQuery);
      const { row, items } = await readVerifierChecklist(db, scope, applicationId, true);
      const [history, itemRows, versionRows] = await Promise.all([
        db.select({
          id: events.id, eventType: events.eventType, decisionStatus: events.decisionStatus,
          reason: events.reason, actorName: events.actorName, createdAt: events.createdAt,
        }).from(events).where(and(eq(events.applicationId, applicationId), or(eq(events.unit, scope.unit), isNull(events.unit))))
          .orderBy(desc(events.createdAt), desc(events.id)),
        db.select({ requirementIndex: itemReviews.requirementIndex, status: itemReviews.status, reason: itemReviews.reason, reviewedAt: itemReviews.reviewedAt, reviewedByName: users.name }).from(itemReviews).leftJoin(users, eq(users.id, itemReviews.reviewedBy)).where(and(eq(itemReviews.applicationId, applicationId), eq(itemReviews.unit, scope.unit))),
        db.select({
          id: documents.id, requirementIndex: documents.requirementIndex, version: documents.version,
          fileName: documents.fileName, mimeType: documents.mimeType, sizeBytes: documents.sizeBytes,
          uploadedAt: documents.uploadedAt, supersededAt: documents.supersededAt,
          rejectionReason: documents.rejectionReason, rejectedAt: documents.rejectedAt,
        }).from(documents).where(and(eq(documents.applicationId, applicationId), eq(documents.unit, scope.unit)))
          .orderBy(documents.requirementIndex, desc(documents.version)),
      ]);
      const currentMeta = new Map<string, { version: number; uploadedAt: string }>();
      const previousByIndex = new Map<number, z.infer<typeof verifierApplicationDetailResponse>["checklist"][number]["previousVersions"]>();
      for (const versionRow of versionRows) {
        if (!versionRow.supersededAt) {
          currentMeta.set(versionRow.id, { version: versionRow.version, uploadedAt: versionRow.uploadedAt.toISOString() });
          continue;
        }
        const previewUrl = `/api/documents/${encodeURIComponent(versionRow.id)}`;
        const list = previousByIndex.get(versionRow.requirementIndex) ?? [];
        list.push({
          id: versionRow.id, version: versionRow.version, fileName: versionRow.fileName,
          mimeType: versionRow.mimeType, sizeBytes: versionRow.sizeBytes,
          uploadedAt: versionRow.uploadedAt.toISOString(), supersededAt: versionRow.supersededAt.toISOString(),
          rejectionReason: versionRow.rejectionReason, rejectedAt: versionRow.rejectedAt?.toISOString() ?? null,
          previewUrl, downloadUrl: `${previewUrl}?download=1`,
        });
        previousByIndex.set(versionRow.requirementIndex, list);
      }
      const state = reviewState(items.length, row.status, lockReasonOf(row), itemRows);
      return ok({
        application: {
          applicationId, submittedAt: row.submittedAt.toISOString(), completedAt: row.completedAt?.toISOString() ?? null,
          unitStatus: row.status, waitingDays: row.calendarWaitingDays, decidedAt: row.decidedAt?.toISOString() ?? null,
          decidedByName: row.reviewerName, note: row.note,
        },
        student: { name: row.student, avatarUrl: userAvatarUrl(row.studentId, row.avatarUpdatedAt), nim: row.nim, studyProgramCode: row.program },
        checklist: items.map((original, requirementIndex) => {
          const previousVersions = previousByIndex.get(requirementIndex) ?? [];
          const item = { ...original, requirementIndex, review: state.checklistReviews[requirementIndex], previousVersions };
          if (!item.document) return item;
          const previewUrl = `/api/documents/${encodeURIComponent(item.document.id)}`;
          const meta = currentMeta.get(item.document.id);
          return {
            ...item,
            document: {
              ...item.document,
              version: meta?.version ?? 1,
              uploadedAt: meta?.uploadedAt ?? row.submittedAt.toISOString(),
              previewUrl, downloadUrl: `${previewUrl}?download=1`,
            },
          };
        }),
        decisionHistory: history.map((entry) => ({ ...entry, createdAt: entry.createdAt.toISOString() })),
        itemReviewSummary: state.itemReviewSummary, hasUncommittedReviewChanges: state.hasUncommittedReviewChanges, capabilities: state.capabilities,
      });
    }, false, true),

    verifierRequirementReview: endpoint(async (request) => {
      const { scope, verifierId } = await authorize(request);
      const input = await readInput(request, config.origin, requirementReviewInput);
      return db.transaction(async (tx) => {
        const [target] = await tx.select({ snapshot: applications.requirementsSnapshot, completedAt: applications.completedAt, stoppedAt: applications.stoppedAt, program: users.studyProgramCode }).from(applications).innerJoin(users, eq(users.id, applications.studentId)).where(eq(applications.id, input.applicationId)).for("update", { of: applications });
        if (!target) throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
        const [unitReview] = await tx.select().from(reviews).where(and(eq(reviews.applicationId, input.applicationId), eq(reviews.unit, scope.unit)));
        if (!unitReview || (scope.studyProgramCode && target.program !== scope.studyProgramCode)) throw new HttpError("FORBIDDEN");
        if (input.requirementIndex >= (target.snapshot[scope.unit]?.length ?? 0)) throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
        if (target.stoppedAt) throw new HttpError("APPLICATION_STOPPED");
        if (target.completedAt) throw new HttpError("CONFLICT");
        const now = new Date();
        const values = { status: input.status, reason: input.status === "ditolak" ? input.reason!.trim() : null, reviewedBy: input.status === "menunggu" ? null : verifierId, reviewedAt: input.status === "menunggu" ? null : now, updatedAt: now };
        await tx.insert(itemReviews).values({ id: randomUUID(), applicationId: input.applicationId, unit: scope.unit, requirementIndex: input.requirementIndex, ...values }).onConflictDoUpdate({ target: [itemReviews.applicationId, itemReviews.unit, itemReviews.requirementIndex], set: values });
        const rows = await tx.select({ requirementIndex: itemReviews.requirementIndex, status: itemReviews.status, reason: itemReviews.reason, reviewedAt: itemReviews.reviewedAt, reviewedByName: users.name }).from(itemReviews).leftJoin(users, eq(users.id, itemReviews.reviewedBy)).where(and(eq(itemReviews.applicationId, input.applicationId), eq(itemReviews.unit, scope.unit)));
        const state = reviewState(target.snapshot[scope.unit]?.length ?? 0, unitReview.status, lockReasonOf(target), rows);
        return ok({ applicationId: input.applicationId, requirementIndex: input.requirementIndex, unit: scope.unit, review: state.checklistReviews[input.requirementIndex], itemReviewSummary: state.itemReviewSummary, hasUncommittedReviewChanges: state.hasUncommittedReviewChanges, capabilities: state.capabilities });
      });
    }, false, true),

    verifierApplicationDecision: endpoint(async (request, requestId) => {
      const { scope, verifierId } = await authorize(request);
      const input = await readInput(request, config.origin, verifierDecisionInput);
      const [target] = await db.select({ reviewId: reviews.id, program: users.studyProgramCode })
        .from(applications).innerJoin(users, eq(users.id, applications.studentId))
        .leftJoin(reviews, and(eq(reviews.applicationId, applications.id), eq(reviews.unit, scope.unit)))
        .where(eq(applications.id, input.applicationId));
      if (!target) throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
      if (!target.reviewId || (scope.studyProgramCode && target.program !== scope.studyProgramCode)) throw new HttpError("FORBIDDEN");
      const { event, progress, completedAt } = await recordVerifierDecision(db, { ...input, unit: scope.unit, verifierId });
      if (completedAt || input.decision === "ditolak") {
        scheduleResultEmail(db, resultDelivery, config.origin, requestId, {
          applicationId: event.applicationId, unit: scope.unit, reason: event.reason, completed: completedAt !== null,
        });
      }
      return ok({
        applicationId: event.applicationId, unit: event.unit, decision: input.decision, reason: event.reason,
        decidedAt: event.createdAt, eventId: event.id, completedAt, overallCompleted: completedAt !== null,
        unitProgress: { approvedUnitsCount: progress.approvedCount, totalUnits: progress.totalUnits },
      });
    }, false, true),
  };
}
