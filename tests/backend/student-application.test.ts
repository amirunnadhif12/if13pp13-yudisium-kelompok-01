import assert from "node:assert/strict";
import test from "node:test";
import { VERIFIER_UNITS } from "../../src/lib/auth-types";
import {
  detectDocumentMimeFromBytes,
  flattenPeriodRequirements,
  normalizeDocumentFileName,
  requirementFieldKey,
  STUDENT_DOCUMENT_MAX_BYTES,
  validateDocumentFileMeta,
} from "../../src/lib/student-applications";
import { HttpError } from "../../src/server/auth/http";
import { validateUploadedDocuments } from "../../src/server/yudisium/student-submission";
import { assertContract } from "./api-contract";

const PDF_BYTES = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "utf8");
const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

test("validateDocumentFileMeta accepts valid PDF/JPG/PNG and rejects unsupported or oversized files", () => {
  assert.equal(
    validateDocumentFileMeta({
      name: "transkrip.pdf",
      type: "application/pdf",
      size: 1024,
    }),
    null
  );
  assert.equal(
    validateDocumentFileMeta({
      name: "foto.jpg",
      type: "image/jpeg",
      size: 1024,
    }),
    null
  );
  assert.equal(
    validateDocumentFileMeta({
      name: "bukti.png",
      type: "image/png",
      size: STUDENT_DOCUMENT_MAX_BYTES,
    }),
    null
  );

  assert.ok(
    validateDocumentFileMeta({
      name: "empty.pdf",
      type: "application/pdf",
      size: 0,
    })
  );
  assert.ok(
    validateDocumentFileMeta({
      name: "oversized.pdf",
      type: "application/pdf",
      size: STUDENT_DOCUMENT_MAX_BYTES + 1,
    })
  );
  assert.ok(
    validateDocumentFileMeta({
      name: "malware.exe",
      type: "application/x-msdownload",
      size: 512,
    })
  );
  assert.ok(
    validateDocumentFileMeta({
      name: "spoofed.exe",
      type: "application/pdf",
      size: 512,
    })
  );
});

test("detectDocumentMimeFromBytes identifies PDF, PNG, JPEG and rejects disguised binaries", () => {
  assert.equal(detectDocumentMimeFromBytes(PDF_BYTES), "application/pdf");
  assert.equal(detectDocumentMimeFromBytes(PNG_BYTES), "image/png");
  assert.equal(detectDocumentMimeFromBytes(JPEG_BYTES), "image/jpeg");
  assert.equal(
    detectDocumentMimeFromBytes(Buffer.from("MZ\x90\x00executable")),
    null
  );
});

test("normalizeDocumentFileName strips traversal paths and control characters", () => {
  assert.equal(
    normalizeDocumentFileName("../../folder\\bukti\u0007   ukt.pdf"),
    "bukti ukt.pdf"
  );
  assert.equal(normalizeDocumentFileName("   "), "dokumen");
});

test("validateUploadedDocuments enforces completeness, rejects spoofed PDF content, and maps slots in unit order", () => {
  const requirements = {
    keuangan: [{ name: "Bukti Lunas UKT", instructions: "Unggah PDF UKT" }],
    perpustakaan: [
      { name: "Surat Bebas Pustaka", instructions: "Unggah surat" },
    ],
  };

  const slots = flattenPeriodRequirements(requirements);
  assert.deepEqual(
    slots.map((slot) => slot.key),
    ["perpustakaan:0", "keuangan:0"]
  );

  // Missing required file -> VALIDATION_ERROR on keuangan:0
  assert.throws(
    () =>
      validateUploadedDocuments(requirements, [
        {
          slotKey: requirementFieldKey("perpustakaan", 0),
          fileName: "bebas-pustaka.pdf",
          declaredMimeType: "application/pdf",
          bytes: PDF_BYTES,
        },
      ]),
    (error: unknown) =>
      error instanceof HttpError &&
      error.code === "VALIDATION_ERROR" &&
      error.fields?.some((f) => f.field === "keuangan:0") === true
  );

  // Disguised executable claiming application/pdf -> VALIDATION_ERROR
  assert.throws(
    () =>
      validateUploadedDocuments(requirements, [
        {
          slotKey: "perpustakaan:0",
          fileName: "bebas-pustaka.pdf",
          declaredMimeType: "application/pdf",
          bytes: Buffer.from("MZnotapdf"),
        },
        {
          slotKey: "keuangan:0",
          fileName: "ukt.png",
          declaredMimeType: "image/png",
          bytes: PNG_BYTES,
        },
      ]),
    (error: unknown) =>
      error instanceof HttpError &&
      error.code === "VALIDATION_ERROR" &&
      error.fields?.some((f) => f.field === "perpustakaan:0") === true
  );

  // Valid submission across all slots succeeds
  const valid = validateUploadedDocuments(requirements, [
    {
      slotKey: "perpustakaan:0",
      fileName: "C:\\fakepath\\bebas-pustaka.pdf",
      declaredMimeType: "application/pdf",
      bytes: PDF_BYTES,
    },
    {
      slotKey: "keuangan:0",
      fileName: "bukti-ukt.jpg",
      declaredMimeType: "image/jpeg",
      bytes: JPEG_BYTES,
    },
  ]);

  assert.equal(valid.length, 2);
  assert.equal(valid[0]?.unit, "perpustakaan");
  assert.equal(valid[0]?.fileName, "bebas-pustaka.pdf");
  assert.equal(valid[1]?.unit, "keuangan");
  assert.equal(valid[1]?.mimeType, "image/jpeg");
});

test("student application & document OpenAPI contracts validate overview, submission, and 404 responses", async () => {
  const unitStatuses = {
    perpustakaan: "menunggu",
    akademik: "menunggu",
    kaprodi: "menunggu",
    keuangan: "menunggu",
    laboratorium: "menunggu",
    kemahasiswaan: "menunggu",
  };
  const units = VERIFIER_UNITS.map((unit) => ({
    unit,
    status: "menunggu",
    note: null,
    reviewerName: null,
    decidedAt: null,
    resubmittedAt: null,
    revisionCount: 0,
  }));
  const submittedApp = {
    id: "app-1",
    periodId: "period-1",
    periodCode: "2026-GASAL",
    periodName: "Yudisium Gasal 2026/2027",
    periodEndsAt: null,
    canRevise: true,
    submittedAt: "2026-12-20T12:00:00.000Z",
    completedAt: null,
    stoppedAt: null,
    stopReason: null,
    requirementsSnapshot: {
      perpustakaan: [{ name: "Bebas Pustaka", instructions: "Unggah PDF" }],
    },
    progress: {
      overallStatus: "menunggu",
      approvedCount: 0,
      pendingCount: 6,
      rejectedCount: 0,
      totalUnits: 6,
      unitStatuses,
    },
    units,
    documents: [
      {
        id: "doc-1",
        applicationId: "app-1",
        unit: "perpustakaan",
        requirementIndex: 0,
        requirementName: "Bebas Pustaka",
        fileName: "bebas-pustaka.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1234,
        uploadedAt: "2026-12-20T12:00:00.000Z",
        version: 1,
      },
    ],
    rejectedRequirements: [],
    activities: [{ id: "event-1", unit: "akademik", eventType: "approved", createdAt: "2026-12-21T12:00:00.000Z" }],
  };

  await assertContract(
    "/api/students/me/application",
    "GET",
    new Response(
      JSON.stringify({
        data: {
          isOpen: true,
          openPeriods: [
            {
              id: "period-1",
              code: "2026-GASAL",
              name: "Yudisium Gasal 2026/2027",
              startsAt: "2026-12-01T00:00:00.000Z",
              endsAt: "2027-01-31T23:59:59.000Z",
              requirements: {
                perpustakaan: [{ name: "Bebas Pustaka", instructions: "Unggah PDF" }],
              },
              alreadySubmitted: true,
              drafts: [],
            },
          ],
          upcomingPeriod: null,
          closedDrafts: [],
          applications: [submittedApp],
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }
    )
  );

  await assertContract(
    "/api/students/me/application",
    "POST",
    new Response(JSON.stringify({ data: submittedApp }), {
      status: 201,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    })
  );

  await assertContract(
    "/api/documents/{documentId}",
    "GET",
    new Response(
      JSON.stringify({
        error: {
          code: "DOCUMENT_NOT_FOUND",
          message: "Berkas pengajuan tidak ditemukan.",
          requestId: "req-1",
        },
      }),
      { status: 404, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }
    )
  );
});
