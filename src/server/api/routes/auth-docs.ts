import { createRoute, type OpenAPIHono, type RouteConfig, z } from "@hono/zod-openapi";
import {
  APPLICATION_OVERALL_STATUSES,
  APPLICATION_UNIT_STATUSES,
  APPLICATION_VERIFICATION_ACTOR_ROLES,
  APPLICATION_VERIFICATION_EVENT_TYPES,
} from "../../../lib/admin-applications";
import { ADMIN_LINKED_PROVIDERS } from "../../../lib/admin-users";
import { STUDENT_DOCUMENT_ALLOWED_MIME_TYPES } from "../../../lib/student-applications";
import { REQUIREMENT_INSTRUCTIONS_MAX, REQUIREMENT_NAME_MAX, REQUIREMENTS_PER_UNIT } from "../../../lib/yudisium-requirements";
import {
  adminApplicationDetailQuery,
  adminApplicationHistoryQuery,
  adminApplicationQuery,
  reactivateApplicationInput,
  stopApplicationsInput,
} from "../../auth/admin-applications";
import { accountContactInput, changePasswordInput } from "../../auth/account-settings";
import { adminAccountActionInput, adminAssignmentInput, adminCreateInput, adminUserDetailQuery, adminUserQuery } from "../../auth/admin-users";
import { errors } from "../../auth/http";
import { adminDashboardQuery, adminDashboardResponse } from "../../auth/admin-dashboard";
import { documentQuery, studentRevisionInput } from "../../auth/student-applications";
import { saveRequirementsInput, verifierChecklistQuery } from "../../auth/yudisium-requirements";
import {
  verifierApplicationsQuery, verifierApplicationsResponse, verifierApplicationDetailQuery,
  verifierApplicationDetailResponse, verifierDecisionInput, verifierDecisionResponse, requirementReviewInput, verifierRequirementReviewResponse,
} from "../../auth/verifier-applications";
import { roles, verifierUnits } from "../../auth/policy";
import { emailCodeInput, emptyInput, linkInput, requestPasswordResetInput, resetPasswordInput, signInInput, signUpInput, studentProfileInput } from "../../auth/validation";
import { authorizationStart, callbackQuery, currentUser, errorBody, signUpResult } from "../schemas/auth";

const noStore = { "Cache-Control": { required: true, schema: { type: "string" as const, const: "no-store" } } };
const cookie = {
  "Set-Cookie": { schema: { type: "string" as const }, description: "Cookie sesi atau state OAuth sesuai hasil operasi." },
};

const originParameter = {
  name: "Origin", in: "header" as const, required: true, schema: { type: "string" as const, format: "uri" },
  description: "Origin dikirim oleh browser dan harus sama dengan origin aplikasi.",
};
const session = { sessionCookie: [] };

function json<T extends z.ZodType>(body: T) {
  return { "application/json": { schema: body } };
}

function request(body: z.ZodType): RouteConfig["request"] {
  return { body: { required: true, content: json(body) } };
}

function success(description: string, body: z.ZodType, setCookie = false) {
  return {
    description, headers: { ...noStore, ...(setCookie ? cookie : {}) },
    content: json(z.strictObject({ data: body })),
  };
}

function failure(first: keyof typeof errors, ...more: (keyof typeof errors)[]) {
  return {
    description: [first, ...more].map((code) => errors[code][1]).join(" "),
    headers: {
      ...noStore,
      ...(first === "RATE_LIMITED" ? {
        "Retry-After": { required: true, schema: { type: "integer" as const, minimum: 1 }, description: "Detik sebelum percobaan berikutnya." },
      } : {}),
    },
    content: json(errorBody(first, ...more)),
  };
}

const throttled = failure("RATE_LIMITED");
const unavailable = failure("SERVICE_UNAVAILABLE");
const missingSession = failure("UNAUTHENTICATED");
const adminUser = z.strictObject({
  id: z.string(),
  name: z.string(),
  email: z.email(),
  role: z.enum(roles),
  verifierUnit: z.enum(verifierUnits).nullable(),
  verifierStudyProgramCode: z.string().nullable(),
  emailVerified: z.boolean(),
  frozen: z.boolean(),
  profileComplete: z.boolean().nullable(),
  updatedAt: z.iso.datetime(),
}).openapi("AdminUser");
const adminUserListItem = z.strictObject({
  ...adminUser.shape,
  avatarUrl: z.string().nullable(),
  linkedProviders: z.array(z.enum(ADMIN_LINKED_PROVIDERS)),
  lastSignInAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
}).openapi("AdminUserListItem");
const accessChange = z.strictObject({
  id: z.string(), actorName: z.string(), createdAt: z.iso.datetime(),
  action: z.enum(["assignment", "freeze", "unfreeze", "delete"]), reason: z.string().nullable(),
  previousRole: z.enum(roles), previousUnit: z.enum(verifierUnits).nullable(), previousStudyProgramCode: z.string().nullable(),
  nextRole: z.enum(roles), nextUnit: z.enum(verifierUnits).nullable(), nextStudyProgramCode: z.string().nullable(),
}).openapi("AdminUserAccessChange");
const adminPeriodOption = z.strictObject({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  isActive: z.boolean(),
}).openapi("AdminPeriodOption");
const unitStatusEnum = z.enum(APPLICATION_UNIT_STATUSES);
const unitStatusesMap = z.strictObject({
  perpustakaan: unitStatusEnum,
  akademik: unitStatusEnum,
  kaprodi: unitStatusEnum,
  keuangan: unitStatusEnum,
  laboratorium: unitStatusEnum,
  kemahasiswaan: unitStatusEnum,
});
const adminApplicationListItem = z.strictObject({
  id: z.string(),
  studentId: z.string(),
  studentName: z.string(),
  nim: z.string(),
  studyProgramCode: z.string(),
  periodId: z.string(),
  periodCode: z.string(),
  periodName: z.string(),
  overallStatus: z.enum(APPLICATION_OVERALL_STATUSES),
  approvedCount: z.number().int(),
  pendingCount: z.number().int(),
  rejectedCount: z.number().int(),
  totalUnits: z.number().int(),
  unitStatuses: unitStatusesMap,
  submittedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  stoppedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
}).openapi("AdminApplicationListItem");
const adminApplicationUnitReview = z.strictObject({
  unit: z.enum(verifierUnits),
  status: unitStatusEnum,
  note: z.string().nullable(),
  reviewerName: z.string().nullable(),
  decidedAt: z.iso.datetime().nullable(),
  resubmittedAt: z.iso.datetime().nullable(),
  revisionCount: z.number().int(),
}).openapi("AdminApplicationUnitReview");
const adminApplicationDetail = z.strictObject({
  ...adminApplicationListItem.shape,
  stop: z.strictObject({
    at: z.iso.datetime(), reason: z.string(), actorName: z.string(), actorRole: z.enum(["admin", "mahasiswa"]),
  }).nullable(),
  otherActive: z.strictObject({ id: z.string(), periodName: z.string() }).nullable(),
  studentEmail: z.email(),
  studentAvatarUrl: z.string().nullable(),
  units: z.array(adminApplicationUnitReview),
  permissions: z.strictObject({
    canReadSummary: z.boolean(),
    canReadDocuments: z.boolean(),
    canDecide: z.boolean(),
  }),
}).openapi("AdminApplicationDetail");
const adminApplicationVerificationEvent = z.strictObject({
  id: z.string(),
  applicationId: z.string(),
  unit: z.enum(verifierUnits).nullable(),
  eventType: z.enum(APPLICATION_VERIFICATION_EVENT_TYPES),
  decisionStatus: unitStatusEnum.nullable(),
  reason: z.string().nullable(),
  actorId: z.string().nullable(),
  actorName: z.string(),
  actorEmail: z.email().nullable(),
  actorRole: z.enum(APPLICATION_VERIFICATION_ACTOR_ROLES),
  createdAt: z.iso.datetime(),
}).openapi("AdminApplicationVerificationEvent");
const adminApplicationHistory = z.strictObject({
  applicationId: z.string(),
  unit: z.enum(verifierUnits).nullable(),
  events: z.array(adminApplicationVerificationEvent),
});
const accountSettings = z.strictObject({
  phone: z.string().nullable(),
  avatarUpdatedAt: z.iso.datetime().nullable(),
  nim: z.string().nullable(),
  studyProgramCode: z.string().nullable(),
}).openapi("AccountSettings");
const avatarContent = {
  "image/jpeg": { schema: { type: "string" as const, format: "binary" } },
  "image/png": { schema: { type: "string" as const, format: "binary" } },
};
const writeErrors = {
  400: failure("BAD_REQUEST"),
  403: failure("CSRF_ORIGIN_REJECTED"),
  415: failure("UNSUPPORTED_MEDIA_TYPE"),
  422: failure("VALIDATION_ERROR"),
  429: throttled,
  503: unavailable,
};
const requirementList = z.array(z.strictObject({
  name: z.string().min(1).max(REQUIREMENT_NAME_MAX),
  instructions: z.string().min(1).max(REQUIREMENT_INSTRUCTIONS_MAX),
})).max(REQUIREMENTS_PER_UNIT);
const requirementGroups = z.partialRecord(z.enum(verifierUnits), requirementList);
const adminRequirements = z.strictObject({
  requirements: requirementGroups, updatedAt: z.iso.datetime(), locked: z.boolean(),
});
const studentApplicationDocument = z.strictObject({
  id: z.string(),
  applicationId: z.string(),
  unit: z.enum(verifierUnits),
  requirementIndex: z.number().int().nonnegative(),
  requirementName: z.string(),
  fileName: z.string(),
  mimeType: z.enum(STUDENT_DOCUMENT_ALLOWED_MIME_TYPES),
  sizeBytes: z.number().int().positive(),
  uploadedAt: z.iso.datetime(),
  version: z.number().int().positive(),
}).openapi("StudentApplicationDocument");
const studentDraftDocument = studentApplicationDocument.omit({ applicationId: true, version: true }).openapi("StudentDraftDocument");
const studentRejectedRequirement = z.strictObject({
  unit: z.enum(verifierUnits),
  requirementIndex: z.number().int().nonnegative(),
  reason: z.string(),
  reviewedAt: z.iso.datetime().nullable(),
  draft: studentDraftDocument.nullable(),
}).openapi("StudentRejectedRequirement");
const studentRevisionReceipt = z.strictObject({
  applicationId: z.string(), unit: z.enum(verifierUnits), status: z.literal("menunggu"), resubmittedAt: z.iso.datetime(),
}).openapi("StudentRevisionReceipt");
const studentOpenPeriod = z.strictObject({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  requirements: requirementGroups,
  alreadySubmitted: z.boolean(),
  drafts: z.array(studentDraftDocument),
}).openapi("StudentOpenPeriod");
const studentUpcomingPeriod = z.strictObject({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().nullable(),
}).openapi("StudentUpcomingPeriod");
const studentClosedDrafts = z.strictObject({
  periodId: z.string(), periodName: z.string(), fileCount: z.number().int().positive(),
}).openapi("StudentClosedDrafts");
const studentApplicationActivity = z.strictObject({
  id: z.string(),
  unit: z.enum(verifierUnits).nullable(),
  eventType: z.enum(APPLICATION_VERIFICATION_EVENT_TYPES),
  createdAt: z.iso.datetime(),
}).openapi("StudentApplicationActivity");
const applicationProgressSummary = z.strictObject({
  overallStatus: z.enum(APPLICATION_OVERALL_STATUSES),
  approvedCount: z.number().int().nonnegative(),
  pendingCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative(),
  totalUnits: z.number().int().positive(),
  unitStatuses: unitStatusesMap,
}).openapi("ApplicationProgressSummary");
const studentSubmittedApplication = z.strictObject({
  id: z.string(),
  periodId: z.string(),
  periodCode: z.string(),
  periodName: z.string(),
  periodEndsAt: z.iso.datetime().nullable(),
  canRevise: z.boolean(),
  submittedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  stoppedAt: z.iso.datetime().nullable(),
  stopReason: z.string().nullable(),
  requirementsSnapshot: requirementGroups,
  progress: applicationProgressSummary,
  units: z.array(adminApplicationUnitReview),
  documents: z.array(studentApplicationDocument),
  rejectedRequirements: z.array(studentRejectedRequirement),
  activities: z.array(studentApplicationActivity).max(50),
}).openapi("StudentSubmittedApplication");
const studentApplicationOverview = z.strictObject({
  isOpen: z.boolean(),
  openPeriods: z.array(studentOpenPeriod),
  upcomingPeriod: studentUpcomingPeriod.nullable(),
  closedDrafts: z.array(studentClosedDrafts),
  applications: z.array(studentSubmittedApplication),
}).openapi("StudentApplicationOverview");
const requirementPageQuery = z.object({ page: z.coerce.number().int().min(1).max(10000).optional() });
const requirementReadErrors = {
  401: missingSession, 403: failure("FORBIDDEN"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
};

export function registerAuthDocs(registry: OpenAPIHono["openAPIRegistry"]) {
  registry.registerComponent("securitySchemes", "sessionCookie", {
    type: "apiKey",
    in: "cookie",
    name: "__Host-yudisium_session",
    description: "Cookie sesi HTTPS. Nama cookie di HTTP lokal adalah yudisium_session.",
  });

  // The registry generates docs without registering competing HTTP handlers in Hono.
  const operations = [
    createRoute({
      method: "get", path: "/admin/users", operationId: "listAdminUsers", tags: ["Admin"],
      summary: "Cari dan filter akun pengguna",
      security: [session],
      request: { query: adminUserQuery },
      responses: {
        200: success("Daftar akun, dua puluh per halaman.", z.strictObject({
          users: z.array(adminUserListItem), page: z.number().int(), total: z.number().int(), totalPages: z.number().int(),
        })),
        401: missingSession, 403: failure("FORBIDDEN"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "post", path: "/admin/users/create", operationId: "createAdminAccount", tags: ["Admin"],
      summary: "Tambahkan akun dengan kata sandi awal",
      description: "Pengguna memverifikasi email saat pertama kali masuk. Penugasan Kaprodi memerlukan Program Studi.",
      parameters: [originParameter], security: [session], request: request(adminCreateInput),
      responses: {
        201: success("Akun ditambahkan.", z.strictObject({ id: z.string() })),
        400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("FORBIDDEN", "CSRF_ORIGIN_REJECTED"),
        409: failure("EMAIL_ALREADY_REGISTERED"), 415: failure("UNSUPPORTED_MEDIA_TYPE"),
        422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "get", path: "/admin/users/detail", operationId: "getAdminUserDetail", tags: ["Admin"],
      summary: "Lihat detail akun dan riwayat perubahan akses",
      security: [session], request: { query: adminUserDetailQuery },
      responses: {
        200: success("Detail akun dan riwayat terbaru lebih dulu.", z.strictObject({
          ...adminUser.shape, accessChanges: z.array(accessChange),
        }).openapi("AdminUserDetail")),
        401: missingSession, 403: failure("FORBIDDEN"), 404: failure("ADMIN_USER_NOT_FOUND"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "patch", path: "/admin/users", operationId: "changeVerifierAssignment", tags: ["Admin"],
      summary: "Ubah role dan penugasan akun",
      description: "Admin dapat mengubah role semua akun. Penugasan Kaprodi memerlukan Program Studi. Perubahan dicatat dan mencabut sesi akun terkait.",
      parameters: [originParameter], security: [session], request: request(adminAssignmentInput),
      responses: {
        200: success("Penugasan tersimpan.", adminUser),
        400: failure("BAD_REQUEST"), 401: missingSession,
        403: failure("FORBIDDEN", "CSRF_ORIGIN_REJECTED"),
        404: failure("ADMIN_USER_NOT_FOUND"), 409: failure("ADMIN_USER_CHANGED"),
        415: failure("UNSUPPORTED_MEDIA_TYPE"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "post", path: "/admin/users", operationId: "manageAdminAccount", tags: ["Admin"],
      summary: "Nonaktifkan, aktifkan kembali, atau hapus akun",
      description: "Konfirmasi diperlukan untuk setiap tindakan. Nonaktifkan akses wajib menyertakan alasan.",
      parameters: [originParameter], security: [session], request: request(adminAccountActionInput),
      responses: {
        200: success("Tindakan akun selesai.", z.strictObject({ action: z.enum(["freeze", "unfreeze", "delete"]) })),
        400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("FORBIDDEN", "CSRF_ORIGIN_REJECTED"),
        404: failure("ADMIN_USER_NOT_FOUND"), 409: failure("ADMIN_USER_CHANGED"), 415: failure("UNSUPPORTED_MEDIA_TYPE"),
        422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "get", path: "/admin/applications", operationId: "listAdminApplications", tags: ["Admin"],
      summary: "Pantau daftar pengajuan yudisium lintas unit",
      description: "Cari berdasarkan nama atau NIM serta filter berdasarkan periode, Program Studi, dan status keseluruhan (menunggu, ditolak, lengkap, dihentikan, macet).",
      security: [session],
      request: { query: adminApplicationQuery },
      responses: {
        200: success("Daftar pengajuan lintas unit beserta progres enam unit.", z.strictObject({
          applications: z.array(adminApplicationListItem),
          periods: z.array(adminPeriodOption),
          page: z.number().int(),
          total: z.number().int(),
          totalPages: z.number().int(),
        })),
        401: missingSession, 403: failure("FORBIDDEN"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "get", path: "/admin/applications/detail", operationId: "getAdminApplicationDetail", tags: ["Admin"],
      summary: "Lihat detail ringkasan pengajuan dan status enam unit",
      description: "Menampilkan status Menunggu, Disetujui, atau Ditolak untuk setiap unit serta hak akses sesuai matriks RBAC.",
      security: [session],
      request: { query: adminApplicationDetailQuery },
      responses: {
        200: success("Detail pengajuan dan status keenam unit.", adminApplicationDetail),
        401: missingSession, 403: failure("FORBIDDEN"), 404: failure("ADMIN_APPLICATION_NOT_FOUND"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "post", path: "/admin/applications/stop", operationId: "stopAdminApplications", tags: ["Admin"],
      summary: "Hentikan satu sampai 20 pengajuan",
      description: "Keputusan unit dan berkas tidak berubah. Pengajuan yang datanya berubah, sudah dihentikan, atau tidak ditemukan dilewati dan disebutkan di hasil.",
      parameters: [originParameter], security: [session], request: request(stopApplicationsInput),
      responses: {
        200: success("Pengajuan yang dihentikan dan yang dilewati.", z.strictObject({
          stopped: z.array(z.string()),
          skipped: z.array(z.strictObject({ applicationId: z.string(), reason: z.enum(["changed", "already_stopped", "not_found"]) })),
        })),
        400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("FORBIDDEN", "CSRF_ORIGIN_REJECTED"),
        415: failure("UNSUPPORTED_MEDIA_TYPE"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "post", path: "/admin/applications/reactivate", operationId: "reactivateAdminApplication", tags: ["Admin"],
      summary: "Aktifkan lagi pengajuan yang dihentikan",
      description: "Ditolak bila mahasiswa sudah punya pengajuan aktif lain. Pengajuan yang sudah aktif tidak berubah.",
      parameters: [originParameter], security: [session], request: request(reactivateApplicationInput),
      responses: {
        200: success("Detail pengajuan terbaru.", adminApplicationDetail),
        400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("FORBIDDEN", "CSRF_ORIGIN_REJECTED"),
        404: failure("ADMIN_APPLICATION_NOT_FOUND"), 409: failure("APPLICATION_CHANGED", "ACTIVE_APPLICATION_EXISTS"),
        415: failure("UNSUPPORTED_MEDIA_TYPE"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "get", path: "/admin/applications/history", operationId: "getAdminApplicationHistory", tags: ["Admin"],
      summary: "Lihat riwayat kronologis keputusan verifikator pada pengajuan",
      description: "Menampilkan catatan kronologis append-only untuk keputusan disetujui, ditolak (beserta alasan), dan pengajuan ulang mahasiswa. Dapat difilter berdasarkan unit verifikator. Hanya dapat dibaca oleh Admin.",
      security: [session],
      request: { query: adminApplicationHistoryQuery },
      responses: {
        200: success("Riwayat peristiwa verifikasi pengajuan secara kronologis.", adminApplicationHistory),
        401: missingSession, 403: failure("FORBIDDEN"), 404: failure("ADMIN_APPLICATION_NOT_FOUND"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "post", path: "/auth/password/request-reset", operationId: "requestPasswordReset", tags: ["Autentikasi"],
      summary: "Minta tautan reset kata sandi",
      description: "Jeda lima menit per email. Setelah lima permintaan diterima, permintaan berikutnya baru tersedia delapan jam setelah permintaan kelima. SMTP mengirim tautan untuk akun dengan kata sandi lokal dan email terverifikasi.",
      parameters: [originParameter], security: [], request: request(requestPasswordResetInput),
      responses: { ...writeErrors, 202: success("Permintaan diterima.", z.strictObject({ accepted: z.literal(true) })) },
    }),
    createRoute({
      method: "post", path: "/auth/password/reset", operationId: "resetPassword", tags: ["Autentikasi"],
      summary: "Atur ulang kata sandi",
      description: "Tautan berlaku 30 menit, sekali pakai. Reset mencabut seluruh sesi akun. Kata sandi umum ditolak tanpa menghabiskan tautan.",
      parameters: [originParameter], security: [], request: request(resetPasswordInput),
      responses: {
        ...writeErrors,
        400: failure("BAD_REQUEST", "INVALID_RESET_LINK"),
        204: { description: "Kata sandi diperbarui.", headers: noStore },
      },
    }),
    createRoute({
      method: "post", path: "/auth/sign-up", operationId: "signUpStudent", tags: ["Autentikasi"],
      summary: "Daftar akun Mahasiswa",
      description: "Role ditetapkan server. Kata sandi umum ditolak. Akun publik baru harus memverifikasi email sebelum masuk. Cookie verifikasi mengikat browser ke akun yang baru dibuat.",
      parameters: [originParameter], security: [], request: request(signUpInput),
      responses: {
        ...writeErrors,
        201: success("Akun dibuat dan menunggu verifikasi email.", signUpResult, true),
        409: failure("EMAIL_ALREADY_REGISTERED"),
      },
    }),
    createRoute({
      method: "post", path: "/auth/sign-in", operationId: "signIn", tags: ["Autentikasi"],
      summary: "Masuk dengan email dan password",
      description: "Gunakan nextPath untuk navigasi. Email tak dikenal, password salah, dan akun tanpa password menerima pesan yang sama.",
      parameters: [originParameter], security: [], request: request(signInInput),
      responses: {
        ...writeErrors,
        200: success("Sesi dibuat dan akun aktif dikembalikan.", currentUser, true),
        401: failure("INVALID_CREDENTIALS"),
        403: { ...failure("CSRF_ORIGIN_REJECTED", "EMAIL_VERIFICATION_REQUIRED", "ACCOUNT_FROZEN"), headers: { ...noStore, ...cookie } },
      },
    }),
    createRoute({
      method: "post", path: "/auth/email/verify", operationId: "verifyRegistrationEmail", tags: ["Autentikasi"],
      summary: "Verifikasi email dengan kode enam digit",
      description: "Memerlukan cookie verifikasi dari Sign Up atau Sign In. Kode dipakai sekali dan verifikasi tidak menerbitkan sesi login.",
      parameters: [originParameter], security: [], request: request(emailCodeInput),
      responses: {
        ...writeErrors,
        200: success("Email terverifikasi.", z.strictObject({ email: z.email(), nextAction: z.literal("signIn") }), true),
        400: failure("BAD_REQUEST", "INVALID_EMAIL_CODE"),
        401: failure("EMAIL_VERIFICATION_SESSION_EXPIRED"),
      },
    }),
    createRoute({
      method: "post", path: "/auth/email/resend", operationId: "resendRegistrationCode", tags: ["Autentikasi"],
      summary: "Kirim ulang kode verifikasi email",
      description: "Kode baru menggantikan kode lama. Jeda dua menit antarpermintaan, termasuk pengiriman saat daftar. Setelah pengiriman kelima, tunggu delapan jam.",
      parameters: [originParameter], security: [], request: request(emptyInput),
      responses: {
        ...writeErrors,
        200: {
          ...success("Kode baru dikirim.", z.strictObject({ codeSent: z.literal(true) })),
          headers: throttled.headers,
        },
        401: failure("EMAIL_VERIFICATION_SESSION_EXPIRED"),
      },
    }),
    createRoute({
      method: "get", path: "/auth/me", operationId: "getCurrentUser", tags: ["Autentikasi"],
      summary: "Ambil identitas dan tujuan navigasi akun aktif",
      security: [session],
      responses: { 200: success("Akun aktif.", currentUser), 401: missingSession, 503: unavailable },
    }),
    createRoute({
      method: "get", path: "/auth/google/link-status", operationId: "getGoogleLinkStatus", tags: ["Google OAuth"],
      summary: "Periksa status penautan Google akun aktif",
      description: "Penautan tersedia untuk akun dengan password lokal dan tanpa identitas Google.",
      security: [session],
      responses: {
        200: success("Status penautan akun aktif.", z.strictObject({
          canLinkGoogle: z.boolean(),
          hasLocalPassword: z.boolean(),
          googleLinked: z.boolean(),
        })),
        401: missingSession,
        503: unavailable,
      },
    }),
    createRoute({
      method: "post", path: "/auth/logout", operationId: "logout", tags: ["Autentikasi"],
      summary: "Cabut sesi aktif",
      description: "Sesi aktif dicabut dan cookie dibersihkan. Sesi hilang, habis, atau sudah dicabut juga menghasilkan 204.",
      parameters: [originParameter], security: [{}, session], request: request(emptyInput),
      responses: { ...writeErrors, 204: { description: "Sesi berakhir.", headers: { ...noStore, ...cookie } } },
    }),
    createRoute({
      method: "post", path: "/auth/google/authorize", operationId: "startGoogleSignIn", tags: ["Google OAuth"],
      summary: "Mulai autentikasi Google",
      description: "Buka authorizationUrl di browser yang sama agar cookie transaksi tersedia saat callback.",
      parameters: [originParameter], security: [], request: request(emptyInput),
      responses: { ...writeErrors, 200: success("URL otorisasi dan cookie transaksi.", authorizationStart, true) },
    }),
    createRoute({
      method: "get", path: "/auth/callback/google", operationId: "handleGoogleCallback", tags: ["Google OAuth"],
      summary: "Selesaikan autentikasi atau penautan Google",
      description: [
        "Callback browser dari Google. Kirim state dan tepat satu dari code atau error. HEAD ditolak.",
        "Login sukses memakai nextPath. Linking sukses menuju /dashboard/settings?bagian=tautan&status=linked.",
        "Transaksi valid yang gagal menuju /sign-in atau /dashboard/settings?bagian=tautan dengan query authError.",
        "Kode yang mungkin: ACCOUNT_LINK_REQUIRED, GOOGLE_EMAIL_UNVERIFIED, GOOGLE_ACCOUNT_CONFLICT, OAUTH_CANCELLED, OAUTH_FAILED, LINK_SESSION_EXPIRED.",
        "Seluruh callback linking, termasuk pembatalan, memerlukan cookie sesi pemrakarsa yang sama dan masih aktif.",
      ].join(" "),
      security: [{}, session], request: { query: callbackQuery },
      responses: {
        303: {
          description: "Alihkan browser ke path lokal aplikasi.",
          headers: {
            ...noStore, ...cookie,
            "Location": { required: true, schema: { type: "string" as const, pattern: "^/(?!/)" } },
            "Referrer-Policy": { schema: { type: "string" as const, const: "no-referrer" } },
          },
        },
        400: failure("INVALID_OAUTH_STATE", "BAD_REQUEST"),
        429: throttled,
        503: unavailable,
      },
    }),
    createRoute({
      method: "get", path: "/account", operationId: "getAccountSettings", tags: ["Pengaturan Akun"],
      summary: "Ambil kontak, foto, dan data akademik akun aktif",
      security: [session],
      responses: { 200: success("Pengaturan akun.", accountSettings), 401: missingSession, 503: unavailable },
    }),
    createRoute({
      method: "patch", path: "/account", operationId: "updateAccountContact", tags: ["Pengaturan Akun"],
      summary: "Simpan atau hapus nomor telepon akun aktif",
      parameters: [originParameter], security: [session], request: request(accountContactInput),
      responses: { ...writeErrors, 200: success("Kontak tersimpan.", accountSettings), 401: missingSession },
    }),
    createRoute({
      method: "get", path: "/account/avatar", operationId: "getAccountAvatar", tags: ["Pengaturan Akun"],
      summary: "Ambil foto profil akun aktif",
      security: [session],
      responses: {
        200: { description: "Foto profil JPG atau PNG.", headers: noStore, content: avatarContent },
        401: missingSession, 404: failure("AVATAR_NOT_FOUND"), 503: unavailable,
      },
    }),
    createRoute({
      method: "get", path: "/users/{userId}/avatar", operationId: "getUserAvatar", tags: ["Pengaturan Akun"],
      summary: "Ambil foto profil pengguna lain",
      description: "Admin dapat melihat semua foto. Verifikator hanya foto Mahasiswa yang sudah mengirim pengajuan, dan Kaprodi hanya Program Studinya. Selain itu dijawab 404.",
      security: [session],
      request: { params: z.object({ userId: z.string().min(1).max(128) }), query: z.object({ v: z.string().optional() }) },
      responses: {
        200: { description: "Foto profil JPG atau PNG.", headers: noStore, content: avatarContent },
        401: missingSession, 404: failure("AVATAR_NOT_FOUND"), 503: unavailable,
      },
    }),
    createRoute({
      method: "put", path: "/account/avatar", operationId: "uploadAccountAvatar", tags: ["Pengaturan Akun"],
      summary: "Unggah atau ganti foto profil",
      description: "Kirim isi berkas JPG atau PNG langsung sebagai body, maksimal 512 KB. Isi berkas dicocokkan dengan Content-Type.",
      parameters: [originParameter], security: [session], request: { body: { required: true, content: avatarContent } },
      responses: {
        200: success("Foto tersimpan.", accountSettings),
        400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("CSRF_ORIGIN_REJECTED"),
        413: failure("AVATAR_TOO_LARGE"), 415: failure("AVATAR_FORMAT_UNSUPPORTED"), 429: throttled, 503: unavailable,
      },
    }),
    createRoute({
      method: "delete", path: "/account/avatar", operationId: "deleteAccountAvatar", tags: ["Pengaturan Akun"],
      summary: "Hapus foto profil",
      parameters: [originParameter], security: [session], request: request(emptyInput),
      responses: {
        200: success("Foto terhapus.", accountSettings),
        400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("CSRF_ORIGIN_REJECTED"),
        415: failure("UNSUPPORTED_MEDIA_TYPE"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
      },
    }),
    createRoute({
      method: "post", path: "/account/password", operationId: "changeAccountPassword", tags: ["Pengaturan Akun"],
      summary: "Ganti kata sandi akun aktif",
      description: "Memerlukan kata sandi saat ini. Sesi di perangkat lain dan tautan reset yang belum dipakai dicabut.",
      parameters: [originParameter], security: [session], request: request(changePasswordInput),
      responses: {
        ...writeErrors,
        204: { description: "Kata sandi diperbarui.", headers: noStore },
        401: missingSession, 403: failure("CSRF_ORIGIN_REJECTED", "REAUTHENTICATION_FAILED"),
      },
    }),
    createRoute({
      method: "post", path: "/auth/google/link", operationId: "startGoogleLink", tags: ["Google OAuth"],
      summary: "Mulai penautan akun Google",
      description: "Verifikasi ulang password akun aktif. Callback harus membawa sesi yang memulai penautan.",
      parameters: [originParameter], security: [session], request: request(linkInput),
      responses: {
        ...writeErrors,
        200: success("URL otorisasi penautan dan cookie transaksi.", authorizationStart, true),
        401: missingSession,
        403: failure("CSRF_ORIGIN_REJECTED", "REAUTHENTICATION_FAILED"),
        409: failure("GOOGLE_ACCOUNT_CONFLICT"),
      },
    }),
    createRoute({
      method: "get", path: "/students/study-programs", operationId: "getStudyProgramCodes", tags: ["Profil Mahasiswa"],
      summary: "Ambil kode Program Studi yang tersedia",
      description: "Sepuluh kode dalam katalog aplikasi yang diterima saat onboarding.",
      security: [],
      responses: {
        200: success("Katalog kode Program Studi.", z.strictObject({ codes: z.array(z.string()) })),
        503: unavailable,
      },
    }),
    createRoute({
      method: "put", path: "/students/me/profile", operationId: "completeStudentProfile", tags: ["Profil Mahasiswa"],
      summary: "Lengkapi profil Mahasiswa yang sedang masuk",
      description: "Hanya role mahasiswa. Profil dipilih dari sesi. Pengiriman ulang setelah profil lengkap menghasilkan 409 PROFILE_ALREADY_COMPLETED, termasuk jika datanya sama.",
      parameters: [originParameter], security: [session], request: request(studentProfileInput),
      responses: {
        ...writeErrors,
        200: success("Profil lengkap.", currentUser),
        401: missingSession,
        403: failure("CSRF_ORIGIN_REJECTED", "FORBIDDEN"),
        409: failure("NIM_ALREADY_USED", "PROFILE_ALREADY_COMPLETED"),
      },
    }),
  ];

  for (const operation of operations) registry.registerPath(operation);

  function verifierFailure(first: keyof typeof errors, ...more: (keyof typeof errors)[]) {
    return {
      ...failure(first, ...more),
      content: json(z.strictObject({ error: z.strictObject({
        code: z.enum([first, ...more]), message: z.string(), fieldErrors: z.record(z.string(), z.string()).optional(),
      }) })),
    };
  }
  const verifierReadErrors = {
    401: verifierFailure("UNAUTHENTICATED"),
    403: verifierFailure("FORBIDDEN", "ACCOUNT_FROZEN"),
    422: verifierFailure("VALIDATION_ERROR"),
    503: verifierFailure("SERVICE_UNAVAILABLE"),
  };
  registry.registerPath(createRoute({
    method: "get", path: "/verifiers/applications", operationId: "getVerifierApplications",
    tags: ["Pengajuan Verifikator"], summary: "Cari antrean pengajuan unit penugasan",
    description: "Tanpa periodId, gunakan periode terbuka terbaru. Ringkasan tidak dipengaruhi pencarian atau filter status.",
    security: [session], request: { query: verifierApplicationsQuery },
    responses: {
      ...verifierReadErrors,
      200: success("Antrean, ringkasan, dan pagination.", verifierApplicationsResponse),
      404: verifierFailure("YUDISIUM_PERIOD_NOT_FOUND"),
    },
  }));
  registry.registerPath(createRoute({
    method: "get", path: "/verifiers/applications/detail", operationId: "getVerifierApplicationDetail",
    tags: ["Pengajuan Verifikator"], summary: "Ambil checklist dan riwayat keputusan unit penugasan",
    security: [session], request: { query: verifierApplicationDetailQuery },
    responses: {
      ...verifierReadErrors,
      200: success("Detail pengajuan dalam cakupan unit.", verifierApplicationDetailResponse),
      404: verifierFailure("ADMIN_APPLICATION_NOT_FOUND"),
    },
  }));
  registry.registerPath(createRoute({
    method: "put", path: "/verifiers/applications/requirements/review", operationId: "reviewVerifierRequirement",
    tags: ["Pengajuan Verifikator"], summary: "Simpan review persyaratan unit",
    description: "Alasan wajib setelah trim (1?500 karakter) untuk ditolak; kosong, null, atau dihilangkan untuk menunggu dan disetujui.",
    parameters: [originParameter], security: [session], request: request(requirementReviewInput),
    responses: { ...verifierReadErrors, 200: success("Review tersimpan.", verifierRequirementReviewResponse), 400: verifierFailure("BAD_REQUEST"), 403: verifierFailure("FORBIDDEN", "ACCOUNT_FROZEN", "CSRF_ORIGIN_REJECTED"), 404: verifierFailure("ADMIN_APPLICATION_NOT_FOUND"), 409: verifierFailure("CONFLICT", "APPLICATION_STOPPED"), 415: verifierFailure("UNSUPPORTED_MEDIA_TYPE") },
  }));
  registry.registerPath(createRoute({
    method: "post", path: "/verifiers/applications/decision", operationId: "recordVerifierApplicationDecision",
    tags: ["Pengajuan Verifikator"], summary: "Setujui atau tolak pengajuan untuk unit penugasan",
    description: "Alasan penolakan opsional bila terdapat persyaratan ditolak dan otomatis dirangkai (maksimal 500 karakter); wajib untuk unit tanpa persyaratan. Ringkasan melebihi 500 karakter menghasilkan 422. Keputusan identik, pengajuan selesai, atau persyaratan yang belum memenuhi syarat menghasilkan 409. Setelah keputusan tersimpan, mahasiswa menerima email bila unit menolak atau keenam unit sudah menyetujui. Kegagalan email tidak membatalkan keputusan.",
    parameters: [originParameter], security: [session], request: request(verifierDecisionInput),
    responses: {
      ...verifierReadErrors,
      200: success("Keputusan tercatat.", verifierDecisionResponse),
      400: verifierFailure("BAD_REQUEST"),
      403: verifierFailure("FORBIDDEN", "ACCOUNT_FROZEN", "CSRF_ORIGIN_REJECTED"),
      404: verifierFailure("ADMIN_APPLICATION_NOT_FOUND"),
      409: verifierFailure("CONFLICT", "APPLICATION_STOPPED", "REQUIREMENTS_APPROVAL_CONFLICT", "REQUIREMENTS_REJECTION_CONFLICT"),
      415: verifierFailure("UNSUPPORTED_MEDIA_TYPE"),
    },
  }));

  registry.registerPath(createRoute({
    method: "get", path: "/admin/dashboard", operationId: "getAdminDashboard", tags: ["Dashboard Admin"],
    summary: "Ambil statistik dan ringkasan pengajuan yudisium",
    security: [session], request: { query: adminDashboardQuery },
    responses: {
      200: success("Ringkasan periode. Jika tidak ada periode terbuka, period bernilai null.", adminDashboardResponse),
      401: missingSession,
      403: failure("FORBIDDEN"),
      404: failure("YUDISIUM_PERIOD_NOT_FOUND"),
      422: failure("VALIDATION_ERROR"),
      503: unavailable,
    },
  }));

  registry.registerPath(createRoute({
    method: "get", path: "/admin/yudisium-requirements", operationId: "getYudisiumRequirements",
    tags: ["Persyaratan Yudisium"], summary: "Ambil daftar satu periode untuk Admin",
    security: [session], request: { query: z.object({ periodId: z.string().min(1).max(128) }) },
    responses: { ...requirementReadErrors, 200: success("Daftar periode.", adminRequirements), 404: failure("YUDISIUM_PERIOD_NOT_FOUND") },
  }));
  registry.registerPath(createRoute({
    method: "put", path: "/admin/yudisium-requirements", operationId: "saveYudisiumRequirements",
    tags: ["Persyaratan Yudisium"], summary: "Simpan daftar satu unit",
    parameters: [originParameter], security: [session], request: request(saveRequirementsInput),
    responses: {
      200: success("Daftar tersimpan.", adminRequirements),
      400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("FORBIDDEN", "CSRF_ORIGIN_REJECTED"),
      404: failure("YUDISIUM_PERIOD_NOT_FOUND"), 409: failure("YUDISIUM_PERIOD_CHANGED", "YUDISIUM_REQUIREMENTS_LOCKED"),
      415: failure("UNSUPPORTED_MEDIA_TYPE"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
    },
  }));
  registry.registerPath(createRoute({
    method: "get", path: "/students/yudisium-requirements", operationId: "getStudentYudisiumRequirements",
    tags: ["Persyaratan Yudisium"], summary: "Ambil daftar periode terbuka dan pengajuan sendiri",
    security: [session], request: { query: requirementPageQuery },
    responses: {
      ...requirementReadErrors,
      200: success("Persyaratan Mahasiswa.", z.strictObject({
        rows: z.array(z.strictObject({ id: z.string(), period: z.string(), submitted: z.boolean(), requirements: requirementGroups })).max(20),
        hasNext: z.boolean(),
      })),
    },
  }));
  registry.registerPath(createRoute({
    method: "get", path: "/verifiers/yudisium-requirements", operationId: "getVerifierYudisiumRequirements",
    tags: ["Persyaratan Yudisium"], summary: "Ambil salinan persyaratan unit pemeriksa",
    security: [session], request: { query: requirementPageQuery },
    responses: {
      ...requirementReadErrors,
      200: success("Persyaratan untuk unit Verifikator.", z.strictObject({
        rows: z.array(z.strictObject({ id: z.string(), period: z.string(), student: z.string(), nim: z.string().nullable(), requirements: requirementList })).max(20),
        hasNext: z.boolean(),
      })),
    },
  }));
  registry.registerPath(createRoute({
    method: "get", path: "/verifiers/yudisium-requirements/detail", operationId: "getVerifierChecklist",
    tags: ["Persyaratan Yudisium"], summary: "Ambil checklist dan metadata berkas untuk unit penugasan",
    security: [session], request: { query: verifierChecklistQuery },
    responses: {
      ...requirementReadErrors,
      404: failure("ADMIN_APPLICATION_NOT_FOUND"),
      200: success("Checklist unit dan durasi menunggu.", z.strictObject({
        id: z.string(), unit: z.enum(verifierUnits), student: z.string(), nim: z.string().nullable(), period: z.string(),
        status: z.enum(APPLICATION_UNIT_STATUSES), statusTindakan: z.enum(["belum_diverifikasi", "sudah_diverifikasi"]),
        waitingDays: z.number().int().nonnegative(), decidedAt: z.iso.datetime().nullable(),
        items: z.array(z.strictObject({
          name: z.string(), instructions: z.string(),
          document: studentApplicationDocument.pick({ id: true, fileName: true, mimeType: true, sizeBytes: true }).nullable(),
        })).max(REQUIREMENTS_PER_UNIT),
      })),
    },
  }));
  registry.registerPath(createRoute({
    method: "get", path: "/students/me/application", operationId: "getStudentApplicationOverview",
    tags: ["Pengajuan Mahasiswa"], summary: "Ambil periode terbuka dan daftar pengajuan Mahasiswa aktif",
    description: "Khusus Mahasiswa dengan profil lengkap. Mengembalikan periode terbuka, status pengajuan, progres 6 unit, dan metadata berkas terunggah.",
    security: [session],
    responses: {
      200: success("Ringkasan periode terbuka dan pengajuan Mahasiswa.", studentApplicationOverview),
      401: missingSession,
      403: failure("FORBIDDEN"),
      503: unavailable,
    },
  }));
  registry.registerPath(createRoute({
    method: "post", path: "/students/me/application", operationId: "submitStudentApplication",
    tags: ["Pengajuan Mahasiswa"], summary: "Kirim pengajuan yudisium beserta berkas persyaratan",
    description: "Khusus Mahasiswa dengan profil lengkap. Memakai multipart/form-data dengan field periodId. Berkas diambil dari draf yang sudah diunggah. Field file:<unit>:<index> bersifat opsional dan menggantikan draf pada item yang sama.",
    parameters: [originParameter],
    security: [session],
    request: {
      body: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: z.object({ periodId: z.string().min(1).max(128) }),
          },
        },
      },
    },
    responses: {
      201: success("Pengajuan yudisium dan berkas tersimpan.", studentSubmittedApplication),
      400: failure("BAD_REQUEST"),
      401: missingSession,
      403: failure("CSRF_ORIGIN_REJECTED", "FORBIDDEN"),
      404: failure("YUDISIUM_PERIOD_NOT_FOUND"),
      409: failure("YUDISIUM_PERIOD_CLOSED", "YUDISIUM_APPLICATION_EXISTS", "ACTIVE_APPLICATION_EXISTS"),
      415: failure("UNSUPPORTED_MEDIA_TYPE"),
      422: failure("VALIDATION_ERROR"),
      429: throttled,
      503: unavailable,
    },
  }));
  registry.registerPath(createRoute({
    method: "put", path: "/students/me/drafts", operationId: "saveStudentDraft",
    tags: ["Pengajuan Mahasiswa"], summary: "Unggah atau ganti satu berkas draf",
    description: "Menyimpan satu berkas untuk satu item persyaratan sebelum pengajuan dikirim. Setelah pengajuan dikirim, hanya persyaratan yang ditolak yang menerima berkas pengganti. Field slot berbentuk <unit>:<index>. Unggahan baru menggantikan draf lama pada item yang sama. Berlaku 120 permintaan per 5 menit untuk tiap Mahasiswa.",
    parameters: [originParameter], security: [session],
    request: { body: { required: true, content: { "multipart/form-data": { schema: z.object({
      periodId: z.string().min(1).max(128), slot: z.string().min(1).max(64),
      file: z.string().openapi({ type: "string", format: "binary" }),
    }) } } } },
    responses: {
      200: success("Berkas tersimpan sebagai draf.", studentDraftDocument),
      400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("CSRF_ORIGIN_REJECTED", "FORBIDDEN"),
      409: failure("YUDISIUM_PERIOD_CLOSED", "YUDISIUM_REVISION_CLOSED", "YUDISIUM_APPLICATION_EXISTS", "ACTIVE_APPLICATION_EXISTS", "APPLICATION_STOPPED"),
      415: failure("UNSUPPORTED_MEDIA_TYPE"), 422: failure("VALIDATION_ERROR"), 429: throttled, 503: unavailable,
    },
  }));
  registry.registerPath(createRoute({
    method: "post", path: "/students/me/revisions", operationId: "submitStudentRevision",
    tags: ["Pengajuan Mahasiswa"], summary: "Kirim ulang satu unit yang ditolak",
    description: "Semua berkas yang ditolak pada unit itu harus sudah punya pengganti di draf. Pengganti menjadi versi baru, berkas lama beserta alasan penolakannya tetap tersimpan, dan status unit kembali menjadi menunggu. Unit lain tidak berubah. Jika ada yang belum diganti, respons 422 menyebut setiap berkasnya pada fields.",
    parameters: [originParameter], security: [session], request: request(studentRevisionInput),
    responses: {
      201: success("Unit dikirim ulang.", studentRevisionReceipt),
      400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("CSRF_ORIGIN_REJECTED", "FORBIDDEN"),
      404: failure("ADMIN_APPLICATION_NOT_FOUND"), 409: failure("YUDISIUM_REVISION_CLOSED", "APPLICATION_STOPPED"),
      415: failure("UNSUPPORTED_MEDIA_TYPE"), 422: failure("VALIDATION_ERROR"), 429: throttled, 503: unavailable,
    },
  }));
  registry.registerPath(createRoute({
    method: "get", path: "/students/me/drafts/{draftId}", operationId: "getStudentDraft",
    tags: ["Pengajuan Mahasiswa"], summary: "Pratinjau atau unduh berkas draf milik sendiri",
    security: [session],
    request: { params: z.object({ draftId: z.string().min(1).max(128) }), query: documentQuery },
    responses: {
      200: {
        description: "Konten berkas biner (PDF, JPG, atau PNG).", headers: noStore,
        content: {
          "application/pdf": { schema: { type: "string", format: "binary" } },
          "image/jpeg": { schema: { type: "string", format: "binary" } },
          "image/png": { schema: { type: "string", format: "binary" } },
        },
      },
      401: missingSession, 403: failure("FORBIDDEN"), 404: failure("DOCUMENT_NOT_FOUND"),
      422: failure("VALIDATION_ERROR"), 503: unavailable,
    },
  }));
  registry.registerPath(createRoute({
    method: "delete", path: "/students/me/drafts/{draftId}", operationId: "deleteStudentDraft",
    tags: ["Pengajuan Mahasiswa"], summary: "Hapus berkas draf milik sendiri",
    parameters: [originParameter], security: [session],
    request: { params: z.object({ draftId: z.string().min(1).max(128) }), ...request(emptyInput) },
    responses: {
      204: { description: "Draf terhapus.", headers: noStore },
      400: failure("BAD_REQUEST"), 401: missingSession, 403: failure("CSRF_ORIGIN_REJECTED", "FORBIDDEN"),
      404: failure("DOCUMENT_NOT_FOUND"), 415: failure("UNSUPPORTED_MEDIA_TYPE"), 422: failure("VALIDATION_ERROR"), 503: unavailable,
    },
  }));
  registry.registerPath(createRoute({
    method: "get", path: "/documents/{documentId}", operationId: "getApplicationDocument",
    tags: ["Berkas Yudisium"], summary: "Pratinjau atau unduh berkas persyaratan pengajuan",
    description: "Menggunakan guard canAccessDocument: hanya pemilik Mahasiswa, Verifikator unit/Prodi terkait, atau Admin.",
    security: [session],
    request: { params: z.object({ documentId: z.string().min(1).max(128) }), query: documentQuery },
    responses: {
      200: {
        description: "Konten berkas biner (PDF, JPG, atau PNG).",
        headers: noStore,
        content: {
          "application/pdf": { schema: { type: "string", format: "binary" } },
          "image/jpeg": { schema: { type: "string", format: "binary" } },
          "image/png": { schema: { type: "string", format: "binary" } },
        },
      },
      401: missingSession,
      403: failure("FORBIDDEN"),
      404: failure("DOCUMENT_NOT_FOUND"),
      422: failure("VALIDATION_ERROR"),
      503: unavailable,
    },
  }));
}
