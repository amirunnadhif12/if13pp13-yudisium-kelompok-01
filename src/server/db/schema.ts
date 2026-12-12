import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";
import { roles, verifierUnits } from "../auth/policy";

const auditColumns = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  emailVerificationRequired: boolean("email_verification_required").notNull().default(false),
  image: text(),
  role: text({ enum: roles }).notNull().default("mahasiswa"),
  verifierUnit: text("verifier_unit", { enum: verifierUnits }),
  nim: text(),
  studyProgramCode: text("study_program_code"),
  ...auditColumns(),
}, (t) => [
  unique("users_email_unique").on(t.email),
  unique("users_nim_unique").on(t.nim),
  check("users_role_unit_check", sql`${t.role} IN ('mahasiswa','verifikator','admin') AND ((${t.role} = 'verifikator' AND ${t.verifierUnit} IS NOT NULL AND ${t.verifierUnit} IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')) OR (${t.role} <> 'verifikator' AND ${t.verifierUnit} IS NULL))`),
  check("users_profile_check", sql`(${t.nim} IS NULL AND ${t.studyProgramCode} IS NULL) OR (${t.role} = 'mahasiswa' AND ${t.nim} IS NOT NULL AND ${t.studyProgramCode} IS NOT NULL)`),
]);

export const authAccounts = pgTable("auth_accounts", {
  id: text().primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  providerId: text("provider_id", { enum: ["credential", "google"] }).notNull(),
  accountId: text("account_id").notNull(),
  password: text("password_hash"),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  scope: text(),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  ...auditColumns(),
}, (t) => [
  unique("auth_accounts_provider_account_unique").on(t.providerId, t.accountId),
  unique("auth_accounts_user_provider_unique").on(t.userId, t.providerId),
  check("auth_accounts_credential_check", sql`(${t.providerId} = 'credential' AND ${t.accountId} = ${t.userId} AND ${t.password} IS NOT NULL) OR (${t.providerId} = 'google' AND ${t.password} IS NULL)`),
]);

export const sessions = pgTable("sessions", {
  id: text().primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  token: text().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  ...auditColumns(),
}, (t) => [
  unique("sessions_token_unique").on(t.token),
  index("sessions_user_id_idx").on(t.userId),
  index("sessions_expires_at_idx").on(t.expiresAt),
]);

export const authVerifications = pgTable("auth_verifications", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ...auditColumns(),
}, (t) => [
  index("auth_verifications_identifier_idx").on(t.identifier),
  index("auth_verifications_expires_at_idx").on(t.expiresAt),
]);

export const authSchema = { user: users, account: authAccounts, session: sessions, verification: authVerifications };
export type UserRow = typeof users.$inferSelect;
