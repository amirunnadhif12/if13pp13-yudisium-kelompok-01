import {
  deriveApplicationProgress,
  type ApplicationProgressSummary,
  type ApplicationVerificationEventType,
  type UnitReviewState,
} from "./admin-applications";
import { VERIFIER_UNITS, type VerifierUnit } from "./auth-types";
import type { PeriodRequirements } from "./yudisium-requirements";

export const STUDENT_DOCUMENT_MAX_BYTES = 2 * 1024 * 1024;
export const STUDENT_DOCUMENT_ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;
export type StudentDocumentMimeType =
  (typeof STUDENT_DOCUMENT_ALLOWED_MIME_TYPES)[number];

export const STUDENT_DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png";
export const STUDENT_DOCUMENT_FORMAT_LABEL = "PDF, JPG, atau PNG (maks. 2 MB)";
export const STUDENT_DOCUMENT_FILENAME_MAX = 180;

const EXTENSION_MIME_MAP: Record<string, StudentDocumentMimeType> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

export interface StudentApplicationDocument {
  id: string;
  applicationId: string;
  unit: VerifierUnit;
  requirementIndex: number;
  requirementName: string;
  fileName: string;
  mimeType: StudentDocumentMimeType;
  sizeBytes: number;
  uploadedAt: string;
  /** Goes up by one each time a rejected file is replaced. */
  version: number;
}

/** A file stored on the server that the student has not sent yet. */
export type StudentDraftDocument = Omit<StudentApplicationDocument, "applicationId" | "version">;

/** A file the student has to replace before the unit can be sent again. */
export interface StudentRejectedRequirement {
  unit: VerifierUnit;
  requirementIndex: number;
  reason: string;
  reviewedAt: string | null;
  /** The replacement uploaded so far. */
  draft: StudentDraftDocument | null;
}

export interface StudentRevisionReceipt {
  applicationId: string;
  unit: VerifierUnit;
  status: "menunggu";
  resubmittedAt: string;
}

export interface StudentOpenPeriod {
  id: string;
  code: string;
  name: string;
  startsAt: string | null;
  endsAt: string | null;
  requirements: PeriodRequirements;
  alreadySubmitted: boolean;
  drafts: StudentDraftDocument[];
}

/** The next period with an opening date that has not come yet. */
export type StudentUpcomingPeriod = Pick<StudentOpenPeriod, "id" | "code" | "name" | "endsAt"> & { startsAt: string };

/** Files uploaded for a period that is not open and that were never sent. */
export interface StudentClosedDrafts {
  periodId: string;
  periodName: string;
  fileCount: number;
}

/** A decision, a resend, or a change to the whole application (no unit). Who did it and their email stay out. */
export interface StudentApplicationActivity {
  id: string;
  unit: VerifierUnit | null;
  eventType: ApplicationVerificationEventType;
  createdAt: string;
}

export interface StudentSubmittedApplication {
  id: string;
  periodId: string;
  periodCode: string;
  periodName: string;
  periodEndsAt: string | null;
  /** False once the period has closed, every unit has approved, or the application was stopped. */
  canRevise: boolean;
  submittedAt: string;
  completedAt: string | null;
  stoppedAt: string | null;
  /** Filled while the application is stopped. */
  stopReason: string | null;
  requirementsSnapshot: PeriodRequirements;
  progress: ApplicationProgressSummary;
  units: UnitReviewState[];
  documents: StudentApplicationDocument[];
  rejectedRequirements: StudentRejectedRequirement[];
  /** The latest five, newest first. */
  activities: StudentApplicationActivity[];
}

export interface StudentApplicationOverview {
  isOpen: boolean;
  openPeriods: StudentOpenPeriod[];
  upcomingPeriod: StudentUpcomingPeriod | null;
  closedDrafts: StudentClosedDrafts[];
  applications: StudentSubmittedApplication[];
}

export interface RequirementSlot {
  key: string;
  unit: VerifierUnit;
  index: number;
  name: string;
  instructions: string;
}

export function requirementFieldKey(unit: VerifierUnit, index: number): string {
  return `${unit}:${index}`;
}

export function flattenPeriodRequirements(
  requirements: PeriodRequirements
): RequirementSlot[] {
  const slots: RequirementSlot[] = [];
  for (const unit of VERIFIER_UNITS) {
    const items = requirements[unit] ?? [];
    items.forEach((item, index) => {
      slots.push({
        key: requirementFieldKey(unit, index),
        unit,
        index,
        name: item.name,
        instructions: item.instructions,
      });
    });
  }
  return slots;
}

/**
 * True while this application keeps the student from sending a new one. A rejected application that can no
 * longer be repaired makes room: it stops when the new one is sent. The server applies the same rule.
 */
export function blocksNewApplication({ stoppedAt, canRevise, progress }: Pick<StudentSubmittedApplication, "stoppedAt" | "canRevise" | "progress">): boolean {
  return !stoppedAt && !(progress.overallStatus === "ditolak" && !canRevise);
}

/** Active applications that stop by themselves when the student sends a new one. */
export function stuckApplications(applications: readonly StudentSubmittedApplication[]): StudentSubmittedApplication[] {
  return applications.filter((application) => !application.stoppedAt && !blocksNewApplication(application));
}

/** Repairs the student can still send. A rejected unit without a rejected file counts as one. */
export function countPendingRevisions(applications: readonly StudentSubmittedApplication[]): number {
  let total = 0;
  for (const application of applications) {
    if (!application.canRevise) continue;
    for (const { unit, status } of application.units) {
      if (status !== "ditolak") continue;
      total += Math.max(1, application.rejectedRequirements.filter((item) => item.unit === unit).length);
    }
  }
  return total;
}

/** The same change the server just stored, so the page updates without loading everything again. */
export function applyResubmission(
  application: StudentSubmittedApplication,
  receipt: StudentRevisionReceipt,
  drafts: Readonly<Record<string, StudentDraftDocument>>
): StudentSubmittedApplication {
  const draftFor = (unit: VerifierUnit, index: number) => drafts[requirementFieldKey(unit, index)] ?? null;
  const replaced = application.rejectedRequirements.filter((item) => item.unit === receipt.unit);
  const units = application.units.map((review) => review.unit !== receipt.unit ? review : {
    ...review, status: receipt.status, note: null, reviewerName: null, decidedAt: null,
    resubmittedAt: receipt.resubmittedAt, revisionCount: review.revisionCount + 1,
  });
  return {
    ...application,
    units,
    progress: deriveApplicationProgress(units),
    documents: application.documents.map((document) => {
      const draft = replaced.some((item) => item.unit === document.unit && item.requirementIndex === document.requirementIndex)
        ? draftFor(document.unit, document.requirementIndex) : null;
      return draft ? { ...document, ...draft, version: document.version + 1 } : document;
    }),
    rejectedRequirements: application.rejectedRequirements
      .filter((item) => item.unit !== receipt.unit)
      .map((item) => ({ ...item, draft: draftFor(item.unit, item.requirementIndex) })),
  };
}

export function normalizeDocumentFileName(fileName: string): string {
  const baseName = fileName.split(/[\\/]/).pop() ?? "";
  const sanitized = Array.from(baseName)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();

  if (!sanitized) return "dokumen";
  if (sanitized.length <= STUDENT_DOCUMENT_FILENAME_MAX) return sanitized;

  const lastDot = sanitized.lastIndexOf(".");
  if (lastDot > 0 && sanitized.length - lastDot <= 10) {
    const ext = sanitized.slice(lastDot);
    const stem = sanitized.slice(0, STUDENT_DOCUMENT_FILENAME_MAX - ext.length);
    return `${stem}${ext}`;
  }
  return sanitized.slice(0, STUDENT_DOCUMENT_FILENAME_MAX);
}

export function normalizeDeclaredMimeType(
  mimeType: string
): StudentDocumentMimeType | null {
  const normalized = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (normalized === "image/jpg") return "image/jpeg";
  if (
    (STUDENT_DOCUMENT_ALLOWED_MIME_TYPES as ReadonlyArray<string>).includes(
      normalized
    )
  ) {
    return normalized as StudentDocumentMimeType;
  }
  return null;
}

export function extractDocumentExtension(fileName: string): string {
  const normalized = normalizeDocumentFileName(fileName);
  const dot = normalized.lastIndexOf(".");
  if (dot <= 0 || dot === normalized.length - 1) return "";
  return normalized.slice(dot + 1).toLowerCase();
}

/**
 * Validates client/server file metadata before reading bytes.
 * Returns null if valid, or an Indonesian user-facing validation message.
 */
export function validateDocumentFileMeta(file: {
  name: string;
  type: string;
  size: number;
}): string | null {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return "File berkas tidak boleh kosong.";
  }
  if (file.size > STUDENT_DOCUMENT_MAX_BYTES) {
    return "Ukuran file maksimal 2 MB.";
  }

  const ext = extractDocumentExtension(file.name);
  const mimeFromExt = ext ? EXTENSION_MIME_MAP[ext] ?? null : null;
  if (ext && !mimeFromExt) {
    return `Format file tidak didukung. Gunakan ${STUDENT_DOCUMENT_FORMAT_LABEL}.`;
  }

  const rawType = file.type.trim();
  if (rawType) {
    const declaredMime = normalizeDeclaredMimeType(rawType);
    if (!declaredMime) {
      return `Format file tidak didukung. Gunakan ${STUDENT_DOCUMENT_FORMAT_LABEL}.`;
    }
    if (mimeFromExt && mimeFromExt !== declaredMime) {
      return "Ekstensi file tidak sesuai dengan jenis berkas.";
    }
  } else if (!mimeFromExt) {
    return `Format file tidak didukung. Gunakan ${STUDENT_DOCUMENT_FORMAT_LABEL}.`;
  }

  return null;
}

/**
 * Inspects file magic bytes to ensure uploaded payloads are genuine PDF, JPEG, or PNG files.
 */
export function detectDocumentMimeFromBytes(
  bytes: Uint8Array
): StudentDocumentMimeType | null {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  return null;
}

export function formatDocumentSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}
