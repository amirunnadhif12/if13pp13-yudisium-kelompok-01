import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { HttpError } from "../auth/http";
import { verifierUnits } from "../auth/policy";
import type { Database } from "../db";
import { applicationUnitReviews, users, yudisiumApplications, yudisiumPeriods } from "../db/schema";
import type { Transaction } from "./application-state";
import { isYudisiumPeriodOpen } from "./period-status";
import { resolveActiveApplication } from "./stop-application";

export async function requireOpenYudisiumPeriod(tx: Transaction, periodId: string, activity: "submission" | "revision") {
  const reject = () => new HttpError(activity === "revision" ? "YUDISIUM_REVISION_CLOSED" : "YUDISIUM_PERIOD_CLOSED");
  const idMatch = eq(yudisiumPeriods.id, periodId);
  const [period] = await tx.select({
    name: yudisiumPeriods.name,
    isActive: yudisiumPeriods.isActive,
    requirements: yudisiumPeriods.requirements,
  }).from(yudisiumPeriods).where(idMatch).for("share");
  if (!period?.isActive) throw reject();

  // Start the time check after acquiring the lock so a wait cannot carry an expired request through.
  const [availability] = await tx.select({ isOpen: isYudisiumPeriodOpen }).from(yudisiumPeriods).where(idMatch);
  if (!availability?.isOpen) throw reject();
  return period;
}

export function submitApplication(db: Database, studentId: string, periodId: string) {
  return db.transaction(async (tx) => {
    const [student] = await tx.select({
      id: users.id, name: users.name, email: users.email, role: users.role, frozen: users.frozen, nim: users.nim, studyProgramCode: users.studyProgramCode,
      emailVerified: users.emailVerified, emailVerificationRequired: users.emailVerificationRequired,
    }).from(users).where(eq(users.id, studentId)).for("no key update");
    if (!student || student.role !== "mahasiswa" || student.frozen || !student.nim || !student.studyProgramCode ||
      (student.emailVerificationRequired && !student.emailVerified)) throw new HttpError("FORBIDDEN");

    const { name: periodName, requirements: requirementsSnapshot } = await requireOpenYudisiumPeriod(tx, periodId, "submission");
    await resolveActiveApplication(tx, { student, periodId, periodName });
    const [application] = await tx.insert(yudisiumApplications).values({ id: randomUUID(), studentId, periodId, requirementsSnapshot })
      .onConflictDoNothing()
      .returning({ id: yudisiumApplications.id, periodId: yudisiumApplications.periodId, submittedAt: yudisiumApplications.submittedAt });
    if (!application) throw new HttpError("YUDISIUM_APPLICATION_EXISTS");

    await tx.insert(applicationUnitReviews).values(verifierUnits.map((unit) => ({ id: randomUUID(), applicationId: application.id, unit })));
    return application;
  });
}
