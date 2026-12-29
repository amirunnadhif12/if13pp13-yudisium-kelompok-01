import { and, eq, inArray } from "drizzle-orm";
import type { VerifierUnit } from "../auth/policy";
import type { Database } from "../db";
import { applicationRequirementReviews, applicationUnitReviews } from "../db/schema";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface RejectedRequirement {
  applicationId: string;
  unit: VerifierUnit;
  requirementIndex: number;
  reason: string;
  reviewedAt: Date | null;
  unitDecidedAt: Date | null;
}

/**
 * Files the student has to replace. A verifier's marks count only after the unit itself is rejected,
 * so marks from an unfinished review never reach the student.
 */
export async function listRejectedRequirements(
  db: Database | Transaction,
  applicationIds: string[],
  unit?: VerifierUnit
): Promise<RejectedRequirement[]> {
  if (applicationIds.length === 0) return [];
  const items = applicationRequirementReviews;
  const units = applicationUnitReviews;
  const rows = await db
    .select({
      applicationId: items.applicationId,
      unit: items.unit,
      requirementIndex: items.requirementIndex,
      reason: items.reason,
      reviewedAt: items.reviewedAt,
      unitDecidedAt: units.decidedAt,
    })
    .from(items)
    .innerJoin(units, and(eq(units.applicationId, items.applicationId), eq(units.unit, items.unit)))
    .where(and(
      inArray(items.applicationId, applicationIds),
      eq(items.status, "ditolak"),
      eq(units.status, "ditolak"),
      unit ? eq(items.unit, unit) : undefined
    ))
    .orderBy(items.requirementIndex);
  return rows.map((row) => ({ ...row, reason: row.reason ?? "" }));
}

/** A draft left over from before this rejection is not an answer to it. */
export function isDraftForRejection(
  draft: { unit: VerifierUnit; requirementIndex: number; uploadedAt: Date },
  item: Pick<RejectedRequirement, "unit" | "requirementIndex" | "unitDecidedAt">
) {
  return draft.unit === item.unit && draft.requirementIndex === item.requirementIndex &&
    (!item.unitDecidedAt || draft.uploadedAt >= item.unitDecidedAt);
}
