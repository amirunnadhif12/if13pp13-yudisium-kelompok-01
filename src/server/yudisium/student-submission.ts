import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  deriveApplicationProgress,
  normalizeUnitReviews,
  type UnitReviewState,
} from "../../lib/admin-applications";
import {
  detectDocumentMimeFromBytes,
  flattenPeriodRequirements,
  normalizeDeclaredMimeType,
  normalizeDocumentFileName,
  validateDocumentFileMeta,
  type StudentApplicationDocument,
  type StudentApplicationOverview,
  type StudentDocumentMimeType,
  type StudentOpenPeriod,
  type StudentSubmittedApplication,
} from "../../lib/student-applications";
import type { PeriodRequirements } from "../../lib/yudisium-requirements";
import { HttpError } from "../auth/http";
import { canAccessDocument, verifierUnits, type AuthUser } from "../auth/policy";
import type { Database } from "../db";
import {
  applicationDocumentContents,
  applicationDocuments,
  applicationUnitReviews,
  users,
  yudisiumApplications,
  yudisiumPeriods,
} from "../db/schema";
import { isYudisiumPeriodOpen } from "./period-status";
import { requireOpenYudisiumPeriod } from "./submission";

export interface UploadedRequirementFile {
  slotKey: string;
  fileName: string;
  declaredMimeType: string;
  bytes: Buffer;
}

export interface ValidatedDocumentRecord {
  unit: (typeof verifierUnits)[number];
  requirementIndex: number;
  requirementName: string;
  fileName: string;
  mimeType: StudentDocumentMimeType;
  sizeBytes: number;
  bytes: Buffer;
}

function toDocumentDto(
  row: typeof applicationDocuments.$inferSelect
): StudentApplicationDocument {
  return {
    id: row.id,
    applicationId: row.applicationId,
    unit: row.unit,
    requirementIndex: row.requirementIndex,
    requirementName: row.requirementName,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    uploadedAt: row.uploadedAt.toISOString(),
  };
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

/**
 * Validates all uploaded files against the locked period's requirements snapshot,
 * verifying completeness, metadata limits, and actual file magic bytes.
 */
export function validateUploadedDocuments(
  requirementsSnapshot: PeriodRequirements,
  uploadedFiles: ReadonlyArray<UploadedRequirementFile>
): ValidatedDocumentRecord[] {
  const slots = flattenPeriodRequirements(requirementsSnapshot);
  const slotByKey = new Map(slots.map((slot) => [slot.key, slot]));
  const uploadedByKey = new Map<string, UploadedRequirementFile>();
  const fieldErrors: Array<{ field: string; message: string }> = [];

  for (const uploaded of uploadedFiles) {
    if (!slotByKey.has(uploaded.slotKey)) {
      fieldErrors.push({
        field: uploaded.slotKey,
        message: "Item persyaratan tidak terdaftar pada periode ini.",
      });
      continue;
    }
    if (uploadedByKey.has(uploaded.slotKey)) {
      fieldErrors.push({
        field: uploaded.slotKey,
        message: "Setiap item persyaratan hanya boleh memiliki satu berkas.",
      });
      continue;
    }
    uploadedByKey.set(uploaded.slotKey, uploaded);
  }

  const validated: ValidatedDocumentRecord[] = [];
  for (const slot of slots) {
    const file = uploadedByKey.get(slot.key);
    if (!file) {
      fieldErrors.push({
        field: slot.key,
        message: `Berkas "${slot.name}" wajib diunggah.`,
      });
      continue;
    }

    const metaError = validateDocumentFileMeta({
      name: file.fileName,
      type: file.declaredMimeType,
      size: file.bytes.byteLength,
    });
    if (metaError) {
      fieldErrors.push({ field: slot.key, message: metaError });
      continue;
    }

    const detectedMime = detectDocumentMimeFromBytes(file.bytes);
    if (!detectedMime) {
      fieldErrors.push({
        field: slot.key,
        message: "Isi file tidak valid atau bukan berkas PDF, JPG, atau PNG.",
      });
      continue;
    }

    const declaredMime = file.declaredMimeType.trim()
      ? normalizeDeclaredMimeType(file.declaredMimeType)
      : null;
    if (declaredMime && declaredMime !== detectedMime) {
      fieldErrors.push({
        field: slot.key,
        message: "Isi file tidak sesuai dengan tipe berkas yang dipilih.",
      });
      continue;
    }

    validated.push({
      unit: slot.unit,
      requirementIndex: slot.index,
      requirementName: slot.name,
      fileName: normalizeDocumentFileName(file.fileName),
      mimeType: detectedMime,
      sizeBytes: file.bytes.byteLength,
      bytes: file.bytes,
    });
  }

  if (fieldErrors.length > 0) {
    throw new HttpError("VALIDATION_ERROR", fieldErrors);
  }

  return validated;
}

export async function submitStudentApplicationWithDocuments(
  db: Database,
  input: {
    studentId: string;
    periodId: string;
    files: ReadonlyArray<UploadedRequirementFile>;
  }
): Promise<StudentSubmittedApplication> {
  return db.transaction(async (tx) => {
    const [student] = await tx
      .select({
        role: users.role,
        frozen: users.frozen,
        nim: users.nim,
        studyProgramCode: users.studyProgramCode,
        emailVerified: users.emailVerified,
        emailVerificationRequired: users.emailVerificationRequired,
      })
      .from(users)
      .where(eq(users.id, input.studentId))
      .for("share");

    if (
      !student ||
      student.role !== "mahasiswa" ||
      student.frozen ||
      !student.nim ||
      !student.studyProgramCode ||
      (student.emailVerificationRequired && !student.emailVerified)
    ) {
      throw new HttpError("FORBIDDEN");
    }

    const [period] = await tx
      .select({
        id: yudisiumPeriods.id,
        code: yudisiumPeriods.code,
        name: yudisiumPeriods.name,
      })
      .from(yudisiumPeriods)
      .where(eq(yudisiumPeriods.id, input.periodId));

    if (!period) {
      throw new HttpError("YUDISIUM_PERIOD_NOT_FOUND");
    }

    const requirementsSnapshot = await requireOpenYudisiumPeriod(
      tx,
      input.periodId,
      "submission"
    );
    const validatedDocs = validateUploadedDocuments(
      requirementsSnapshot,
      input.files
    );

    const [application] = await tx
      .insert(yudisiumApplications)
      .values({
        id: randomUUID(),
        studentId: input.studentId,
        periodId: input.periodId,
        requirementsSnapshot,
      })
      .onConflictDoNothing({
        target: [yudisiumApplications.studentId, yudisiumApplications.periodId],
      })
      .returning();

    if (!application) {
      throw new HttpError("YUDISIUM_APPLICATION_EXISTS");
    }

    const insertedReviews = await tx
      .insert(applicationUnitReviews)
      .values(
        verifierUnits.map((unit) => ({
          id: randomUUID(),
          applicationId: application.id,
          unit,
        }))
      )
      .returning();

    let insertedDocs: (typeof applicationDocuments.$inferSelect)[] = [];
    if (validatedDocs.length > 0) {
      const docRows = validatedDocs.map((doc) => ({
        id: randomUUID(),
        applicationId: application.id,
        unit: doc.unit,
        requirementIndex: doc.requirementIndex,
        requirementName: doc.requirementName,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        uploadedAt: application.submittedAt,
      }));
      insertedDocs = await tx
        .insert(applicationDocuments)
        .values(docRows)
        .returning();

      await tx.insert(applicationDocumentContents).values(
        insertedDocs.map((doc, index) => ({
          documentId: doc.id,
          content: validatedDocs[index]!.bytes,
        }))
      );
    }

    const units = normalizeUnitReviews(insertedReviews.map(toUnitReviewState));
    const progress = deriveApplicationProgress(units);

    return {
      id: application.id,
      periodId: period.id,
      periodCode: period.code,
      periodName: period.name,
      submittedAt: application.submittedAt.toISOString(),
      completedAt: application.completedAt
        ? application.completedAt.toISOString()
        : null,
      requirementsSnapshot,
      progress,
      units,
      documents: insertedDocs.map(toDocumentDto),
    };
  });
}

export async function getStudentApplicationOverview(
  db: Database,
  studentId: string
): Promise<StudentApplicationOverview> {
  const [openPeriodRows, appRows] = await Promise.all([
    db
      .select({
        id: yudisiumPeriods.id,
        code: yudisiumPeriods.code,
        name: yudisiumPeriods.name,
        startsAt: yudisiumPeriods.startsAt,
        endsAt: yudisiumPeriods.endsAt,
        requirements: yudisiumPeriods.requirements,
      })
      .from(yudisiumPeriods)
      .where(isYudisiumPeriodOpen)
      .orderBy(
        sql`${yudisiumPeriods.startsAt} desc nulls last`,
        desc(yudisiumPeriods.createdAt),
        desc(yudisiumPeriods.id)
      ),
    db
      .select({
        id: yudisiumApplications.id,
        periodId: yudisiumApplications.periodId,
        periodCode: yudisiumPeriods.code,
        periodName: yudisiumPeriods.name,
        submittedAt: yudisiumApplications.submittedAt,
        completedAt: yudisiumApplications.completedAt,
        requirementsSnapshot: yudisiumApplications.requirementsSnapshot,
      })
      .from(yudisiumApplications)
      .innerJoin(
        yudisiumPeriods,
        eq(yudisiumPeriods.id, yudisiumApplications.periodId)
      )
      .where(eq(yudisiumApplications.studentId, studentId))
      .orderBy(desc(yudisiumApplications.submittedAt)),
  ]);

  const appIds = appRows.map((row) => row.id);
  const [reviewRows, docRows] =
    appIds.length > 0
      ? await Promise.all([
          db
            .select()
            .from(applicationUnitReviews)
            .where(inArray(applicationUnitReviews.applicationId, appIds)),
          db
            .select()
            .from(applicationDocuments)
            .where(inArray(applicationDocuments.applicationId, appIds)),
        ])
      : [[], []];

  const reviewsByApp = new Map<string, UnitReviewState[]>();
  for (const row of reviewRows) {
    const list = reviewsByApp.get(row.applicationId) ?? [];
    list.push(toUnitReviewState(row));
    reviewsByApp.set(row.applicationId, list);
  }

  const docsByApp = new Map<string, StudentApplicationDocument[]>();
  for (const row of docRows) {
    const list = docsByApp.get(row.applicationId) ?? [];
    list.push(toDocumentDto(row));
    docsByApp.set(row.applicationId, list);
  }

  const submittedPeriodIds = new Set(appRows.map((row) => row.periodId));
  const openPeriods: StudentOpenPeriod[] = openPeriodRows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    startsAt: row.startsAt ? row.startsAt.toISOString() : null,
    endsAt: row.endsAt ? row.endsAt.toISOString() : null,
    requirements: row.requirements,
    alreadySubmitted: submittedPeriodIds.has(row.id),
  }));

  const applications: StudentSubmittedApplication[] = appRows.map((row) => {
    const units = normalizeUnitReviews(reviewsByApp.get(row.id) ?? []);
    const documents = (docsByApp.get(row.id) ?? []).sort((a, b) => {
      const unitDiff =
        verifierUnits.indexOf(a.unit) - verifierUnits.indexOf(b.unit);
      if (unitDiff !== 0) return unitDiff;
      return a.requirementIndex - b.requirementIndex;
    });
    return {
      id: row.id,
      periodId: row.periodId,
      periodCode: row.periodCode,
      periodName: row.periodName,
      submittedAt: row.submittedAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      requirementsSnapshot: row.requirementsSnapshot,
      progress: deriveApplicationProgress(units),
      units,
      documents,
    };
  });

  return {
    isOpen: openPeriods.length > 0,
    openPeriods,
    applications,
  };
}

export async function getAuthorizedDocumentContent(
  db: Database,
  principal: AuthUser,
  documentId: string
): Promise<{
  id: string;
  fileName: string;
  mimeType: StudentDocumentMimeType;
  sizeBytes: number;
  content: Buffer;
} | null> {
  const [row] = await db
    .select({
      id: applicationDocuments.id,
      unit: applicationDocuments.unit,
      fileName: applicationDocuments.fileName,
      mimeType: applicationDocuments.mimeType,
      sizeBytes: applicationDocuments.sizeBytes,
      ownerId: yudisiumApplications.studentId,
      studyProgramCode: users.studyProgramCode,
      content: applicationDocumentContents.content,
    })
    .from(applicationDocuments)
    .innerJoin(
      yudisiumApplications,
      eq(yudisiumApplications.id, applicationDocuments.applicationId)
    )
    .innerJoin(users, eq(users.id, yudisiumApplications.studentId))
    .innerJoin(
      applicationDocumentContents,
      eq(applicationDocumentContents.documentId, applicationDocuments.id)
    )
    .where(eq(applicationDocuments.id, documentId));

  if (!row) {
    return null;
  }

  let assignedStudyProgram: string | undefined;
  if (principal.role === "verifikator" && principal.verifierUnit === "kaprodi") {
    const [assignment] = await db
      .select({ program: users.verifierStudyProgramCode })
      .from(users)
      .where(
        and(eq(users.id, principal.id), eq(users.verifierUnit, "kaprodi"))
      );
    assignedStudyProgram = assignment?.program ?? undefined;
  }

  const allowed = canAccessDocument(
    principal,
    {
      ownerId: row.ownerId,
      unit: row.unit,
      studyProgramCode: row.studyProgramCode ?? undefined,
    },
    assignedStudyProgram
  );

  if (!allowed) {
    throw new HttpError("FORBIDDEN");
  }

  return {
    id: row.id,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    content: row.content,
  };
}
