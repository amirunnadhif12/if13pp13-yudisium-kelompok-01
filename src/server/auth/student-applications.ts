import { z } from "zod";
import {
  normalizeDocumentFileName,
  STUDENT_DOCUMENT_MAX_BYTES,
} from "../../lib/student-applications";
import type { Database } from "../db";
import {
  getAuthorizedDocumentContent,
  getStudentApplicationOverview,
  submitStudentApplicationWithDocuments,
  type UploadedRequirementFile,
} from "../yudisium/student-submission";
import type { AuthConfig } from "./config";
import { audit, endpoint, HttpError, ok } from "./http";
import { canSubmitApplication } from "./policy";
import { limitRequest } from "./rate-limit";
import { requireSession } from "./require-session";
import type { SessionService } from "./session";

const MAX_MULTIPART_FILES = 64;
const MAX_SINGLE_UPLOAD_BUFFER_BYTES = 10 * 1024 * 1024;
const DOCUMENT_PATH_PREFIX = "/api/documents/";
export const documentQuery = z.strictObject({ download: z.literal("1").optional() });

function extractDocumentId(request: Request): string {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith(DOCUMENT_PATH_PREFIX)) {
    throw new HttpError("VALIDATION_ERROR");
  }
  const encoded = pathname.slice(DOCUMENT_PATH_PREFIX.length);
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
      if (request.headers.get("origin") !== config.origin) {
        throw new HttpError("CSRF_ORIGIN_REJECTED");
      }
      const contentType =
        request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ??
        "";
      if (contentType !== "multipart/form-data") {
        throw new HttpError("UNSUPPORTED_MEDIA_TYPE");
      }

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

      const rawPeriodId = formData.get("periodId");
      const periodId =
        typeof rawPeriodId === "string" ? rawPeriodId.trim() : "";
      if (!periodId || periodId.length > 128 || periodId.includes("\0")) {
        throw new HttpError("VALIDATION_ERROR", [
          { field: "periodId", message: "Pilih periode yudisium yang valid." },
        ]);
      }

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

    applicationDocument: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers);
      const documentId = extractDocumentId(request);
      const params = new URL(request.url).searchParams;
      const input = documentQuery.safeParse(Object.fromEntries(params));
      if (!input.success || params.size > 1) throw new HttpError("VALIDATION_ERROR");
      const doc = await getAuthorizedDocumentContent(db, principal, documentId);
      if (!doc) {
        throw new HttpError("DOCUMENT_NOT_FOUND");
      }

      const headers = new Headers({
        "Content-Type": doc.mimeType,
        "Content-Length": String(doc.sizeBytes),
        "Content-Disposition": contentDispositionHeader(doc.fileName, input.data.download === "1"),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });

      const { buffer, byteOffset, byteLength } = doc.content;
      const body = buffer instanceof ArrayBuffer
        ? new Uint8Array(buffer, byteOffset, byteLength)
        : new Uint8Array(doc.content);
      return new Response(body, { status: 200, headers });
    }),
  };
}
