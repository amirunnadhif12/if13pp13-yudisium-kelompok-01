import { createRoute, type OpenAPIHono, type RouteConfig, z } from "@hono/zod-openapi";
import { errors } from "../../auth/http";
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
const writeErrors = {
  400: failure("BAD_REQUEST"),
  403: failure("CSRF_ORIGIN_REJECTED"),
  415: failure("UNSUPPORTED_MEDIA_TYPE"),
  422: failure("VALIDATION_ERROR"),
  429: throttled,
  503: unavailable,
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
        403: { ...failure("CSRF_ORIGIN_REJECTED", "EMAIL_VERIFICATION_REQUIRED"), headers: { ...noStore, ...cookie } },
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
        "Login sukses memakai nextPath. Linking sukses menuju /auth/link?status=linked.",
        "Transaksi valid yang gagal menuju /sign-in atau /auth/link dengan query authError.",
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
}
