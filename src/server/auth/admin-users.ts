import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, getTableName, gt, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { ADMIN_LINKED_PROVIDERS, ADMIN_SEARCH_MAX_LENGTH, ADMIN_USERS_PAGE_SIZE, ADMIN_USER_SORT_FIELDS, normalizeAdminSearch, type AdminLinkedProvider, type AdminUser, type AdminUserDetail, type AdminUserPage } from "../../lib/admin-users";
import { userAvatarUrl } from "../../lib/account-settings";
import { isStudyProgramCode } from "../../lib/study-programs";
import { uniqueConstraint, type Database } from "../db";
import { applicationDraftDocuments, authAccounts, authVerifications, sessions, userAccessChanges, userProfiles, users } from "../db/schema";
import { avatarKey, discardFiles, documentKey } from "../storage";
import type { AuthConfig } from "./config";
import { insertLocalUser } from "./credentials";
import { audit, endpoint, HttpError, ok, readInput } from "./http";
import { rejectBlockedPassword } from "./password-blocklist";
import { roles, verifierUnits } from "./policy";
import { requireSession } from "./require-session";
import type { SessionService } from "./session";
import { signUpInput } from "./validation";

const linkedProviders = sql<AdminLinkedProvider[]>`array(
  select ${authAccounts.providerId} from ${authAccounts}
  where ${authAccounts.userId} = ${sql.identifier(getTableName(users))}.${sql.identifier(users.id.name)}
    and ${inArray(authAccounts.providerId, ADMIN_LINKED_PROVIDERS)}
  order by ${authAccounts.providerId}
)`;
const sortFields = {
  linkedProviders: sql`nullif(${linkedProviders}, '{}')`,
  name: sql`lower(${users.name})`,
  email: sql`lower(${users.email})`,
  role: users.role,
  unit: users.verifierUnit,
  emailVerified: users.emailVerified,
  lastSignInAt: users.lastSignInAt,
  createdAt: users.createdAt,
  profileComplete: sql`case when ${users.role} = 'mahasiswa' then ${users.nim} is not null end`,
};
export const adminUserQuery = z.object({
  q: z.string().trim().max(ADMIN_SEARCH_MAX_LENGTH).refine((value) => !value.includes("\u0000"))
    .describe("Cari nama, email, atau NIM lengkap maupun sebagian. Pencarian mengabaikan kapitalisasi.").optional(),
  role: z.enum(roles).optional(),
  unit: z.enum(verifierUnits).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  sort: z.enum(ADMIN_USER_SORT_FIELDS).default("name"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});

const confirmedTarget = {
  userId: z.string().min(1).max(128),
  confirmed: z.literal(true),
  expectedUpdatedAt: z.iso.datetime(),
};
const assignmentFields = {
  role: z.enum(roles),
  verifierUnit: z.enum(verifierUnits).nullable(),
  studyProgramCode: z.string().refine(isStudyProgramCode).nullable(),
};
export const adminAssignmentInput = z.strictObject({
  ...confirmedTarget,
  ...assignmentFields,
  role: assignmentFields.role.default("verifikator"),
});
export const adminCreateInput = signUpInput.extend(assignmentFields);
export const adminAccountActionInput = z.strictObject({
  ...confirmedTarget,
  action: z.enum(["freeze", "unfreeze", "delete"]),
  reason: z.string().trim().min(1).max(300).optional(),
});

export const adminUserDetailQuery = adminAssignmentInput.pick({ userId: true });

const selection = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  verifierUnit: users.verifierUnit,
  verifierStudyProgramCode: users.verifierStudyProgramCode,
  emailVerified: users.emailVerified,
  frozen: users.frozen,
  nim: users.nim,
  studyProgramCode: users.studyProgramCode,
  updatedAt: users.updatedAt,
};

function accountSummary({ nim, studyProgramCode, updatedAt, ...user }: Pick<typeof users.$inferSelect, keyof typeof selection>): AdminUser {
  return {
    ...user,
    profileComplete: user.role === "mahasiswa" ? Boolean(nim && studyProgramCode) : null,
    updatedAt: updatedAt.toISOString(),
  };
}

function validateAssignment(input: z.infer<typeof adminCreateInput> | z.infer<typeof adminAssignmentInput>) {
  if ((input.role === "verifikator") !== Boolean(input.verifierUnit)) {
    throw new HttpError("VALIDATION_ERROR", [{ field: "verifierUnit", message: "Pilih unit khusus untuk role Verifikator." }]);
  }
  if ((input.verifierUnit === "kaprodi") !== Boolean(input.studyProgramCode)) {
    throw new HttpError("VALIDATION_ERROR", [{
      field: "studyProgramCode",
      message: "Pilih Program Studi khusus untuk penugasan Kaprodi.",
    }]);
  }
}

export function createAdminUserRoutes(db: Database, config: AuthConfig, auth: SessionService) {
  type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

  async function requireActiveAdminSession<T extends { id: string; role: AdminUser["role"]; frozen: boolean }>(
    tx: Transaction, actor: T | undefined, sessionId: string,
  ) {
    if (!actor || actor.frozen || actor.role !== "admin") throw new HttpError("FORBIDDEN");
    const [active] = await tx.select({ id: sessions.id }).from(sessions)
      .where(and(eq(sessions.userId, actor.id), eq(sessions.id, sessionId), gt(sessions.expiresAt, new Date()))).for("share");
    if (!active) throw new HttpError("FORBIDDEN");
    return actor;
  }

  async function withAccount<T>(
    principalId: string, sessionId: string, userId: string, expectedUpdatedAt: string,
    update: (tx: Transaction, target: Pick<typeof users.$inferSelect, keyof typeof selection>, actor: { id: string; name: string }) => Promise<T>,
  ) {
    return db.transaction(async (tx) => {
      const accounts = await tx.select(selection).from(users).where(inArray(users.id, [principalId, userId]))
        .orderBy(asc(users.id)).for("update");
      const actor = await requireActiveAdminSession(tx, accounts.find((row) => row.id === principalId), sessionId);
      const target = accounts.find((row) => row.id === userId);
      if (!target) throw new HttpError("ADMIN_USER_NOT_FOUND");
      if (target.updatedAt.toISOString() !== expectedUpdatedAt) throw new HttpError("ADMIN_USER_CHANGED");
      return update(tx, target, actor);
    });
  }

  return {
    adminUsers: endpoint(async (request) => {
      await requireSession(auth, request.headers, "admin");
      const result = adminUserQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
      if (!result.success) throw new HttpError("VALIDATION_ERROR");
      const { q, role, unit, sort, direction } = result.data;
      const needle = q ? "%" + normalizeAdminSearch(q).replace(/[\\%_]/g, (character) => "\\" + character) + "%" : undefined;
      const where = and(
        needle ? or(ilike(users.name, needle), ilike(users.email, needle), ilike(users.nim, needle)) : undefined,
        role ? eq(users.role, role) : undefined,
        unit ? eq(users.verifierUnit, unit) : undefined,
      );
      const size = ADMIN_USERS_PAGE_SIZE;
      const totals = db.$with("admin_user_totals").as(
        db.select({ total: count().as("total") }).from(users).where(where),
      );
      const order = sql`${sortFields[sort]} ${direction === "desc" ? sql`desc` : sql`asc`} nulls last`;
      const queryPage = (pageNum: number) =>
        db.with(totals).select({
          ...selection, createdAt: users.createdAt, lastSignInAt: users.lastSignInAt,
          total: sql`(select total from ${totals})`.mapWith(Number),
          linkedProviders, avatarUpdatedAt: userProfiles.avatarUpdatedAt,
        }).from(users).leftJoin(userProfiles, eq(userProfiles.userId, users.id)).where(where)
          .orderBy(order, asc(users.id)).limit(size).offset((pageNum - 1) * size);

      let rows = await queryPage(result.data.page);
      let total = rows[0]?.total ?? 0;
      if (rows.length === 0 && result.data.page > 1) {
        const [{ value }] = await db.select({ value: count() }).from(users).where(where);
        total = Number(value);
        if (total > 0) {
          const lastPage = Math.max(1, Math.ceil(total / size));
          rows = await queryPage(lastPage);
        }
      }
      const totalPages = Math.max(1, Math.ceil(total / size));
      return ok({
        users: rows.map(({ createdAt, lastSignInAt, linkedProviders, avatarUpdatedAt, total: _total, ...account }) => {
          void _total;
          return {
            ...accountSummary(account), avatarUrl: userAvatarUrl(account.id, avatarUpdatedAt), linkedProviders, createdAt: createdAt.toISOString(),
            lastSignInAt: lastSignInAt?.toISOString() ?? null,
          };
        }),
        page: Math.min(result.data.page, totalPages), total, totalPages,
      } satisfies AdminUserPage);
    }),
    createAdminAccount: endpoint(async (request, id) => {
      const { principal, session } = await requireSession(auth, request.headers, "admin");
      const input = await readInput(request, config.origin, adminCreateInput);
      validateAssignment(input);
      rejectBlockedPassword(input.password);
      const passwordHash = await (await auth.password()).hash(input.password);
      const created = await db.transaction(async (tx) => {
        const [actor] = await tx.select({ id: users.id, role: users.role, frozen: users.frozen }).from(users)
          .where(eq(users.id, principal.id)).for("share");
        await requireActiveAdminSession(tx, actor, session.id);
        return insertLocalUser(tx, {
          name: input.name, email: input.email, passwordHash, role: input.role, verifierUnit: input.verifierUnit,
          verifierStudyProgramCode: input.studyProgramCode, emailVerificationRequired: true,
        });
      }).catch((error: unknown) => {
        if (uniqueConstraint(error) === "users_email_unique") throw new HttpError("EMAIL_ALREADY_REGISTERED");
        throw error;
      });
      audit("ADMIN_ACCOUNT_CREATED", id, principal.id);
      return ok({ id: created.id }, 201);
    }),
    adminUserDetail: endpoint(async (request) => {
      const timings: string[] = [];
      const instrument = process.env.NODE_ENV === "development";
      let started = instrument ? performance.now() : 0;
      function mark(stage: string) {
        if (!instrument) return;
        const now = performance.now();
        timings.push(`${stage};dur=${(now - started).toFixed(2)}`);
        started = now;
      }
      await requireSession(auth, request.headers, "admin", () => mark("session"));
      mark("rbac");
      const result = adminUserDetailQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
      if (!result.success) throw new HttpError("VALIDATION_ERROR");
      mark("validate");
      const account = await db.query.user.findFirst({
        where: eq(users.id, result.data.userId),
        columns: {
          id: true, name: true, email: true, role: true, verifierUnit: true, verifierStudyProgramCode: true,
          emailVerified: true, frozen: true, nim: true, studyProgramCode: true, updatedAt: true,
        },
        with: {
          accessChanges: {
            columns: {
              id: true, actorName: true, action: true, reason: true, createdAt: true,
              previousRole: true, previousUnit: true, previousStudyProgramCode: true,
              nextRole: true, nextUnit: true, nextStudyProgramCode: true,
            },
            orderBy: [desc(userAccessChanges.createdAt), desc(userAccessChanges.id)],
          },
        },
      });
      mark("detail_db");
      if (!account) throw new HttpError("ADMIN_USER_NOT_FOUND");
      const { accessChanges, ...summary } = account;
      const detail = {
        ...accountSummary(summary),
        accessChanges: accessChanges.map((change) => ({ ...change, createdAt: change.createdAt.toISOString() })),
      } satisfies AdminUserDetail;
      mark("transform");
      const response = ok(detail);
      mark("serialize");
      if (instrument) response.headers.set("Server-Timing", timings.join(", "));
      return response;
    }),
    changeVerifierAssignment: endpoint(async (request) => {
      const { principal, session } = await requireSession(auth, request.headers, "admin");
      const input = await readInput(request, config.origin, adminAssignmentInput);
      validateAssignment(input);
      const changed = await withAccount(principal.id, session.id, input.userId, input.expectedUpdatedAt, async (tx, target, actor) => {
        if (target.role === input.role && target.verifierUnit === input.verifierUnit &&
          target.verifierStudyProgramCode === input.studyProgramCode) return target;

        const [updated] = await tx.update(users).set({
          role: input.role,
          verifierUnit: input.verifierUnit,
          verifierStudyProgramCode: input.studyProgramCode,
          updatedAt: new Date(Math.max(Date.now(), target.updatedAt.getTime() + 1)),
        }).where(eq(users.id, target.id)).returning(selection);
        await tx.insert(userAccessChanges).values({
          id: randomUUID(),
          actorId: actor.id,
          actorName: actor.name,
          userId: target.id,
          previousRole: target.role,
          previousUnit: target.verifierUnit,
          previousStudyProgramCode: target.verifierStudyProgramCode,
          nextRole: input.role,
          nextUnit: input.verifierUnit,
          nextStudyProgramCode: input.studyProgramCode,
        });
        await tx.delete(sessions).where(eq(sessions.userId, target.id));
        return updated;
      });
      return ok(accountSummary(changed));
    }),
    manageAdminAccount: endpoint(async (request) => {
      const { principal, session } = await requireSession(auth, request.headers, "admin");
      const input = await readInput(request, config.origin, adminAccountActionInput);
      if (input.action === "freeze" && !input.reason) {
        throw new HttpError("VALIDATION_ERROR", [{ field: "reason", message: "Isi alasan penonaktifan akun." }]);
      }
      let orphaned: string[] = [];
      await withAccount(principal.id, session.id, input.userId, input.expectedUpdatedAt, async (tx, target, actor) => {
        if (input.action !== "delete" && target.frozen === (input.action === "freeze")) return;
        await tx.insert(userAccessChanges).values({
          id: randomUUID(), actorId: actor.id, actorName: actor.name, userId: target.id,
          action: input.action, reason: input.reason,
          previousRole: target.role, previousUnit: target.verifierUnit, previousStudyProgramCode: target.verifierStudyProgramCode,
          nextRole: target.role, nextUnit: target.verifierUnit, nextStudyProgramCode: target.verifierStudyProgramCode,
        });
        if (input.action === "delete") {
          await tx.delete(authVerifications).where(eq(authVerifications.identifier, `email-verification-otp-${target.email}`));
          await tx.delete(authVerifications).where(eq(authVerifications.id, `password-reset:${target.id}`));
          await tx.delete(authAccounts).where(eq(authAccounts.userId, target.id));
          await tx.delete(sessions).where(eq(sessions.userId, target.id));
          const [profile] = await tx.select({ updatedAt: userProfiles.avatarUpdatedAt }).from(userProfiles).where(eq(userProfiles.userId, target.id));
          const drafts = await tx.select({ id: applicationDraftDocuments.id }).from(applicationDraftDocuments)
            .where(eq(applicationDraftDocuments.studentId, target.id));
          await tx.delete(users).where(eq(users.id, target.id));
          orphaned = drafts.map(({ id }) => documentKey(id));
          if (profile?.updatedAt) orphaned.push(avatarKey(target.id, profile.updatedAt));
          return;
        }
        await tx.update(users).set({
          frozen: input.action === "freeze",
          updatedAt: new Date(Math.max(Date.now(), target.updatedAt.getTime() + 1)),
        }).where(eq(users.id, target.id));
        if (input.action === "freeze") await tx.delete(sessions).where(eq(sessions.userId, target.id));
      });
      await discardFiles(orphaned);
      return ok({ action: input.action });
    }),
  };
}