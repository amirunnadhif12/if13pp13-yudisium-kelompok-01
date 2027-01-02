import { and, eq, isNull, not, sql } from "drizzle-orm";
import type { Database } from "../db";
import { applicationUnitReviews, yudisiumApplications, yudisiumPeriods } from "../db/schema";
import { isYudisiumPeriodOpen } from "./period-status";

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** An application counts until it is stopped. One that all units approved is still active. */
export const isActiveApplication = isNull(yudisiumApplications.stoppedAt);

/**
 * IDs of active applications that cannot continue: a unit rejected them, and the period no longer
 * accepts a revision. Every list, count and automatic stop uses this one rule.
 */
export const stuckApplicationIds = sql`(
  select ${yudisiumApplications.id} from ${yudisiumApplications}
    join ${yudisiumPeriods} on ${yudisiumPeriods.id} = ${yudisiumApplications.periodId}
  where ${and(isActiveApplication, isNull(yudisiumApplications.completedAt), not(isYudisiumPeriodOpen))}
    and exists (
      select 1 from ${applicationUnitReviews}
      where ${and(eq(applicationUnitReviews.applicationId, yudisiumApplications.id), eq(applicationUnitReviews.status, "ditolak"))}
    )
)`;
