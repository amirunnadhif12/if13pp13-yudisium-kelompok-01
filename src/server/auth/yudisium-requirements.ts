import { and, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  REQUIREMENT_INSTRUCTIONS_MAX, REQUIREMENT_NAME_MAX, REQUIREMENTS_PER_UNIT,
  type PeriodRequirements, type Requirement, type VerifierChecklist,
} from "../../lib/yudisium-requirements";
import type { Database } from "../db";
import { applicationDocuments, applicationUnitReviews, userProfiles, users, yudisiumApplications, yudisiumPeriods } from "../db/schema";
import { isActiveApplication } from "../yudisium/application-state";
import { isYudisiumPeriodOpen } from "../yudisium/period-status";
import type { AuthConfig } from "./config";
import { audit, endpoint, HttpError, ok, readInput } from "./http";
import { documentScope, verifierUnits, type VerifierUnit } from "./policy";
import { requireSession } from "./require-session";
import type { SessionService } from "./session";

const periodId = z.string().min(1).max(128).refine((id) => !id.includes("\0"));
const requirement = z.strictObject({
  name: z.string().trim().min(1).max(REQUIREMENT_NAME_MAX)
    .refine((value) => Array.from(value).every((character) => character.charCodeAt(0) >= 32)),
  instructions: z.string().trim().min(1).max(REQUIREMENT_INSTRUCTIONS_MAX).refine((value) => !value.includes("\0")),
});
export const saveRequirementsInput = z.strictObject({
  periodId,
  unit: z.enum(verifierUnits),
  expectedUpdatedAt: z.iso.datetime({ precision: 3 }),
  requirements: z.array(requirement).max(REQUIREMENTS_PER_UNIT),
});
export const verifierChecklistQuery = z.strictObject({ applicationId: periodId, unit: z.enum(verifierUnits) });
const pageInput = z.coerce.number().int().min(1).max(10000);
const pageSize = 20;
const periods = yudisiumPeriods;
const applications = yudisiumApplications;
const periodFields = { requirements: periods.requirements, updatedAt: periods.updatedAt };
const locked = sql<boolean>`(${periods.isActive} or coalesce(${periods.endsAt} <= statement_timestamp(), false)
  or exists (select 1 from yudisium_applications where period_id = yudisium_periods.id))`;

function requestedPage(request: Request) {
  const page = pageInput.safeParse(new URL(request.url).searchParams.get("page") ?? 1);
  if (!page.success) throw new HttpError("VALIDATION_ERROR");
  return (page.data - 1) * pageSize;
}

function paged<T>(rows: T[]) {
  return ok({ rows: rows.slice(0, pageSize), hasNext: rows.length > pageSize });
}

export type VerifierApplicationScope = { unit: VerifierUnit; studyProgramCode?: string };

export const verifierWaitingDays = sql<number | null>`case when ${applicationUnitReviews.status} = 'menunggu'
  then greatest(0, (statement_timestamp() at time zone 'Asia/Jakarta')::date
    - (coalesce(${applicationUnitReviews.resubmittedAt}, ${applications.submittedAt}) at time zone 'Asia/Jakarta')::date)
  else null end`;

export async function readVerifierChecklist(db: Database, scope: VerifierApplicationScope, applicationId: string, strictScope = false) {
  const { unit } = scope;
  const reviews = applicationUnitReviews;
  const docs = applicationDocuments;
  const programFilter = scope.studyProgramCode ? eq(users.studyProgramCode, scope.studyProgramCode) : undefined;
  const rows = await db.select({
    id: applications.id, period: periods.name, student: users.name, nim: users.nim,
    studentId: users.id, avatarUpdatedAt: userProfiles.avatarUpdatedAt,
    program: users.studyProgramCode,
    requirements: sql<Requirement[]>`coalesce(${applications.requirementsSnapshot} -> ${unit}::text, '[]'::jsonb)`,
    status: reviews.status, decidedAt: reviews.decidedAt, note: reviews.note, reviewerName: reviews.reviewerName,
    submittedAt: applications.submittedAt, completedAt: applications.completedAt, stoppedAt: applications.stoppedAt,
    calendarWaitingDays: verifierWaitingDays,
    waitingDays: sql<number>`case when ${reviews.status} = 'menunggu'
      then greatest(0, floor(extract(epoch from (statement_timestamp() - coalesce(${reviews.resubmittedAt}, ${applications.submittedAt}))) / 86400))
      else 0 end`.mapWith(Number),
    document: { id: docs.id, fileName: docs.fileName, mimeType: docs.mimeType, sizeBytes: docs.sizeBytes, index: docs.requirementIndex },
  }).from(applications)
    .innerJoin(periods, eq(periods.id, applications.periodId))
    .innerJoin(users, eq(users.id, applications.studentId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .leftJoin(reviews, and(eq(reviews.applicationId, applications.id), eq(reviews.unit, unit)))
    .leftJoin(docs, and(eq(docs.applicationId, applications.id), eq(docs.unit, unit), isNull(docs.supersededAt), isNotNull(reviews.id), programFilter))
    .where(eq(applications.id, applicationId));
  const row = rows[0];
  if (!row) throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
  if (scope.studyProgramCode && row.program !== scope.studyProgramCode) throw new HttpError("FORBIDDEN");
  if (row.status === null) throw new HttpError(strictScope ? "FORBIDDEN" : "ADMIN_APPLICATION_NOT_FOUND");
  const documents = new Map(rows.flatMap(({ document }) => {
    if (!document) return [];
    const { index, ...metadata } = document;
    return [[index, metadata] as const];
  }));
  return {
    row: { ...row, status: row.status },
    items: row.requirements.map((requirement, index) => ({ ...requirement, document: documents.get(index) ?? null })),
  };
}

export function createYudisiumRequirementRoutes(db: Database, config: AuthConfig, auth: SessionService) {
  return {
    adminYudisiumRequirements: endpoint(async (request) => {
      await requireSession(auth, request.headers, "admin");
      const input = periodId.safeParse(new URL(request.url).searchParams.get("periodId"));
      if (!input.success) throw new HttpError("VALIDATION_ERROR");
      const [period] = await db.select({ ...periodFields, locked }).from(periods).where(eq(periods.id, input.data));
      if (!period) throw new HttpError("YUDISIUM_PERIOD_NOT_FOUND");
      return ok(period);
    }),
    saveYudisiumRequirements: endpoint(async (request, requestId) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      const input = await readInput(request, config.origin, saveRequirementsInput);
      const result = await db.transaction(async (tx) => {
        const match = eq(periods.id, input.periodId);
        const [current] = await tx.select(periodFields).from(periods).where(match).for("update");
        if (!current) throw new HttpError("YUDISIUM_PERIOD_NOT_FOUND");
        const [state] = await tx.select({ locked }).from(periods).where(match);
        if (state.locked) throw new HttpError("YUDISIUM_REQUIREMENTS_LOCKED");
        if (current.updatedAt.toISOString() !== input.expectedUpdatedAt) throw new HttpError("YUDISIUM_PERIOD_CHANGED");
        const requirements = { ...current.requirements, [input.unit]: input.requirements };
        const updatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));
        const [updated] = await tx.update(periods).set({ requirements, updatedAt }).where(match).returning(periodFields);
        return { ...updated, locked: false };
      });
      audit("YUDISIUM_REQUIREMENTS_UPDATED", requestId, principal.id);
      return ok(result);
    }),
    studentYudisiumRequirements: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers, "mahasiswa");
      if (principal.role !== "mahasiswa" || !principal.profileComplete) throw new HttpError("FORBIDDEN");
      const offset = requestedPage(request);
      const rows = await db.select({
        id: periods.id, period: periods.name,
        submitted: isNotNull(applications.id),
        requirements: sql<PeriodRequirements>`coalesce(${applications.requirementsSnapshot}, ${periods.requirements})`,
      }).from(periods).leftJoin(applications, and(eq(applications.periodId, periods.id), eq(applications.studentId, principal.id)))
        .where(or(isNotNull(applications.id), isYudisiumPeriodOpen))
        .orderBy(sql`${periods.startsAt} desc nulls last`, desc(periods.id)).limit(pageSize + 1).offset(offset);
      return paged(rows);
    }),
    verifierYudisiumRequirements: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers, "verifikator");
      const offset = requestedPage(request);
      const [assignment] = principal.verifierUnit === "kaprodi"
        ? await db.select({ program: users.verifierStudyProgramCode }).from(users)
          .where(and(eq(users.id, principal.id), eq(users.verifierUnit, "kaprodi")))
        : [];
      const scope = documentScope(principal, assignment?.program ?? undefined);
      if (!scope?.unit) throw new HttpError("FORBIDDEN");
      const rows = await db.select({
        id: applications.id, period: periods.name, student: users.name, nim: users.nim,
        requirements: sql<Requirement[]>`coalesce(${applications.requirementsSnapshot} -> ${scope.unit}::text, '[]'::jsonb)`,
      }).from(applications).innerJoin(periods, eq(periods.id, applications.periodId))
        .innerJoin(users, eq(users.id, applications.studentId))
        .innerJoin(applicationUnitReviews, and(eq(applicationUnitReviews.applicationId, applications.id), eq(applicationUnitReviews.unit, scope.unit)))
        .where(and(isActiveApplication, scope.studyProgramCode ? eq(users.studyProgramCode, scope.studyProgramCode) : undefined))
        .orderBy(desc(applications.submittedAt), desc(applications.id)).limit(pageSize + 1).offset(offset);
      return paged(rows);
    }),
    verifierChecklist: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers, "verifikator");
      const params = new URL(request.url).searchParams;
      const input = verifierChecklistQuery.safeParse(Object.fromEntries(params));
      if (!input.success || params.size !== 2) throw new HttpError("VALIDATION_ERROR");
      const { applicationId, unit } = input.data;
      if (principal.verifierUnit !== unit) throw new HttpError("FORBIDDEN");

      const [assignment] = unit === "kaprodi"
        ? await db.select({ program: users.verifierStudyProgramCode }).from(users)
          .where(and(eq(users.id, principal.id), eq(users.verifierUnit, unit)))
        : [];
      const scope = documentScope(principal, assignment?.program ?? undefined);
      if (!scope?.unit) throw new HttpError("FORBIDDEN");
      const { row, items } = await readVerifierChecklist(db, { ...scope, unit }, applicationId);
      return ok({
        id: row.id, unit, student: row.student, nim: row.nim, period: row.period,
        status: row.status, decidedAt: row.decidedAt?.toISOString() ?? null, waitingDays: row.waitingDays,
        statusTindakan: row.status === "menunggu" ? "belum_diverifikasi" : "sudah_diverifikasi",
        items,
      } satisfies VerifierChecklist);
    }),
  };
}
