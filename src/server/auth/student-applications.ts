import { z } from "zod";
import {
  normalizeDocumentFileName,
  STUDENT_DOCUMENT_MAX_BYTES,
  type StudentRevisionReceipt,
} from "../../lib/student-applications";
import type { Database } from "../db";
import {
  deleteStudentDraftDocument,
  getAuthorizedDocumentContent,
  getStudentApplicationOverview,
  getStudentDraftContent,
  saveStudentDraftDocument,
  submitStudentApplicationWithDocuments,
  type UploadedRequirementFile,
} from "../yudisium/student-submission";
import { recordStudentResubmission } from "../yudisium/verification-history";
import type { AuthConfig } from "./config";
import { audit, endpoint, HttpError, ok, readInput, responseHeaders } from "./http";
import { canSubmitApplication, verifierUnits } from "./policy";
import { limitRequest } from "./rate-limit";
import { requireSession } from "./require-session";
import type { SessionService } from "./session";
import { emptyInput } from "./validation";

const MAX_MULTIPART_FILES = 64;
const MAX_SINGLE_UPLOAD_BUFFER_BYTES = 10 * 1024 * 1024;
// Room for the multipart headers around one file of the maximum size.
const MAX_DRAFT_BODY_BYTES = STUDENT_DOCUMENT_MAX_BYTES + 16 * 1024;
const DOCUMENT_PATH_PREFIX = "/api/documents/";
const DRAFT_PATH_PREFIX = "/api/students/me/drafts/";
export const studentRevisionInput = z.strictObject({
  applicationId: z.string().trim().min(1).max(128).refine((value) => !value.includes("\0")),
  unit: z.enum(verifierUnits),
});
export const documentQuery = z.strictObject({ download: z.literal("1").optional() });

function extractDocumentId(request: Request, prefix = DOCUMENT_PATH_PREFIX): string {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith(prefix)) {
    throw new HttpError("VALIDATION_ERROR");
  }
  const encoded = pathname.slice(prefix.length);
  let decoded = "";
  try {
    decoded = decodeURIComponent(encoded);
  } catch {
    throw new HttpError("VALIDATION_ERROR");
  }
  const trimmed = decoded.trim();
  if (
    !trimmed ||
    trimmed.length > 128 ||
    trimmed.includes("/") ||
    trimmed.includes("\0")
  ) {
    throw new HttpError("VALIDATION_ERROR");
  }
  return trimmed;
}

function contentDispositionHeader(fileName: string, download: boolean): string {
  const normalized = normalizeDocumentFileName(fileName);
  const asciiFallback =
    normalized.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") ||
    "dokumen";
  const encoded = encodeURIComponent(normalized);
  return `${download ? "attachment" : "inline"}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

function documentResponse(
  doc: { fileName: string; mimeType: string; sizeBytes: number; content: Buffer },
  download: boolean
) {
  const headers = new Headers({
    "Content-Type": doc.mimeType,
    "Content-Length": String(doc.sizeBytes),
    "Content-Disposition": contentDispositionHeader(doc.fileName, download),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  const { buffer, byteOffset, byteLength } = doc.content;
  const body = buffer instanceof ArrayBuffer
    ? new Uint8Array(buffer, byteOffset, byteLength)
    : new Uint8Array(doc.content);
  return new Response(body, { status: 200, headers });
}

function isDownload(request: Request) {
  const params = new URL(request.url).searchParams;
  const input = documentQuery.safeParse(Object.fromEntries(params));
  if (!input.success || params.size > 1) throw new HttpError("VALIDATION_ERROR");
  return input.data.download === "1";
}

function requireMultipart(request: Request, origin: string) {
  if (request.headers.get("origin") !== origin) {
    throw new HttpError("CSRF_ORIGIN_REJECTED");
  }
  const contentType =
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (contentType !== "multipart/form-data") {
    throw new HttpError("UNSUPPORTED_MEDIA_TYPE");
  }
}

function readPeriodId(formData: FormData) {
  const raw = formData.get("periodId");
  const periodId = typeof raw === "string" ? raw.trim() : "";
  if (!periodId || periodId.length > 128 || periodId.includes("\0")) {
    throw new HttpError("VALIDATION_ERROR", [
      { field: "periodId", message: "Pilih periode yudisium yang valid." },
    ]);
  }
  return periodId;
}

/** Stops reading once the body is larger than one file can be, then parses the form. */
async function readDraftForm(request: Request): Promise<FormData> {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError("BAD_REQUEST");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_DRAFT_BODY_BYTES) {
        void reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
    }
  } catch {
    throw new HttpError("BAD_REQUEST");
  } finally {
    reader.releaseLock();
  }
  if (size > MAX_DRAFT_BODY_BYTES) {
    throw new HttpError("VALIDATION_ERROR", [
      { field: "file", message: "Ukuran file maksimal 2 MB." },
    ]);
  }
  try {
    return await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": request.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    throw new HttpError("BAD_REQUEST");
  }
}

export function createStudentApplicationRoutes(
  db: Database,
  config: AuthConfig,
  auth: SessionService
) {
  return {
    studentApplicationOverview: endpoint(async (request) => {
      const { principal } = await requireSession(
        auth,
        request.headers,
        "mahasiswa"
      );
      if (principal.role !== "mahasiswa" || !principal.profileComplete) {
        throw new HttpError("FORBIDDEN");
      }
      return ok(await getStudentApplicationOverview(db, principal.id));
    }),

    submitStudentApplication: endpoint(async (request, requestId) => {
      requireMultipart(request, config.origin);

      const { principal } = await requireSession(
        auth,
        request.headers,
        "mahasiswa"
      );
      if (!canSubmitApplication(principal, principal.id)) {
        throw new HttpError("FORBIDDEN");
      }

      await limitRequest(
        db,
        config,
        request.headers,
        "student-application",
        principal.id
      );

      let formData: FormData;
      try {
        formData = await request.formData();
      } catch {
        throw new HttpError("BAD_REQUEST");
      }

      const periodId = readPeriodId(formData);

      const files: UploadedRequirementFile[] = [];
      const oversizedErrors: Array<{ field: string; message: string }> = [];

      for (const [fieldKey, value] of formData.entries()) {
        if (fieldKey === "periodId") continue;
        if (!fieldKey.startsWith("file:") || typeof value === "string") {
          throw new HttpError("VALIDATION_ERROR", [
            { field: fieldKey, message: "Field pengajuan tidak dikenali." },
          ]);
        }
        if (files.length + oversizedErrors.length >= MAX_MULTIPART_FILES) {
          throw new HttpError("BAD_REQUEST");
        }
        const slotKey = fieldKey.slice("file:".length);
        if (value.size > MAX_SINGLE_UPLOAD_BUFFER_BYTES) {
          oversizedErrors.push({
            field: slotKey,
            message: `Ukuran file maksimal ${Math.round(STUDENT_DOCUMENT_MAX_BYTES / (1024 * 1024))} MB.`,
          });
          continue;
        }
        files.push({
          slotKey,
          fileName: value.name || "dokumen",
          declaredMimeType: value.type || "",
          bytes: Buffer.from(await value.arrayBuffer()),
        });
      }

      if (oversizedErrors.length > 0) {
        throw new HttpError("VALIDATION_ERROR", oversizedErrors);
      }

      const submitted = await submitStudentApplicationWithDocuments(db, {
        studentId: principal.id,
        periodId,
        files,
      });

      audit("STUDENT_APPLICATION_SUBMITTED", requestId, principal.id);
      return ok(submitted, 201);
    }),

    submitStudentRevision: endpoint(async (request, requestId) => {
      const input = await readInput(request, config.origin, studentRevisionInput);
      const { principal } = await requireSession(auth, request.headers, "mahasiswa");
      if (!canSubmitApplication(principal, principal.id)) throw new HttpError("FORBIDDEN");
      await limitRequest(db, config, request.headers, "student-revision", principal.id, 30);
      const event = await recordStudentResubmission(db, { ...input, studentId: principal.id });
      audit("STUDENT_REVISION_SUBMITTED", requestId, principal.id);
      return ok({
        applicationId: event.applicationId,
        unit: event.unit,
        status: "menunggu",
        resubmittedAt: event.createdAt,
      } satisfies StudentRevisionReceipt, 201);
    }),

    applicationDocument: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers);
      const documentId = extractDocumentId(request);
      const download = isDownload(request);
      const doc = await getAuthorizedDocumentContent(db, principal, documentId);
      if (!doc) {
        throw new HttpError("DOCUMENT_NOT_FOUND");
      }

      return documentResponse(doc, download);
    }),

    saveStudentDraft: endpoint(async (request) => {
      requireMultipart(request, config.origin);
      const { principal } = await requireSession(auth, request.headers, "mahasiswa");
      if (!canSubmitApplication(principal, principal.id)) throw new HttpError("FORBIDDEN");
      // Each file is its own request here, so one full form with replacements must fit in the window.
      await limitRequest(db, config, request.headers, "student-draft", principal.id, 120);

      const formData = await readDraftForm(request);
      const periodId = readPeriodId(formData);
      const slotKey = formData.get("slot");
      const file = formData.get("file");
      if (typeof slotKey !== "string" || !slotKey || slotKey.length > 64 || !file || typeof file === "string") {
        throw new HttpError("VALIDATION_ERROR");
      }
      return ok(await saveStudentDraftDocument(db, {
        studentId: principal.id,
        periodId,
        file: {
          slotKey,
          fileName: file.name || "dokumen",
          declaredMimeType: file.type || "",
          bytes: Buffer.from(await file.arrayBuffer()),
        },
      }));
    }),

    studentDraft: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers, "mahasiswa");
      const draftId = extractDocumentId(request, DRAFT_PATH_PREFIX);
      const download = isDownload(request);
      const draft = await getStudentDraftContent(db, principal.id, draftId);
      if (!draft) throw new HttpError("DOCUMENT_NOT_FOUND");
      return documentResponse(draft, download);
    }),

    deleteStudentDraft: endpoint(async (request) => {
      await readInput(request, config.origin, emptyInput);
      const { principal } = await requireSession(auth, request.headers, "mahasiswa");
      const draftId = extractDocumentId(request, DRAFT_PATH_PREFIX);
      if (!await deleteStudentDraftDocument(db, principal.id, draftId)) {
        throw new HttpError("DOCUMENT_NOT_FOUND");
      }
      return new Response(null, { status: 204, headers: responseHeaders() });
    }),
  };
}
