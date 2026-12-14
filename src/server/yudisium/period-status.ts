import { sql } from "drizzle-orm";
import type { YudisiumPeriodStatus } from "../../lib/yudisium-periods";
import { yudisiumPeriods } from "../db/schema";

const { isActive, startsAt, endsAt } = yudisiumPeriods;
const now = sql`statement_timestamp()`;

export const isYudisiumPeriodOpen = sql<boolean>`(${isActive}
  and (${startsAt} is null or ${startsAt} <= ${now})
  and (${endsAt} is null or ${endsAt} > ${now}))`;

export const yudisiumPeriodStatus = sql<YudisiumPeriodStatus>`case
  when ${isYudisiumPeriodOpen} then 'open'
  when ${isActive} and ${startsAt} > ${now} and (${endsAt} is null or ${endsAt} > ${now}) then 'scheduled'
  else 'closed'
end`;
