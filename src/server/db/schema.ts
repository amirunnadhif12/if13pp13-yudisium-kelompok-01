import { relations, sql } from "drizzle-orm";
import { boolean, check, customType, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";
import {
  APPLICATION_UNIT_STATUSES,
  APPLICATION_VERIFICATION_ACTOR_ROLES,
  APPLICATION_VERIFICATION_EVENT_TYPES,
} from "../../lib/admin-applications";
import { AVATAR_MIME_TYPES } from "../../lib/account-settings";
import {
  STUDENT_DOCUMENT_ALLOWED_MIME_TYPES,
  STUDENT_DOCUMENT_MAX_BYTES,
} from "../../lib/student-applications";
import { roles, verifierUnits } from "../auth/policy";
import type { PeriodRequirements } from "../../lib/yudisium-requirements";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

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
  frozen: boolean().notNull().default(false),
  image: text(),
  role: text({ enum: roles }).notNull().default("mahasiswa"),
  verifierUnit: text("verifier_unit", { enum: verifierUnits }),
  verifierStudyProgramCode: text("verifier_study_program_code"),
  nim: text(),
  studyProgramCode: text("study_program_code"),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
  ...auditColumns(),
}, (t) => [
  unique("users_email_unique").on(t.email),
  unique("users_nim_unique").on(t.nim),
  check("users_role_unit_check", sql`${t.role} IN ('mahasiswa','verifikator','admin') AND ((${t.role} = 'verifikator' AND ${t.verifierUnit} IS NOT NULL AND ${t.verifierUnit} IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')) OR (${t.role} <> 'verifikator' AND ${t.verifierUnit} IS NULL))`),
  check("users_profile_check", sql`(${t.nim} IS NULL) = (${t.studyProgramCode} IS NULL)`),
  check("users_verifier_program_check", sql`${t.verifierStudyProgramCode} IS NULL OR (${t.role} = 'verifikator' AND ${t.verifierUnit} IS NOT DISTINCT FROM 'kaprodi')`),
]);

/** Self-service data. Kept apart from `users` so session queries never load image bytes. */
export const userProfiles = pgTable("user_profiles", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  phone: text(),
  /** Only photos from before the move to Storage. */
  avatar: bytea(),
  avatarMimeType: text("avatar_mime_type", { enum: AVATAR_MIME_TYPES }),
  avatarUpdatedAt: timestamp("avatar_updated_at", { withTimezone: true }),
  ...auditColumns(),
}, (t) => [
  check("user_profiles_phone_check", sql`${t.phone} ~ '^[+][1-9][0-9]{7,14}$'`),
  check("user_profiles_avatar_check", sql`(${t.avatarMimeType} IS NULL) = (${t.avatarUpdatedAt} IS NULL) AND (${t.avatarMimeType} IS NULL OR ${t.avatarMimeType} IN ('image/jpeg','image/png')) AND (${t.avatar} IS NULL OR (${t.avatarMimeType} IS NOT NULL AND octet_length(${t.avatar}) BETWEEN 1 AND 524288))`),
]).enableRLS();

export const userAccessChanges = pgTable("user_access_changes", {
  id: text().primaryKey(),
  actorId: text("actor_id").notNull(),
  actorName: text("actor_name").notNull(),
  userId: text("user_id").notNull(),
  action: text({ enum: ["assignment", "freeze", "unfreeze", "delete"] }).notNull().default("assignment"),
  reason: text(),
  previousRole: text("previous_role", { enum: roles }).notNull(),
  previousUnit: text("previous_unit", { enum: verifierUnits }),
  previousStudyProgramCode: text("previous_study_program_code"),
  nextRole: text("next_role", { enum: roles }).notNull(),
  nextUnit: text("next_unit", { enum: verifierUnits }),
  nextStudyProgramCode: text("next_study_program_code"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("user_access_changes_user_created_idx").on(t.userId, t.createdAt)]).enableRLS();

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

export const yudisiumPeriods = pgTable("yudisium_periods", {
  id: text().primaryKey(),
  code: text().notNull(),
  name: text().notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  isActive: boolean("is_active").notNull().default(false),
  requirements: jsonb().$type<PeriodRequirements>().notNull().default({}),
  ...auditColumns(),
}, (t) => [
  unique("yudisium_periods_code_unique").on(t.code),
  index("yudisium_periods_active_idx").on(t.isActive),
]).enableRLS();

export const yudisiumApplications = pgTable("yudisium_applications", {
  id: text().primaryKey(),
  studentId: text("student_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  periodId: text("period_id").notNull().references(() => yudisiumPeriods.id, { onDelete: "restrict" }),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  /** Set while an application is stopped. Who and why is in the latest "stopped" event. */
  stoppedAt: timestamp("stopped_at", { withTimezone: true }),
  requirementsSnapshot: jsonb("requirements_snapshot").$type<PeriodRequirements>().notNull().default({}),
  ...auditColumns(),
}, (t) => [
  unique("yudisium_applications_student_period_unique").on(t.studentId, t.periodId),
  index("yudisium_applications_period_idx").on(t.periodId),
  index("yudisium_applications_student_idx").on(t.studentId),
  index("yudisium_applications_submitted_idx").on(t.submittedAt),
]).enableRLS();

export const applicationUnitReviews = pgTable("application_unit_reviews", {
  id: text().primaryKey(),
  applicationId: text("application_id").notNull().references(() => yudisiumApplications.id, { onDelete: "cascade" }),
  unit: text({ enum: verifierUnits }).notNull(),
  status: text({ enum: APPLICATION_UNIT_STATUSES }).notNull().default("menunggu"),
  note: text(),
  reviewerId: text("reviewer_id").references(() => users.id, { onDelete: "set null" }),
  reviewerName: text("reviewer_name"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  resubmittedAt: timestamp("resubmitted_at", { withTimezone: true }),
  revisionCount: integer("revision_count").notNull().default(0),
  ...auditColumns(),
}, (t) => [
  unique("application_unit_reviews_app_unit_unique").on(t.applicationId, t.unit),
  index("application_unit_reviews_app_idx").on(t.applicationId),
  index("application_unit_reviews_unit_status_idx").on(t.unit, t.status),
  check("application_unit_reviews_unit_check", sql`${t.unit} IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')`),
  check("application_unit_reviews_status_check", sql`${t.status} IN ('menunggu','disetujui','ditolak')`),
  check("application_unit_reviews_revision_check", sql`${t.revisionCount} >= 0`),
]).enableRLS();

export const applicationRequirementReviews = pgTable("application_requirement_reviews", {
  id: text().primaryKey(),
  applicationId: text("application_id").notNull().references(() => yudisiumApplications.id, { onDelete: "cascade" }),
  unit: text({ enum: verifierUnits }).notNull(),
  requirementIndex: integer("requirement_index").notNull(),
  status: text({ enum: APPLICATION_UNIT_STATUSES }).notNull().default("menunggu"),
  reason: text(),
  reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  ...auditColumns(),
}, (t) => [
  unique("application_requirement_reviews_app_unit_index_unique").on(t.applicationId, t.unit, t.requirementIndex),
  check("application_requirement_reviews_unit_check", sql`${t.unit} IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')`),
  check("application_requirement_reviews_index_check", sql`${t.requirementIndex} >= 0`),
  check("application_requirement_reviews_status_reason_check", sql`(${t.status} = 'ditolak' AND ${t.reason} IS NOT NULL AND length(btrim(${t.reason})) BETWEEN 1 AND 500 AND ${t.reason} = btrim(${t.reason})) OR (${t.status} IN ('menunggu','disetujui') AND ${t.reason} IS NULL)`),
]).enableRLS();

export const applicationVerificationEvents = pgTable("application_verification_events", {
  id: text().primaryKey(),
  applicationId: text("application_id").notNull().references(() => yudisiumApplications.id, { onDelete: "cascade" }),
  /** Null for events about the whole application. */
  unit: text({ enum: verifierUnits }),
  eventType: text("event_type", { enum: APPLICATION_VERIFICATION_EVENT_TYPES }).notNull(),
  decisionStatus: text("decision_status", { enum: APPLICATION_UNIT_STATUSES }),
  reason: text(),
  actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
  actorName: text("actor_name").notNull(),
  actorEmail: text("actor_email"),
  actorRole: text("actor_role", { enum: APPLICATION_VERIFICATION_ACTOR_ROLES }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("application_verification_events_app_created_idx").on(t.applicationId, t.createdAt),
  index("application_verification_events_app_unit_created_idx").on(t.applicationId, t.unit, t.createdAt),
  check("application_verification_events_unit_check", sql`${t.unit} IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')`),
  check(
    "application_verification_events_type_status_check",
    // A comparison with NULL is not false, so the unit events have to rule it out first.
    sql`((${t.eventType} IN ('approved','rejected','resubmitted') AND ${t.unit} IS NOT NULL AND ${t.decisionStatus} IS NOT NULL AND ((${t.eventType} = 'approved' AND ${t.decisionStatus} = 'disetujui' AND ${t.actorRole} = 'verifikator') OR (${t.eventType} = 'rejected' AND ${t.decisionStatus} = 'ditolak' AND ${t.actorRole} = 'verifikator' AND ${t.reason} IS NOT NULL AND btrim(${t.reason}) <> '') OR (${t.eventType} = 'resubmitted' AND ${t.decisionStatus} = 'menunggu' AND ${t.actorRole} = 'mahasiswa'))) OR (${t.eventType} = 'stopped' AND ${t.unit} IS NULL AND ${t.decisionStatus} IS NULL AND ${t.actorRole} IN ('admin','mahasiswa') AND ${t.reason} IS NOT NULL AND length(btrim(${t.reason})) BETWEEN 1 AND 500) OR (${t.eventType} = 'reactivated' AND ${t.unit} IS NULL AND ${t.decisionStatus} IS NULL AND ${t.actorRole} = 'admin' AND ${t.reason} IS NULL))`,
  ),
]).enableRLS();

export const applicationDocuments = pgTable("application_documents", {
  id: text().primaryKey(),
  applicationId: text("application_id").notNull().references(() => yudisiumApplications.id, { onDelete: "cascade" }),
  unit: text({ enum: verifierUnits }).notNull(),
  requirementIndex: integer("requirement_index").notNull(),
  requirementName: text("requirement_name").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type", { enum: STUDENT_DOCUMENT_ALLOWED_MIME_TYPES }).notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  version: integer().notNull().default(1),
  /** Set once a newer version replaces this file. The current version has none. */
  supersededAt: timestamp("superseded_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
}, (t) => [
  unique("application_documents_app_unit_req_version_unique").on(t.applicationId, t.unit, t.requirementIndex, t.version),
  uniqueIndex("application_documents_current_unique").on(t.applicationId, t.unit, t.requirementIndex).where(sql`${t.supersededAt} IS NULL`),
  index("application_documents_app_unit_idx").on(t.applicationId, t.unit),
  check("application_documents_unit_check", sql`${t.unit} IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')`),
  check("application_documents_mime_check", sql`${t.mimeType} IN ('application/pdf','image/jpeg','image/png')`),
  check("application_documents_size_check", sql`${t.sizeBytes} > 0 AND ${t.sizeBytes} <= ${sql.raw(String(STUDENT_DOCUMENT_MAX_BYTES))}`),
  check("application_documents_req_index_check", sql`${t.requirementIndex} >= 0`),
  check("application_documents_version_check", sql`${t.version} >= 1`),
  check("application_documents_superseded_check", sql`(${t.supersededAt} IS NULL) = (${t.rejectionReason} IS NULL)`),
]).enableRLS();

/** Only files from before the move to Storage. New files are in the bucket, see src/server/storage. */
export const applicationDocumentContents = pgTable("application_document_contents", {
  documentId: text("document_id").primaryKey().references(() => applicationDocuments.id, { onDelete: "cascade" }),
  content: bytea().notNull(),
}).enableRLS();

/**
 * Files a student has uploaded but not sent yet: for a first submission, or to replace a rejected file.
 * Sending moves them into application_documents.
 */
export const applicationDraftDocuments = pgTable("application_draft_documents", {
  id: text().primaryKey(),
  studentId: text("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  periodId: text("period_id").notNull().references(() => yudisiumPeriods.id, { onDelete: "cascade" }),
  unit: text({ enum: verifierUnits }).notNull(),
  requirementIndex: integer("requirement_index").notNull(),
  requirementName: text("requirement_name").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type", { enum: STUDENT_DOCUMENT_ALLOWED_MIME_TYPES }).notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  /** Null for files in Storage. */
  content: bytea(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("application_draft_documents_slot_unique").on(t.studentId, t.periodId, t.unit, t.requirementIndex),
  index("application_draft_documents_period_idx").on(t.periodId),
  check("application_draft_documents_unit_check", sql`${t.unit} IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')`),
  check("application_draft_documents_mime_check", sql`${t.mimeType} IN ('application/pdf','image/jpeg','image/png')`),
  check("application_draft_documents_size_check", sql`${t.sizeBytes} BETWEEN 1 AND ${sql.raw(String(STUDENT_DOCUMENT_MAX_BYTES))} AND octet_length(${t.content}) = ${t.sizeBytes}`),
  check("application_draft_documents_req_index_check", sql`${t.requirementIndex} >= 0`),
]).enableRLS();

export const authSchema = { user: users, account: authAccounts, session: sessions, verification: authVerifications };
export const relationalSchema = {
  ...authSchema,
  userAccessChanges,
  yudisiumPeriods,
  yudisiumApplications,
  applicationUnitReviews,
  applicationVerificationEvents,
  applicationDocuments,
  applicationDocumentContents,
  applicationDraftDocuments,
  userRelations: relations(users, ({ many }) => ({
    accessChanges: many(userAccessChanges),
    applications: many(yudisiumApplications),
  })),
  accessChangeRelations: relations(userAccessChanges, ({ one }) => ({
    user: one(users, { fields: [userAccessChanges.userId], references: [users.id] }),
  })),
  sessionRelations: relations(sessions, ({ one }) => ({
    user: one(users, { fields: [sessions.userId], references: [users.id] }),
  })),
  periodRelations: relations(yudisiumPeriods, ({ many }) => ({
    applications: many(yudisiumApplications),
  })),
  applicationRelations: relations(yudisiumApplications, ({ one, many }) => ({
    student: one(users, { fields: [yudisiumApplications.studentId], references: [users.id] }),
    period: one(yudisiumPeriods, { fields: [yudisiumApplications.periodId], references: [yudisiumPeriods.id] }),
    unitReviews: many(applicationUnitReviews),
    verificationEvents: many(applicationVerificationEvents),
    documents: many(applicationDocuments),
  })),
  unitReviewRelations: relations(applicationUnitReviews, ({ one }) => ({
    application: one(yudisiumApplications, { fields: [applicationUnitReviews.applicationId], references: [yudisiumApplications.id] }),
    reviewer: one(users, { fields: [applicationUnitReviews.reviewerId], references: [users.id] }),
  })),
  verificationEventRelations: relations(applicationVerificationEvents, ({ one }) => ({
    application: one(yudisiumApplications, { fields: [applicationVerificationEvents.applicationId], references: [yudisiumApplications.id] }),
    actor: one(users, { fields: [applicationVerificationEvents.actorId], references: [users.id] }),
  })),
  documentRelations: relations(applicationDocuments, ({ one }) => ({
    application: one(yudisiumApplications, { fields: [applicationDocuments.applicationId], references: [yudisiumApplications.id] }),
    content: one(applicationDocumentContents, { fields: [applicationDocuments.id], references: [applicationDocumentContents.documentId] }),
  })),
  documentContentRelations: relations(applicationDocumentContents, ({ one }) => ({
    document: one(applicationDocuments, { fields: [applicationDocumentContents.documentId], references: [applicationDocuments.id] }),
  })),
};
export type UserRow = typeof users.$inferSelect;
export type YudisiumPeriodRow = typeof yudisiumPeriods.$inferSelect;
export type YudisiumApplicationRow = typeof yudisiumApplications.$inferSelect;
export type ApplicationUnitReviewRow = typeof applicationUnitReviews.$inferSelect;
export type ApplicationVerificationEventRow = typeof applicationVerificationEvents.$inferSelect;
export type ApplicationDocumentRow = typeof applicationDocuments.$inferSelect;
