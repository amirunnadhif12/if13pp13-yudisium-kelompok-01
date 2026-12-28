import type {
  ApplicationProgressSummary,
  UnitReviewState,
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
}

/** A file stored on the server for a period the student has not submitted yet. */
export type StudentDraftDocument = Omit<StudentApplicationDocument, "applicationId">;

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

export interface StudentSubmittedApplication {
  id: string;
  periodId: string;
  periodCode: string;
  periodName: string;
  submittedAt: string;
  completedAt: string | null;
  requirementsSnapshot: PeriodRequirements;
  progress: ApplicationProgressSummary;
  units: UnitReviewState[];
  documents: StudentApplicationDocument[];
}

export interface StudentApplicationOverview {
  isOpen: boolean;
  openPeriods: StudentOpenPeriod[];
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
