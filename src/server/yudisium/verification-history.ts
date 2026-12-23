import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import {
  deriveApplicationProgress,
  type AdminApplicationVerificationEvent,
} from "../../lib/admin-applications";
import { HttpError } from "../auth/http";
import { type VerifierUnit } from "../auth/policy";
import type { Database } from "../db";
import {
  applicationUnitReviews,
  applicationRequirementReviews,
  applicationVerificationEvents,
  users,
  yudisiumApplications,
} from "../db/schema";
import { requireOpenYudisiumPeriod } from "./submission";

export function toVerificationEventDto(
  row: typeof applicationVerificationEvents.$inferSelect
): AdminApplicationVerificationEvent {
  return {
    id: row.id,
    applicationId: row.applicationId,
    unit: row.unit,
    eventType: row.eventType,
    decisionStatus: row.decisionStatus,
    reason: row.reason,
    actorId: row.actorId,
    actorName: row.actorName,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Records a verifier's approval or rejection decision for their assigned unit
 * and appends an immutable verification history event.
 *
 * Enforces that only an active Verifikator assigned to `unit` (and matching
 * studyProgramCode when `unit === "kaprodi"`) may decide. Admin remains
 * read-only for decision history.
 */
export async function recordVerifierDecision(
  db: Database,
  input: {
    applicationId: string;
    unit: VerifierUnit;
    verifierId: string;
    decision: "disetujui" | "ditolak";
    reason?: string | null;
    decidedAt?: Date;
  }
) {
  let trimmedReason = input.reason?.trim() || null;
  if (trimmedReason && trimmedReason.length > 500) {
    throw new HttpError("VALIDATION_ERROR", [
      { field: "reason", message: "Alasan maksimal 500 karakter." },
    ]);
  }

  return db.transaction(async (tx) => {
    const [verifier] = await tx
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        frozen: users.frozen,
        verifierUnit: users.verifierUnit,
        verifierStudyProgramCode: users.verifierStudyProgramCode,
      })
      .from(users)
      .where(eq(users.id, input.verifierId))
      .for("share");

    if (
      !verifier ||
      verifier.frozen ||
      verifier.role !== "verifikator" ||
      verifier.verifierUnit !== input.unit
    ) {
      throw new HttpError("FORBIDDEN");
    }

    const [application] = await tx
      .select({
        id: yudisiumApplications.id,
        studentId: yudisiumApplications.studentId,
        studentStudyProgramCode: users.studyProgramCode,
        completedAt: yudisiumApplications.completedAt,
        requirements: yudisiumApplications.requirementsSnapshot,
      })
      .from(yudisiumApplications)
      .innerJoin(users, eq(users.id, yudisiumApplications.studentId))
      .where(eq(yudisiumApplications.id, input.applicationId))
      .for("update", { of: yudisiumApplications });

    if (!application) {
      throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
    }

    if (
      input.unit === "kaprodi" &&
      (!verifier.verifierStudyProgramCode ||
        verifier.verifierStudyProgramCode !== application.studentStudyProgramCode)
    ) {
      throw new HttpError("FORBIDDEN");
    }

    const now = input.decidedAt ?? new Date();
    const [existingReview] = await tx
      .select()
      .from(applicationUnitReviews)
      .where(
        and(
          eq(applicationUnitReviews.applicationId, application.id),
          eq(applicationUnitReviews.unit, input.unit)
        )
      )
      .for("update");

    if (application.completedAt !== null || existingReview?.status === input.decision) {
      throw new HttpError("CONFLICT");
    }

    const requirements = application.requirements[input.unit] ?? [];
    const itemReviews = await tx.select().from(applicationRequirementReviews).where(and(
      eq(applicationRequirementReviews.applicationId, application.id),
      eq(applicationRequirementReviews.unit, input.unit),
    ));
    const items = requirements.map((requirement, index) => ({ requirement, review: itemReviews.find((item) => item.requirementIndex === index) }));
    if (items.length && input.decision === "disetujui" && items.some((item) => item.review?.status !== "disetujui")) {
      throw new HttpError("REQUIREMENTS_APPROVAL_CONFLICT");
    }
    const rejected = items.filter((item) => item.review?.status === "ditolak");
    if (items.length && input.decision === "ditolak" && !rejected.length) {
      throw new HttpError("REQUIREMENTS_REJECTION_CONFLICT");
    }
    if (input.decision === "ditolak") {
      trimmedReason ??= rejected.map((item) => `${item.requirement.name}: ${item.review?.reason}`).join("; ") || null;
      if (!trimmedReason || trimmedReason.length > 500) throw new HttpError("VALIDATION_ERROR", [{ field: "reason", message: trimmedReason ? "Alasan maksimal 500 karakter." : "Alasan penolakan wajib diisi." }]);
    }

    if (existingReview) {
      await tx
        .update(applicationUnitReviews)
        .set({
          status: input.decision,
          note: trimmedReason,
          reviewerId: verifier.id,
          reviewerName: verifier.name,
          decidedAt: now,
          updatedAt: now,
        })
        .where(eq(applicationUnitReviews.id, existingReview.id));
    } else {
      await tx.insert(applicationUnitReviews).values({
        id: randomUUID(),
        applicationId: application.id,
        unit: input.unit,
        status: input.decision,
        note: trimmedReason,
        reviewerId: verifier.id,
        reviewerName: verifier.name,
        decidedAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }

    const [event] = await tx
      .insert(applicationVerificationEvents)
      .values({
        id: randomUUID(),
        applicationId: application.id,
        unit: input.unit,
        eventType: input.decision === "disetujui" ? "approved" : "rejected",
        decisionStatus: input.decision,
        reason: trimmedReason,
        actorId: verifier.id,
        actorName: verifier.name,
        actorEmail: verifier.email,
        actorRole: "verifikator",
        createdAt: now,
      })
      .returning();

    const allReviews = await tx
      .select({
        unit: applicationUnitReviews.unit,
        status: applicationUnitReviews.status,
      })
      .from(applicationUnitReviews)
      .where(eq(applicationUnitReviews.applicationId, application.id));

    const progress = deriveApplicationProgress(allReviews);
    const completedAt = progress.overallStatus === "lengkap" ? now : null;
    await tx
      .update(yudisiumApplications)
      .set({
        completedAt,
        updatedAt: now,
      })
      .where(eq(yudisiumApplications.id, application.id));

    return {
      event: toVerificationEventDto(event),
      progress,
      completedAt: completedAt?.toISOString() ?? null,
    };
  });
}

/**
 * Records a student's resubmission for a rejected unit. Only the targeted
 * rejected unit transitions back to "menunggu" and a new "resubmitted"
 * history event is appended without altering previous decision records.
 */
export async function recordStudentResubmission(
  db: Database,
  input: {
    applicationId: string;
    unit: VerifierUnit;
    studentId: string;
    note?: string | null;
    resubmittedAt?: Date;
  }
) {
  const trimmedNote = input.note?.trim() || null;
  if (trimmedNote && trimmedNote.length > 500) {
    throw new HttpError("VALIDATION_ERROR", [
      { field: "note", message: "Catatan pengajuan ulang maksimal 500 karakter." },
    ]);
  }

  return db.transaction(async (tx) => {
    const [student] = await tx
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        frozen: users.frozen,
      })
      .from(users)
      .where(eq(users.id, input.studentId))
      .for("share");

    if (!student || student.frozen || student.role !== "mahasiswa") {
      throw new HttpError("FORBIDDEN");
    }

    const [application] = await tx
      .select({
        id: yudisiumApplications.id,
        studentId: yudisiumApplications.studentId,
        periodId: yudisiumApplications.periodId,
      })
      .from(yudisiumApplications)
      .where(eq(yudisiumApplications.id, input.applicationId))
      .for("update");

    if (!application) {
      throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
    }

    if (application.studentId !== student.id) {
      throw new HttpError("FORBIDDEN");
    }

    await requireOpenYudisiumPeriod(tx, application.periodId, "revision");

    const [review] = await tx
      .select()
      .from(applicationUnitReviews)
      .where(
        and(
          eq(applicationUnitReviews.applicationId, application.id),
          eq(applicationUnitReviews.unit, input.unit)
        )
      )
      .for("update");

    if (!review || review.status !== "ditolak") {
      throw new HttpError("VALIDATION_ERROR", [
        {
          field: "unit",
          message: "Hanya bagian yang berstatus Ditolak yang dapat diajukan ulang.",
        },
      ]);
    }

    const now = input.resubmittedAt ?? new Date();
    await tx.update(applicationRequirementReviews).set({ status: "menunggu", reason: null, reviewedBy: null, reviewedAt: null, updatedAt: now }).where(and(
      eq(applicationRequirementReviews.applicationId, application.id), eq(applicationRequirementReviews.unit, input.unit), eq(applicationRequirementReviews.status, "ditolak"),
    ));
    await tx
      .update(applicationUnitReviews)
      .set({
        status: "menunggu",
        note: null,
        reviewerId: null,
        reviewerName: null,
        decidedAt: null,
        resubmittedAt: now,
        revisionCount: review.revisionCount + 1,
        updatedAt: now,
      })
      .where(eq(applicationUnitReviews.id, review.id));

    await tx
      .update(yudisiumApplications)
      .set({
        completedAt: null,
        updatedAt: now,
      })
      .where(eq(yudisiumApplications.id, application.id));

    const [event] = await tx
      .insert(applicationVerificationEvents)
      .values({
        id: randomUUID(),
        applicationId: application.id,
        unit: input.unit,
        eventType: "resubmitted",
        decisionStatus: "menunggu",
        reason: trimmedNote,
        actorId: student.id,
        actorName: student.name,
        actorEmail: student.email,
        actorRole: "mahasiswa",
        createdAt: now,
      })
      .returning();

    return toVerificationEventDto(event);
  });
}

export async function listVerificationEvents(
  db: Database,
  applicationId: string,
  unit?: VerifierUnit
): Promise<AdminApplicationVerificationEvent[] | null> {
  const conditions = [
    eq(applicationVerificationEvents.applicationId, yudisiumApplications.id),
  ];
  if (unit) {
    conditions.push(eq(applicationVerificationEvents.unit, unit));
  }

  const rows = await db
    .select({ event: applicationVerificationEvents })
    .from(yudisiumApplications)
    .leftJoin(applicationVerificationEvents, and(...conditions))
    .where(eq(yudisiumApplications.id, applicationId))
    .orderBy(
      asc(applicationVerificationEvents.createdAt),
      asc(applicationVerificationEvents.id)
    );

  return rows.length ? rows.flatMap(({ event }) => event ? [toVerificationEventDto(event)] : []) : null;
}
