import { randomUUID } from "node:crypto";
import type { z } from "zod";

export const errors = {
  BAD_REQUEST: [400, "Permintaan tidak dapat dibaca."],
  CSRF_ORIGIN_REJECTED: [403, "Origin permintaan ditolak."],
  UNSUPPORTED_MEDIA_TYPE: [415, "Gunakan Content-Type application/json."],
  VALIDATION_ERROR: [422, "Periksa kembali data yang dikirim."],
  RATE_LIMITED: [429, "Terlalu banyak percobaan. Coba lagi nanti."],
  SERVICE_UNAVAILABLE: [503, "Layanan sementara tidak tersedia."],
  EMAIL_ALREADY_REGISTERED: [409, "Email sudah terdaftar."],
  EMAIL_VERIFICATION_REQUIRED: [403, "Verifikasi email untuk mengaktifkan akun."],
  ACCOUNT_FROZEN: [403, "Akses akun dinonaktifkan. Hubungi Admin SIYudisium."],
  EMAIL_VERIFICATION_SESSION_EXPIRED: [401, "Sesi verifikasi berakhir. Masuk dengan email dan kata sandi untuk melanjutkan."],
  INVALID_EMAIL_CODE: [400, "Kode salah, sudah digunakan, atau kedaluwarsa. Periksa kode atau minta kode baru."],
  INVALID_RESET_LINK: [400, "Tautan reset tidak valid, sudah dipakai, atau kedaluwarsa. Minta tautan baru."],
  INVALID_CREDENTIALS: [401, "Email atau password tidak valid."],
  UNAUTHENTICATED: [401, "Sesi tidak tersedia atau sudah berakhir."],
  REAUTHENTICATION_FAILED: [403, "Kredensial akun tidak dapat dikonfirmasi."],
  GOOGLE_ACCOUNT_CONFLICT: [409, "Identitas Google tidak dapat ditautkan."],
  FORBIDDEN: [403, "Anda tidak memiliki izin untuk tindakan ini."],
  NIM_ALREADY_USED: [409, "NIM sudah digunakan."],
  PROFILE_ALREADY_COMPLETED: [409, "Profil sudah dilengkapi."],
  ADMIN_USER_NOT_FOUND: [404, "Akun tidak ditemukan."],
  ADMIN_USER_CHANGED: [409, "Akses akun berubah sejak dialog dibuka. Muat ulang daftar dan coba lagi."],
  ADMIN_APPLICATION_NOT_FOUND: [404, "Pengajuan yudisium tidak ditemukan."],
  APPLICATION_STOPPED: [409, "Pengajuan ini sudah dihentikan."],
  APPLICATION_CHANGED: [409, "Pengajuan berubah sejak dibuka. Periksa kondisi terbaru."],
  ACTIVE_APPLICATION_EXISTS: [409, "Anda masih punya pengajuan aktif."],
  CONFLICT: [409, "Keputusan sudah tercatat atau pengajuan sudah selesai."],
  REQUIREMENTS_APPROVAL_CONFLICT: [409, "Seluruh persyaratan unit harus disetujui terlebih dahulu."],
  REQUIREMENTS_REJECTION_CONFLICT: [409, "Tandai minimal satu persyaratan perlu revisi sebelum menolak pengajuan."],
  YUDISIUM_PERIOD_CODE_EXISTS: [409, "Kode periode sudah digunakan."],
  YUDISIUM_PERIOD_NOT_FOUND: [404, "Periode yudisium tidak ditemukan."],
  YUDISIUM_PERIOD_CHANGED: [409, "Periode sudah berubah. Muat ulang daftar periode."],
  YUDISIUM_PERIOD_CLOSED: [409, "Penerimaan ditutup. Pengajuan baru tidak dapat dikirim."],
  YUDISIUM_REVISION_CLOSED: [409, "Penerimaan ditutup. Revisi tidak dapat dikirim."],
  YUDISIUM_APPLICATION_EXISTS: [409, "Anda sudah mengirim pengajuan untuk periode ini."],
  YUDISIUM_REQUIREMENTS_LOCKED: [409, "Persyaratan dikunci. Pilih periode berikutnya."],
  DOCUMENT_NOT_FOUND: [404, "Berkas pengajuan tidak ditemukan."],
  AVATAR_NOT_FOUND: [404, "Foto profil belum ada."],
  AVATAR_TOO_LARGE: [413, "Ukuran foto maksimal 512 KB."],
  AVATAR_FORMAT_UNSUPPORTED: [415, "Gunakan foto JPG atau PNG."],
  INVALID_OAUTH_STATE: [400, "Transaksi Google tidak valid atau sudah berakhir."],
} as const;

type ErrorCode = keyof typeof errors;
type FieldError = { field: string; message: string };
export class HttpError extends Error {
  /** `detail` replaces the standard message when the reader needs a name or a period. */
  constructor(readonly code: ErrorCode, readonly fields?: FieldError[], readonly retryAfter?: number, readonly detail?: string) { super(code); }
}

export function audit(event: string, requestId: string, userId?: string, diagnostic?: { stage: string; reason: string; status?: number }) {
  const fields = diagnostic ? { stage: diagnostic.stage, reason: diagnostic.reason, status: diagnostic.status } : {};
  console.info(JSON.stringify({ event, requestId, ...(userId ? { userId } : {}), ...fields }));
}

export function responseHeaders(cookies?: Headers): Headers {
  const headers = new Headers({ "Cache-Control": "no-store" });
  for (const cookie of cookies?.getSetCookie() ?? []) headers.append("Set-Cookie", cookie);
  return headers;
}

export function ok(data: unknown, status = 200, cookies?: Headers) {
  return Response.json({ data }, { status, headers: responseHeaders(cookies) });
}

export function redirect(location: string, cookies: Headers) {
  const headers = responseHeaders(cookies);
  headers.set("Location", location);
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(null, { status: 303, headers });
}

export function errorResponse(error: unknown, requestId: string, callback = false, cookies?: Headers, fieldErrorMap = false) {
  const failure = error instanceof HttpError ? error : new HttpError("SERVICE_UNAVAILABLE");
  const [status, standardMessage] = errors[failure.code];
  const message = failure.detail ?? standardMessage;
  const headers = responseHeaders(cookies);
  if (callback) headers.set("Referrer-Policy", "no-referrer");
  if (failure.retryAfter) headers.set("Retry-After", String(failure.retryAfter));
  audit(failure.code, requestId);
  if (fieldErrorMap) {
    const fieldErrors = failure.fields && Object.fromEntries(failure.fields.map(({ field, message }) => [field, message]));
    return Response.json({
      error: { code: failure.code, message, ...(fieldErrors ? { fieldErrors } : {}) },
    }, { status, headers });
  }
  return Response.json({
    error: { code: failure.code, message, requestId, ...(failure.fields ? { fields: failure.fields } : {}) },
  }, { status, headers });
}

export function endpoint(handler: (request: Request, requestId: string) => Promise<Response>, callback = false, fieldErrorMap = false) {
  return async (request: Request) => {
    const id = randomUUID();
    try { return await handler(request, id); }
    catch (error) { return errorResponse(error, id, callback, undefined, fieldErrorMap); }
  };
}

export async function readInput<T>(request: Request, origin: string, schema: z.ZodType<T>): Promise<T> {
  if (request.headers.get("origin") !== origin) throw new HttpError("CSRF_ORIGIN_REJECTED");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new HttpError("UNSUPPORTED_MEDIA_TYPE");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError("BAD_REQUEST");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  let input: unknown;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > 8192) {
        void reader.cancel().catch(() => undefined);
        throw new HttpError("BAD_REQUEST");
      }
      json += decoder.decode(result.value, { stream: true });
    }
    input = JSON.parse(json + decoder.decode());
  } catch {
    throw new HttpError("BAD_REQUEST");
  } finally {
    reader.releaseLock();
  }
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new HttpError("VALIDATION_ERROR", result.error.issues.map((issue) => ({
      field: issue.path.join(".") || "$",
      message: issue.code === "unrecognized_keys" ? "Payload berisi field yang tidak diizinkan." : "Nilai atau format field tidak valid.",
    })));
  }
  return result.data;
}
