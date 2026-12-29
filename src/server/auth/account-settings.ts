import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import {
  AVATAR_MAX_BYTES, AVATAR_MIME_TYPES, normalizePhone, type AccountSettings, type AvatarMimeType,
} from "../../lib/account-settings";
import { detectDocumentMimeFromBytes } from "../../lib/student-applications";
import type { Database } from "../db";
import { authAccounts, authVerifications, sessions, userProfiles, users, yudisiumApplications } from "../db/schema";
import { avatarKey, discardFiles, fileStore } from "../storage";
import type { AuthConfig } from "./config";
import { verifyLocalPassword } from "./credentials";
import { audit, endpoint, HttpError, ok, readInput, responseHeaders } from "./http";
import { passwordPolicy } from "./password";
import { rejectBlockedPassword } from "./password-blocklist";
import { limitRequest } from "./rate-limit";
import { requireSession } from "./require-session";
import type { SessionService } from "./session";
import { emptyInput, linkInput, newPassword } from "./validation";

export const accountContactInput = z.strictObject({
  phone: z.string().max(32).refine((value) => normalizePhone(value) !== null).nullable()
    .describe("Nomor telepon. Awalan 0, 62, atau 8 dibaca sebagai nomor Indonesia dan disimpan dalam format E.164. Null menghapus nomor."),
});
export const changePasswordInput = z.strictObject({ currentPassword: linkInput.shape.password, password: newPassword });

async function readAvatar(request: Request, origin: string): Promise<{ bytes: Buffer; mimeType: AvatarMimeType }> {
  if (request.headers.get("origin") !== origin) throw new HttpError("CSRF_ORIGIN_REJECTED");
  const mimeType = AVATAR_MIME_TYPES.find((type) => type === request.headers.get("content-type")?.split(";")[0].trim().toLowerCase());
  if (!mimeType) throw new HttpError("AVATAR_FORMAT_UNSUPPORTED");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError("BAD_REQUEST");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > AVATAR_MAX_BYTES) {
        void reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(result.value);
    }
  } catch {
    throw new HttpError("BAD_REQUEST");
  } finally {
    reader.releaseLock();
  }
  if (size > AVATAR_MAX_BYTES) throw new HttpError("AVATAR_TOO_LARGE");
  const bytes = Buffer.concat(chunks);
  if (detectDocumentMimeFromBytes(bytes) !== mimeType) throw new HttpError("AVATAR_FORMAT_UNSUPPORTED");
  return { bytes, mimeType };
}

function readUserId(request: Request) {
  const encoded = /^\/api\/users\/([^/]{1,384})\/avatar$/.exec(new URL(request.url).pathname)?.[1];
  try {
    const id = decodeURIComponent(encoded ?? "");
    if (id && id.length <= 128 && !id.includes("\0")) return id;
  } catch { /* Handled below. */ }
  throw new HttpError("AVATAR_NOT_FOUND");
}

export function createAccountSettingsRoutes(db: Database, config: AuthConfig, auth: SessionService) {
  async function settings(userId: string): Promise<AccountSettings> {
    const [row] = await db.select({
      phone: userProfiles.phone,
      avatarUpdatedAt: userProfiles.avatarUpdatedAt,
      nim: users.nim,
      studyProgramCode: users.studyProgramCode,
      verifierStudyProgramCode: users.verifierStudyProgramCode,
    }).from(users).leftJoin(userProfiles, eq(userProfiles.userId, users.id)).where(eq(users.id, userId));
    if (!row) throw new HttpError("UNAUTHENTICATED");
    return {
      phone: row.phone,
      avatarUpdatedAt: row.avatarUpdatedAt?.toISOString() ?? null,
      nim: row.nim,
      studyProgramCode: row.verifierStudyProgramCode ?? row.studyProgramCode,
    };
  }

  function save(userId: string, values: Partial<typeof userProfiles.$inferInsert>) {
    return db.insert(userProfiles).values({ ...values, userId })
      .onConflictDoUpdate({ target: userProfiles.userId, set: { ...values, updatedAt: new Date() } });
  }

  async function currentAvatar(userId: string) {
    const [row] = await db.select({ mimeType: userProfiles.avatarMimeType, updatedAt: userProfiles.avatarUpdatedAt })
      .from(userProfiles).where(eq(userProfiles.userId, userId));
    return row?.mimeType && row.updatedAt ? { mimeType: row.mimeType, key: avatarKey(userId, row.updatedAt) } : null;
  }

  async function avatarResponse(userId: string) {
    const current = await currentAvatar(userId);
    if (!current) throw new HttpError("AVATAR_NOT_FOUND");
    const bytes = await fileStore().get(current.key)
      ?? (await db.select({ avatar: userProfiles.avatar }).from(userProfiles).where(eq(userProfiles.userId, userId)))[0]?.avatar;
    if (!bytes) throw new HttpError("AVATAR_NOT_FOUND");
    const headers = responseHeaders();
    headers.set("Content-Type", current.mimeType);
    headers.set("Content-Length", String(bytes.byteLength));
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(new Uint8Array(bytes), { headers });
  }

  /** Admins see every photo. A verifier sees students who applied, and a Kaprodi only those of their own program. */
  async function canSeeAvatar(principal: { id: string; role: string; verifierUnit: string | null }, userId: string) {
    if (principal.role === "admin" || principal.id === userId) return true;
    if (principal.role !== "verifikator") return false;
    const [viewer] = principal.verifierUnit === "kaprodi"
      ? await db.select({ program: users.verifierStudyProgramCode }).from(users).where(eq(users.id, principal.id)) : [];
    if (principal.verifierUnit === "kaprodi" && !viewer?.program) return false;
    const [applicant] = await db.select({ id: users.id }).from(yudisiumApplications)
      .innerJoin(users, eq(users.id, yudisiumApplications.studentId))
      .where(and(eq(users.id, userId), viewer?.program ? eq(users.studyProgramCode, viewer.program) : undefined)).limit(1);
    return Boolean(applicant);
  }

  return {
    accountSettings: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers);
      return ok(await settings(principal.id));
    }),

    updateAccountContact: endpoint(async (request, id) => {
      const { phone } = await readInput(request, config.origin, accountContactInput);
      const { principal } = await requireSession(auth, request.headers);
      await limitRequest(db, config, request.headers, "account-contact", principal.id);
      await save(principal.id, { phone: phone === null ? null : normalizePhone(phone) });
      audit("ACCOUNT_CONTACT_SAVED", id, principal.id);
      return ok(await settings(principal.id));
    }),

    accountAvatar: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers);
      return avatarResponse(principal.id);
    }),

    userAvatar: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers);
      const userId = readUserId(request);
      // The same answer as for an account without a photo, so ids cannot be probed.
      if (!await canSeeAvatar(principal, userId)) throw new HttpError("AVATAR_NOT_FOUND");
      return avatarResponse(userId);
    }),

    uploadAccountAvatar: endpoint(async (request, id) => {
      const { principal } = await requireSession(auth, request.headers);
      await limitRequest(db, config, request.headers, "account-avatar", principal.id);
      const { bytes, mimeType } = await readAvatar(request, config.origin);
      const previous = await currentAvatar(principal.id);
      const avatarUpdatedAt = new Date();
      const key = avatarKey(principal.id, avatarUpdatedAt);
      await fileStore().put(key, bytes, mimeType);
      try {
        await save(principal.id, { avatar: null, avatarMimeType: mimeType, avatarUpdatedAt });
      } catch (error) {
        await discardFiles([key]);
        throw error;
      }
      if (previous && previous.key !== key) await discardFiles([previous.key]);
      audit("ACCOUNT_AVATAR_SAVED", id, principal.id);
      return ok(await settings(principal.id));
    }),

    deleteAccountAvatar: endpoint(async (request, id) => {
      await readInput(request, config.origin, emptyInput);
      const { principal } = await requireSession(auth, request.headers);
      const previous = await currentAvatar(principal.id);
      await db.update(userProfiles).set({ avatar: null, avatarMimeType: null, avatarUpdatedAt: null, updatedAt: new Date() })
        .where(eq(userProfiles.userId, principal.id));
      if (previous) await discardFiles([previous.key]);
      audit("ACCOUNT_AVATAR_DELETED", id, principal.id);
      return ok(await settings(principal.id));
    }),

    changeAccountPassword: endpoint(async (request, id) => {
      const input = await readInput(request, config.origin, changePasswordInput);
      const { principal, session } = await requireSession(auth, request.headers);
      await limitRequest(db, config, request.headers, "account-password", principal.id);
      if (!await verifyLocalPassword(db, auth, principal.id, input.currentPassword)) throw new HttpError("REAUTHENTICATION_FAILED");
      if (input.password === input.currentPassword) {
        throw new HttpError("VALIDATION_ERROR", [{ field: "password", message: "Kata sandi baru harus berbeda dari kata sandi saat ini." }]);
      }
      rejectBlockedPassword(input.password);
      const hash = await passwordPolicy.hash(input.password);
      await db.transaction(async (tx) => {
        const [updated] = await tx.update(authAccounts).set({ password: hash, updatedAt: new Date() })
          .where(and(eq(authAccounts.userId, principal.id), eq(authAccounts.providerId, "credential"))).returning({ id: authAccounts.id });
        if (!updated) throw new HttpError("REAUTHENTICATION_FAILED");
        // Other devices sign in again. A reset link requested earlier stops working too.
        await tx.delete(sessions).where(and(eq(sessions.userId, principal.id), ne(sessions.id, session.id)));
        await tx.delete(authVerifications).where(eq(authVerifications.id, "password-reset:" + principal.id));
      });
      audit("ACCOUNT_PASSWORD_CHANGED", id, principal.id);
      return new Response(null, { status: 204, headers: responseHeaders() });
    }),
  };
}
