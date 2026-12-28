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
  requirementFieldKey,
  validateDocumentFileMeta,
  type StudentApplicationDocument,
  type StudentApplicationOverview,
  type StudentDraftDocument,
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
  applicationDraftDocuments,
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

function checkDocumentFile(
  file: Omit<UploadedRequirementFile, "slotKey">
): { mimeType: StudentDocumentMimeType } | { error: string } {
  const metaError = validateDocumentFileMeta({
    name: file.fileName,
    type: file.declaredMimeType,
    size: file.bytes.byteLength,
  });
  if (metaError) return { error: metaError };

  const mimeType = detectDocumentMimeFromBytes(file.bytes);
  if (!mimeType) {
    return { error: "Isi file tidak valid atau bukan berkas PDF, JPG, atau PNG." };
  }
  if (
    file.declaredMimeType.trim() &&
    normalizeDeclaredMimeType(file.declaredMimeType) !== mimeType
  ) {
    return { error: "Isi file tidak sesuai dengan tipe berkas yang dipilih." };
  }
  return { mimeType };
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

    const checked = checkDocumentFile(file);
    if ("error" in checked) {
      fieldErrors.push({ field: slot.key, message: checked.error });
      continue;
    }

    validated.push({
      unit: slot.unit,
      requirementIndex: slot.index,
      requirementName: slot.name,
      fileName: normalizeDocumentFileName(file.fileName),
      mimeType: checked.mimeType,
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
    const draftScope = and(
      eq(applicationDraftDocuments.studentId, input.studentId),
      eq(applicationDraftDocuments.periodId, input.periodId)
    );
    const drafts = await tx
      .select()
      .from(applicationDraftDocuments)
      .where(draftScope)
      .for("update");
    const sentKeys = new Set(input.files.map((file) => file.slotKey));
    const validatedDocs = validateUploadedDocuments(requirementsSnapshot, [
      ...input.files,
      ...drafts
        .filter((draft) => draftMatchesRequirement(draft, requirementsSnapshot))
        .map((draft) => ({
          slotKey: requirementFieldKey(draft.unit, draft.requirementIndex),
          fileName: draft.fileName,
          declaredMimeType: draft.mimeType,
          bytes: draft.content,
        }))
        .filter((draft) => !sentKeys.has(draft.slotKey)),
    ]);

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
          status: "menunggu" as const,
        }))
      )
      .returning();

    let insertedDocs: (typeof applicationDocuments.$inferSelect)[] = [];
    if (validatedDocs.length > 0) {
      const docs = validatedDocs.map(({ bytes, ...doc }) => ({
        bytes,
        metadata: {
          id: randomUUID(),
          applicationId: application.id,
          ...doc,
          uploadedAt: application.submittedAt,
        },
      }));
      insertedDocs = await tx
        .insert(applicationDocuments)
        .values(docs.map(({ metadata }) => metadata))
        .returning();

      await tx.insert(applicationDocumentContents).values(
        docs.map(({ metadata, bytes }) => ({
          documentId: metadata.id,
          content: bytes,
        }))
      );
    }

    await tx.delete(applicationDraftDocuments).where(draftScope);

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

const draftColumns = {
  id: applicationDraftDocuments.id,
  unit: applicationDraftDocuments.unit,
  requirementIndex: applicationDraftDocuments.requirementIndex,
  requirementName: applicationDraftDocuments.requirementName,
  fileName: applicationDraftDocuments.fileName,
  mimeType: applicationDraftDocuments.mimeType,
  sizeBytes: applicationDraftDocuments.sizeBytes,
  uploadedAt: applicationDraftDocuments.uploadedAt,
};
type DraftRow = Omit<
  typeof applicationDraftDocuments.$inferSelect,
  "content" | "studentId" | "periodId"
>;

function toDraftDto(row: DraftRow): StudentDraftDocument {
  return {
    id: row.id,
    unit: row.unit,
    requirementIndex: row.requirementIndex,
    requirementName: row.requirementName,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    uploadedAt: row.uploadedAt.toISOString(),
  };
}

/** An Admin may edit requirements while the period is open, which would put a draft under the wrong item. */
function draftMatchesRequirement(
  draft: Pick<DraftRow, "unit" | "requirementIndex" | "requirementName">,
  requirements: PeriodRequirements
) {
  return (
    requirements[draft.unit]?.[draft.requirementIndex]?.name ===
    draft.requirementName
  );
}

export async function saveStudentDraftDocument(
  db: Database,
  input: {
    studentId: string;
    periodId: string;
    file: UploadedRequirementFile;
  }
): Promise<StudentDraftDocument> {
  const { slotKey, fileName, bytes } = input.file;
  const reject = (message: string) =>
    new HttpError("VALIDATION_ERROR", [{ field: slotKey, message }]);
  const checked = checkDocumentFile(input.file);
  if ("error" in checked) throw reject(checked.error);

  return db.transaction(async (tx) => {
    const requirements = await requireOpenYudisiumPeriod(
      tx,
      input.periodId,
      "submission"
    );
    const slot = flattenPeriodRequirements(requirements).find(
      (item) => item.key === slotKey
    );
    if (!slot) {
      throw reject("Item persyaratan tidak terdaftar pada periode ini.");
    }
    const [submitted] = await tx
      .select({ id: yudisiumApplications.id })
      .from(yudisiumApplications)
      .where(
        and(
          eq(yudisiumApplications.studentId, input.studentId),
          eq(yudisiumApplications.periodId, input.periodId)
        )
      );
    if (submitted) throw new HttpError("YUDISIUM_APPLICATION_EXISTS");

    // A replacement gets a new id, so a stale preview URL never shows a different file.
    const values = {
      id: randomUUID(),
      requirementName: slot.name,
      fileName: normalizeDocumentFileName(fileName),
      mimeType: checked.mimeType,
      sizeBytes: bytes.byteLength,
      content: bytes,
      uploadedAt: new Date(),
    };
    const [saved] = await tx
      .insert(applicationDraftDocuments)
      .values({
        ...values,
        studentId: input.studentId,
        periodId: input.periodId,
        unit: slot.unit,
        requirementIndex: slot.index,
      })
      .onConflictDoUpdate({
        target: [
          applicationDraftDocuments.studentId,
          applicationDraftDocuments.periodId,
          applicationDraftDocuments.unit,
          applicationDraftDocuments.requirementIndex,
        ],
        set: values,
      })
      .returning(draftColumns);
    return toDraftDto(saved);
  });
}

const ownDraft = (studentId: string, draftId: string) =>
  and(
    eq(applicationDraftDocuments.id, draftId),
    eq(applicationDraftDocuments.studentId, studentId)
  );

export async function getStudentDraftContent(
  db: Database,
  studentId: string,
  draftId: string
) {
  const [row] = await db
    .select({
      fileName: applicationDraftDocuments.fileName,
      mimeType: applicationDraftDocuments.mimeType,
      sizeBytes: applicationDraftDocuments.sizeBytes,
      content: applicationDraftDocuments.content,
    })
    .from(applicationDraftDocuments)
    .where(ownDraft(studentId, draftId));
  return row ?? null;
}

export async function deleteStudentDraftDocument(
  db: Database,
  studentId: string,
  draftId: string
) {
  const [removed] = await db
    .delete(applicationDraftDocuments)
    .where(ownDraft(studentId, draftId))
    .returning({ id: applicationDraftDocuments.id });
  return Boolean(removed);
}

export async function getStudentApplicationOverview(
  db: Database,
  studentId: string
): Promise<StudentApplicationOverview> {
  const [openPeriodRows, appRows, draftRows] = await Promise.all([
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
    db
      .select({ periodId: applicationDraftDocuments.periodId, ...draftColumns })
      .from(applicationDraftDocuments)
      .where(eq(applicationDraftDocuments.studentId, studentId)),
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
    drafts: submittedPeriodIds.has(row.id)
      ? []
      : draftRows
          .filter(
            (draft) =>
              draft.periodId === row.id &&
              draftMatchesRequirement(draft, row.requirements)
          )
          .map(toDraftDto),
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
    })
    .from(applicationDocuments)
    .innerJoin(
      yudisiumApplications,
      eq(yudisiumApplications.id, applicationDocuments.applicationId)
    )
    .innerJoin(users, eq(users.id, yudisiumApplications.studentId))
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

  const [file] = await db.select({ content: applicationDocumentContents.content })
    .from(applicationDocumentContents)
    .where(eq(applicationDocumentContents.documentId, row.id));
  if (!file) return null;

  return {
    id: row.id,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    content: file.content,
  };
}
