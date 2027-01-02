import { eq, inArray } from "drizzle-orm";
import { revisionUnitId, STUDENT_HOME_PATH, STUDENT_REVISION_PATH } from "../../lib/student-paths";
import type { SendVerificationResult } from "../auth/email-delivery";
import { audit } from "../auth/http";
import type { VerifierUnit } from "../auth/policy";
import type { Database } from "../db";
import { users, yudisiumApplications, yudisiumPeriods } from "../db/schema";

export type ResultEmailDelivery = { sender: SendVerificationResult; schedule: (task: () => Promise<void>) => void };

type Decision = { applicationId: string; unit: VerifierUnit; reason: string | null; completed: boolean };

/** Demo and test accounts use reserved domains. Mail to them always bounces, which hurts the sender's reputation. */
export function canReceiveEmail(email: string) {
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  return !/(^|\.)(test|example|invalid|localhost)$|(^|\.)example\.(com|net|org)$/.test(domain);
}

const studentOfApplication = (db: Database) =>
  db
    .select({ id: yudisiumApplications.id, email: users.email, frozen: users.frozen, periodName: yudisiumPeriods.name })
    .from(yudisiumApplications)
    .innerJoin(users, eq(users.id, yudisiumApplications.studentId))
    .innerJoin(yudisiumPeriods, eq(yudisiumPeriods.id, yudisiumApplications.periodId));

/** Tells each student that the Admin stopped or reactivated their application. One failed email does not hold back the rest. */
export function scheduleStatusEmails(
  db: Database,
  delivery: ResultEmailDelivery | undefined,
  origin: string,
  requestId: string,
  notice: { kind: "stopped"; reason: string } | { kind: "reactivated" },
  applicationIds: string[]
) {
  if (!delivery || applicationIds.length === 0) return;
  delivery.schedule(async () => {
    try {
      const students = new Map(
        (await studentOfApplication(db).where(inArray(yudisiumApplications.id, applicationIds))).map((student) => [student.id, student])
      );
      const url = new URL(STUDENT_HOME_PATH, origin);
      for (const applicationId of applicationIds) {
        const student = students.get(applicationId);
        if (!student || student.frozen || !canReceiveEmail(student.email)) continue;
        await delivery
          .sender(student.email, { ...notice, periodName: student.periodName, url })
          .catch(() => audit("RESULT_EMAIL_DELIVERY_FAILED", requestId));
      }
    } catch {
      audit("RESULT_EMAIL_DELIVERY_FAILED", requestId);
    }
  });
}

/**
 * Tells the student about a saved decision once the response is sent, so a slow or failing
 * mail server never undoes it. Only a rejection or the sixth approval is worth an email.
 */
export function scheduleResultEmail(
  db: Database,
  delivery: ResultEmailDelivery | undefined,
  origin: string,
  requestId: string,
  { applicationId, unit, reason, completed }: Decision
) {
  if (!delivery || (!completed && !reason)) return;
  delivery.schedule(async () => {
    try {
      const [student] = await studentOfApplication(db).where(eq(yudisiumApplications.id, applicationId));
      if (!student || student.frozen || !canReceiveEmail(student.email)) return;

      const { periodName } = student;
      if (completed) {
        await delivery.sender(student.email, { kind: "completed", periodName, url: new URL(STUDENT_HOME_PATH, origin) });
      } else if (reason) {
        const url = new URL(STUDENT_REVISION_PATH, origin);
        url.hash = revisionUnitId(applicationId, unit);
        await delivery.sender(student.email, { kind: "rejected", unit, reason, periodName, url });
      }
    } catch {
      audit("RESULT_EMAIL_DELIVERY_FAILED", requestId);
    }
  });
}
