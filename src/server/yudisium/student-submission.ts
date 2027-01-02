import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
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
  type StudentApplicationActivity,
  type StudentApplicationDocument,
  type StudentApplicationOverview,
  type StudentClosedDrafts,
  type StudentDraftDocument,
  type StudentDocumentMimeType,
  type StudentOpenPeriod,
  type StudentSubmittedApplication,
} from "../../lib/student-applications";
import { STUDENT_ACTIVITY_LIMIT } from "../../lib/student-home";
import type { PeriodRequirements } from "../../lib/yudisium-requirements";
import { HttpError } from "../auth/http";
import { canAccessDocument, verifierUnits, type AuthUser } from "../auth/policy";
import type { Database } from "../db";
import {
  applicationDocumentContents,
  applicationDocuments,
  applicationDraftDocuments,
  applicationUnitReviews,
  applicationVerificationEvents,
  users,
  yudisiumApplications,
  yudisiumPeriods,
} from "../db/schema";
import { discardFiles, documentKey, fileStore } from "../storage";
import type { Transaction } from "./application-state";
import { isYudisiumPeriodOpen, yudisiumPeriodStatus } from "./period-status";
import { isDraftForRejection, listRejectedRequirements } from "./rejected-requirements";
import { checkRoomForApplication, resolveActiveApplication } from "./stop-application";
import { requireOpenYudisiumPeriod } from "./submission";

export interface UploadedRequirementFile {
  slotKey: string;
  fileName: string;
  declaredMimeType: string;
  bytes: Buffer;
}

/** A draft was checked when it was uploaded, so its bytes are not read again. */
export interface StoredRequirementFile {
  slotKey: string;
  draftId: string;
  fileName: string;
  mimeType: StudentDocumentMimeType;
  sizeBytes: number;
}

export interface ValidatedDocumentRecord {
  unit: (typeof verifierUnits)[number];
  requirementIndex: number;
  requirementName: string;
  fileName: string;
  mimeType: StudentDocumentMimeType;
  sizeBytes: number;
  source: { bytes: Buffer } | { draftId: string };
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
    version: row.version,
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
  uploadedFiles: ReadonlyArray<UploadedRequirementFile | StoredRequirementFile>
): ValidatedDocumentRecord[] {
  const slots = flattenPeriodRequirements(requirementsSnapshot);
  const slotByKey = new Map(slots.map((slot) => [slot.key, slot]));
  const uploadedByKey = new Map<string, UploadedRequirementFile | StoredRequirementFile>();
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

    const item = {
      unit: slot.unit,
      requirementIndex: slot.index,
      requirementName: slot.name,
    };
    if ("draftId" in file) {
      const { draftId, fileName, mimeType, sizeBytes } = file;
      validated.push({ ...item, fileName, mimeType, sizeBytes, source: { draftId } });
      continue;
    }

    const checked = checkDocumentFile(file);
    if ("error" in checked) {
      fieldErrors.push({ field: slot.key, message: checked.error });
      continue;
    }

    validated.push({
      ...item,
      fileName: normalizeDocumentFileName(file.fileName),
      mimeType: checked.mimeType,
      sizeBytes: file.bytes.byteLength,
      source: { bytes: file.bytes },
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
  const uploadedKeys: string[] = [];
  let unusedKeys: string[] = [];
  const submitted = await db.transaction(async (tx) => {
    const [student] = await tx
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        frozen: users.frozen,
        nim: users.nim,
        studyProgramCode: users.studyProgramCode,
        emailVerified: users.emailVerified,
        emailVerificationRequired: users.emailVerificationRequired,
      })
      .from(users)
      .where(eq(users.id, input.studentId))
      // One submission at a time for each student, also across periods.
      .for("no key update");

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
        endsAt: yudisiumPeriods.endsAt,
      })
      .from(yudisiumPeriods)
      .where(eq(yudisiumPeriods.id, input.periodId));

    if (!period) {
      throw new HttpError("YUDISIUM_PERIOD_NOT_FOUND");
    }

    const { requirements: requirementsSnapshot } = await requireOpenYudisiumPeriod(
      tx,
      input.periodId,
      "submission"
    );
    const draftScope = and(
      eq(applicationDraftDocuments.studentId, input.studentId),
      eq(applicationDraftDocuments.periodId, input.periodId)
    );
    const drafts = await tx
      .select(draftColumns)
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
          draftId: draft.id,
          fileName: draft.fileName,
          mimeType: draft.mimeType,
          sizeBytes: draft.sizeBytes,
        }))
        .filter((draft) => !sentKeys.has(draft.slotKey)),
    ]);

    await resolveActiveApplication(tx, { student, periodId: period.id, periodName: period.name });
    const [application] = await tx
      .insert(yudisiumApplications)
      .values({
        id: randomUUID(),
        studentId: input.studentId,
        periodId: input.periodId,
        requirementsSnapshot,
      })
      .onConflictDoNothing()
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
      const docs = validatedDocs.map(({ source, ...doc }) => ({
        source,
        metadata: {
          id: "draftId" in source ? source.draftId : randomUUID(),
          applicationId: application.id,
          ...doc,
          uploadedAt: application.submittedAt,
        },
      }));
      insertedDocs = await tx
        .insert(applicationDocuments)
        .values(docs.map(({ metadata }) => metadata))
        .returning();

      const sent = docs.flatMap(({ metadata, source }) =>
        "bytes" in source ? [{ key: documentKey(metadata.id), mimeType: metadata.mimeType, bytes: source.bytes }] : []
      );
      uploadedKeys.push(...sent.map(({ key }) => key));
      for (const file of sent) await fileStore().put(file.key, file.bytes, file.mimeType);
      await keepDatabaseCopies(tx, docs.flatMap(({ source }) => ("draftId" in source ? [source.draftId] : [])));
    }

    await tx.delete(applicationDraftDocuments).where(draftScope);
    const usedIds = new Set(insertedDocs.map(({ id }) => id));
    unusedKeys = drafts.filter(({ id }) => !usedIds.has(id)).map(({ id }) => documentKey(id));

    const units = normalizeUnitReviews(insertedReviews.map(toUnitReviewState));
    const progress = deriveApplicationProgress(units);

    return {
      id: application.id,
      periodId: period.id,
      periodCode: period.code,
      periodName: period.name,
      periodEndsAt: period.endsAt?.toISOString() ?? null,
      canRevise: true,
      submittedAt: application.submittedAt.toISOString(),
      completedAt: application.completedAt
        ? application.completedAt.toISOString()
        : null,
      stoppedAt: null,
      stopReason: null,
      requirementsSnapshot,
      progress,
      units,
      documents: insertedDocs.map(toDocumentDto),
      rejectedRequirements: [],
      activities: [],
    };
  }).catch(async (error: unknown) => {
    await discardFiles(uploadedKeys);
    throw error;
  });
  await discardFiles(unusedKeys);
  return submitted;
}

/** Drafts from before the move to Storage still hold their bytes. The copy follows the file when it is sent. */
export async function keepDatabaseCopies(tx: Transaction, draftIds: string[]) {
  if (draftIds.length === 0) return;
  await tx.insert(applicationDocumentContents).select(
    tx
      .select({
        documentId: sql<string>`${applicationDraftDocuments.id}`.as("document_id"),
        content: sql<Buffer>`${applicationDraftDocuments.content}`.as("content"),
      })
      .from(applicationDraftDocuments)
      .where(and(inArray(applicationDraftDocuments.id, draftIds), isNotNull(applicationDraftDocuments.content)))
  );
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

/** Before submitting, any requirement accepts a draft. After that, only a rejected one does. */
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

  // A replacement gets a new id, so a stale preview URL never shows a different file.
  const id = randomUUID();
  // Uploaded before the transaction, so no lock waits for the network.
  await fileStore().put(documentKey(id), bytes, checked.mimeType);
  const { draft, replacedId } = await db.transaction(async (tx) => {
    // The lock keeps a resubmission or decision from slipping in between the check and the insert.
    const [submitted] = await tx
      .select({
        id: yudisiumApplications.id,
        stoppedAt: yudisiumApplications.stoppedAt,
        requirements: yudisiumApplications.requirementsSnapshot,
      })
      .from(yudisiumApplications)
      .where(
        and(
          eq(yudisiumApplications.studentId, input.studentId),
          eq(yudisiumApplications.periodId, input.periodId)
        )
      )
      .for("share");
    if (submitted?.stoppedAt) throw new HttpError("APPLICATION_STOPPED");
    const { requirements: periodRequirements } = await requireOpenYudisiumPeriod(
      tx,
      input.periodId,
      submitted ? "revision" : "submission"
    );
    if (!submitted) await checkRoomForApplication(tx, input.studentId, input.periodId);
    const slot = flattenPeriodRequirements(
      submitted?.requirements ?? periodRequirements
    ).find((item) => item.key === slotKey);
    if (!slot) {
      throw reject("Item persyaratan tidak terdaftar pada periode ini.");
    }
    if (submitted) {
      const rejected = await listRejectedRequirements(tx, [submitted.id], slot.unit);
      if (!rejected.some((item) => item.requirementIndex === slot.index)) {
        throw new HttpError("YUDISIUM_APPLICATION_EXISTS");
      }
    }

    const [previous] = await tx
      .select({ id: applicationDraftDocuments.id })
      .from(applicationDraftDocuments)
      .where(
        and(
          eq(applicationDraftDocuments.studentId, input.studentId),
          eq(applicationDraftDocuments.periodId, input.periodId),
          eq(applicationDraftDocuments.unit, slot.unit),
          eq(applicationDraftDocuments.requirementIndex, slot.index)
        )
      )
      .for("update");
    const values = {
      id,
      requirementName: slot.name,
      fileName: normalizeDocumentFileName(fileName),
      mimeType: checked.mimeType,
      sizeBytes: bytes.byteLength,
      content: null,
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
    return { draft: toDraftDto(saved), replacedId: previous?.id };
  }).catch(async (error: unknown) => {
    await discardFiles([documentKey(id)]);
    throw error;
  });
  if (replacedId) await discardFiles([documentKey(replacedId)]);
  return draft;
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
    })
    .from(applicationDraftDocuments)
    .where(ownDraft(studentId, draftId));
  if (!row) return null;
  const content = await fileStore().get(documentKey(draftId)) ?? (await db
    .select({ content: applicationDraftDocuments.content })
    .from(applicationDraftDocuments)
    .where(ownDraft(studentId, draftId)))[0]?.content;
  return content ? { ...row, content } : null;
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
  if (removed) await discardFiles([documentKey(removed.id)]);
  return Boolean(removed);
}

export async function getStudentApplicationOverview(
  db: Database,
  studentId: string
): Promise<StudentApplicationOverview> {
  const [openPeriodRows, [upcoming], appRows, draftRows] = await Promise.all([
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
        id: yudisiumPeriods.id,
        code: yudisiumPeriods.code,
        name: yudisiumPeriods.name,
        startsAt: yudisiumPeriods.startsAt,
        endsAt: yudisiumPeriods.endsAt,
      })
      .from(yudisiumPeriods)
      .where(eq(yudisiumPeriodStatus, "scheduled"))
      .orderBy(asc(yudisiumPeriods.startsAt), asc(yudisiumPeriods.id))
      .limit(1),
    db
      .select({
        id: yudisiumApplications.id,
        periodId: yudisiumApplications.periodId,
        periodCode: yudisiumPeriods.code,
        periodName: yudisiumPeriods.name,
        periodEndsAt: yudisiumPeriods.endsAt,
        canRevise: isYudisiumPeriodOpen,
        submittedAt: yudisiumApplications.submittedAt,
        completedAt: yudisiumApplications.completedAt,
        stoppedAt: yudisiumApplications.stoppedAt,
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
      .select({
        periodId: applicationDraftDocuments.periodId,
        periodName: yudisiumPeriods.name,
        periodRequirements: yudisiumPeriods.requirements,
        periodOpen: isYudisiumPeriodOpen,
        ...draftColumns,
      })
      .from(applicationDraftDocuments)
      .innerJoin(yudisiumPeriods, eq(yudisiumPeriods.id, applicationDraftDocuments.periodId))
      .where(eq(applicationDraftDocuments.studentId, studentId)),
  ]);

  const appIds = appRows.map((row) => row.id);
  const [reviewRows, docRows, rejectedRows, eventRows] =
    appIds.length > 0
      ? await Promise.all([
          db
            .select()
            .from(applicationUnitReviews)
            .where(inArray(applicationUnitReviews.applicationId, appIds)),
          db
            .select()
            .from(applicationDocuments)
            .where(
              and(
                inArray(applicationDocuments.applicationId, appIds),
                isNull(applicationDocuments.supersededAt)
              )
            ),
          listRejectedRequirements(db, appIds),
          db
            .select({
              id: applicationVerificationEvents.id,
              applicationId: applicationVerificationEvents.applicationId,
              unit: applicationVerificationEvents.unit,
              eventType: applicationVerificationEvents.eventType,
              reason: applicationVerificationEvents.reason,
              createdAt: applicationVerificationEvents.createdAt,
            })
            .from(applicationVerificationEvents)
            .where(inArray(applicationVerificationEvents.applicationId, appIds))
            .orderBy(
              desc(applicationVerificationEvents.createdAt),
              desc(applicationVerificationEvents.id)
            ),
        ])
      : [[], [], [], []];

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

  const activitiesByApp = new Map<string, StudentApplicationActivity[]>();
  const stopReasonByApp = new Map<string, string>();
  for (const { applicationId, createdAt, reason, ...event } of eventRows) {
    if (event.eventType === "stopped" && reason && !stopReasonByApp.has(applicationId)) {
      stopReasonByApp.set(applicationId, reason);
    }
    const list = activitiesByApp.get(applicationId) ?? [];
    if (list.length < STUDENT_ACTIVITY_LIMIT) {
      list.push({ ...event, createdAt: createdAt.toISOString() });
    }
    activitiesByApp.set(applicationId, list);
  }

  const submittedPeriodIds = new Set(appRows.map((row) => row.periodId));
  const closedDrafts = new Map<string, StudentClosedDrafts>();
  for (const draft of draftRows) {
    const { periodId, periodName } = draft;
    if (
      draft.periodOpen ||
      submittedPeriodIds.has(periodId) ||
      !draftMatchesRequirement(draft, draft.periodRequirements)
    ) {
      continue;
    }
    const fileCount = (closedDrafts.get(periodId)?.fileCount ?? 0) + 1;
    closedDrafts.set(periodId, { periodId, periodName, fileCount });
  }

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
      periodEndsAt: row.periodEndsAt?.toISOString() ?? null,
      canRevise: row.canRevise && !row.completedAt && !row.stoppedAt,
      submittedAt: row.submittedAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      stoppedAt: row.stoppedAt ? row.stoppedAt.toISOString() : null,
      stopReason: row.stoppedAt ? stopReasonByApp.get(row.id) ?? null : null,
      requirementsSnapshot: row.requirementsSnapshot,
      progress: deriveApplicationProgress(units, row.stoppedAt),
      units,
      documents,
      rejectedRequirements: rejectedRows
        .filter((item) => item.applicationId === row.id)
        .map((item) => {
          const draft = draftRows.find(
            (candidate) =>
              candidate.periodId === row.periodId &&
              isDraftForRejection(candidate, item)
          );
          return {
            unit: item.unit,
            requirementIndex: item.requirementIndex,
            reason: item.reason,
            reviewedAt: item.reviewedAt?.toISOString() ?? null,
            draft: draft ? toDraftDto(draft) : null,
          };
        }),
      activities: activitiesByApp.get(row.id) ?? [],
    };
  });

  return {
    isOpen: openPeriods.length > 0,
    openPeriods,
    upcomingPeriod: upcoming?.startsAt
      ? {
          ...upcoming,
          startsAt: upcoming.startsAt.toISOString(),
          endsAt: upcoming.endsAt?.toISOString() ?? null,
        }
      : null,
    closedDrafts: [...closedDrafts.values()],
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

  const content = await fileStore().get(documentKey(row.id)) ?? (await db
    .select({ content: applicationDocumentContents.content })
    .from(applicationDocumentContents)
    .where(eq(applicationDocumentContents.documentId, row.id)))[0]?.content;
  if (!content) return null;

  return {
    id: row.id,
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    content,
  };
}
