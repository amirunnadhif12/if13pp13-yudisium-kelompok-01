import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { StopSkipReason } from "../../lib/admin-applications";
import { HttpError } from "../auth/http";
import type { Database } from "../db";
import { applicationVerificationEvents, users, yudisiumApplications, yudisiumPeriods } from "../db/schema";
import { isActiveApplication, stuckApplicationIds, type Transaction } from "./application-state";

type Actor = { id: string; name: string; email: string; role: "admin" | "mahasiswa" };

/** Always later than the old value, so a screen that shows the old data is noticed. */
const laterThan = (previous: Date) => new Date(Math.max(Date.now(), previous.getTime() + 1));

function recordEvent(
  tx: Transaction,
  input: { applicationId: string; eventType: "stopped" | "reactivated"; reason: string | null; actor: Actor; at: Date }
) {
  const { actor } = input;
  return tx.insert(applicationVerificationEvents).values({
    id: randomUUID(),
    applicationId: input.applicationId,
    eventType: input.eventType,
    reason: input.reason,
    actorId: actor.id,
    actorName: actor.name,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: input.at,
  });
}

/** The caller must hold the lock on the application. Unit decisions, files and the completion date stay as they are. */
export async function recordStop(
  tx: Transaction,
  input: { applicationId: string; reason: string; actor: Actor; at: Date }
) {
  await tx
    .update(yudisiumApplications)
    .set({ stoppedAt: input.at, updatedAt: input.at })
    .where(eq(yudisiumApplications.id, input.applicationId));
  await recordEvent(tx, { ...input, eventType: "stopped" });
}

export function stopApplication(
  db: Database,
  input: { applicationId: string; expectedUpdatedAt: string; reason: string; actor: Actor }
): Promise<"stopped" | StopSkipReason> {
  return db.transaction(async (tx) => {
    const [application] = await tx
      .select({ stoppedAt: yudisiumApplications.stoppedAt, updatedAt: yudisiumApplications.updatedAt })
      .from(yudisiumApplications)
      .where(eq(yudisiumApplications.id, input.applicationId))
      .for("update");
    if (!application) return "not_found";
    // Checked first, so sending the same request again does not look like someone else's change.
    if (application.stoppedAt) return "already_stopped";
    if (application.updatedAt.getTime() !== Date.parse(input.expectedUpdatedAt)) return "changed";

    await recordStop(tx, { ...input, at: laterThan(application.updatedAt) });
    return "stopped";
  });
}

/** Returns false when the application was active already, for example after the same request was sent twice. */
export function reactivateApplication(
  db: Database,
  input: { applicationId: string; expectedUpdatedAt: string; actor: Actor }
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const idMatch = eq(yudisiumApplications.id, input.applicationId);
    const [found] = await tx.select({ studentId: yudisiumApplications.studentId }).from(yudisiumApplications).where(idMatch);
    if (!found) throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
    // Account first, then application: the same order as sending a new application.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, found.studentId)).for("no key update");
    const [application] = await tx
      .select({ stoppedAt: yudisiumApplications.stoppedAt, updatedAt: yudisiumApplications.updatedAt })
      .from(yudisiumApplications)
      .where(idMatch)
      .for("update");
    if (!application) throw new HttpError("ADMIN_APPLICATION_NOT_FOUND");
    if (!application.stoppedAt) return false;
    if (application.updatedAt.getTime() !== Date.parse(input.expectedUpdatedAt)) throw new HttpError("APPLICATION_CHANGED");

    const other = await findOtherActiveApplication(tx, found.studentId, input.applicationId);
    if (other) {
      throw new HttpError("ACTIVE_APPLICATION_EXISTS", undefined, undefined, `Mahasiswa sudah punya pengajuan aktif di ${other.periodName}.`);
    }

    const at = laterThan(application.updatedAt);
    await tx.update(yudisiumApplications).set({ stoppedAt: null, updatedAt: at }).where(idMatch);
    await recordEvent(tx, { ...input, eventType: "reactivated", reason: null, at });
    return true;
  });
}

type ActiveApplication = { id: string; periodId: string; periodName: string; updatedAt: Date; stuck: boolean };

/** Throws when an application of the student is still running. What is left cannot continue, so it makes room. */
function requireRoomForApplication(active: ActiveApplication[], periodId: string) {
  if (active.some((application) => application.periodId === periodId)) throw new HttpError("YUDISIUM_APPLICATION_EXISTS");
  const running = active.find(({ stuck }) => !stuck);
  if (running) {
    throw new HttpError("ACTIVE_APPLICATION_EXISTS", undefined, undefined, `Anda masih punya pengajuan aktif di ${running.periodName}.`);
  }
}

function listActiveApplications(tx: Transaction, studentId: string): Promise<ActiveApplication[]> {
  return tx
    .select({
      id: yudisiumApplications.id,
      periodId: yudisiumApplications.periodId,
      periodName: yudisiumPeriods.name,
      updatedAt: yudisiumApplications.updatedAt,
      stuck: inArray(yudisiumApplications.id, stuckApplicationIds).mapWith(Boolean),
    })
    .from(yudisiumApplications)
    .innerJoin(yudisiumPeriods, eq(yudisiumPeriods.id, yudisiumApplications.periodId))
    .where(and(eq(yudisiumApplications.studentId, studentId), isActiveApplication));
}

/** So a student does not upload files that will be refused when they are sent. */
export async function checkRoomForApplication(tx: Transaction, studentId: string, periodId: string) {
  requireRoomForApplication(await listActiveApplications(tx, studentId), periodId);
}

/**
 * Makes room for a new application: stops the ones that cannot continue, and refuses when one still can.
 * The caller must hold the lock on the student's account, so no other application can start in between.
 */
export async function resolveActiveApplication(
  tx: Transaction,
  input: { student: Omit<Actor, "role">; periodId: string; periodName: string }
) {
  const { student } = input;
  // Locked before the check below, so a decision or a resend that is being saved counts.
  await tx
    .select({ id: yudisiumApplications.id })
    .from(yudisiumApplications)
    .where(and(eq(yudisiumApplications.studentId, student.id), isActiveApplication))
    .orderBy(asc(yudisiumApplications.id))
    .for("update");
  const active = await listActiveApplications(tx, student.id);
  requireRoomForApplication(active, input.periodId);
  for (const { id, updatedAt } of active) {
    await recordStop(tx, {
      applicationId: id,
      reason: `Dilanjutkan di ${input.periodName}`,
      actor: { ...student, role: "mahasiswa" },
      at: laterThan(updatedAt),
    });
  }
}

export async function findOtherActiveApplication(db: Database | Transaction, studentId: string, applicationId: string) {
  const [other] = await db
    .select({ id: yudisiumApplications.id, periodName: yudisiumPeriods.name })
    .from(yudisiumApplications)
    .innerJoin(yudisiumPeriods, eq(yudisiumPeriods.id, yudisiumApplications.periodId))
    .where(and(eq(yudisiumApplications.studentId, studentId), ne(yudisiumApplications.id, applicationId), isActiveApplication))
    .limit(1);
  return other ?? null;
}
