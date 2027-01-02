import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  APPLICATION_UNIT_STATUSES, APPLICATION_VERIFICATION_ACTOR_ROLES, APPLICATION_VERIFICATION_EVENT_TYPES,
} from "../../lib/admin-applications";
import type { Database } from "../db";
import { applicationUnitReviews, applicationVerificationEvents, users, yudisiumApplications, yudisiumPeriods } from "../db/schema";
import { stuckApplicationIds } from "../yudisium/application-state";
import { isYudisiumPeriodOpen } from "../yudisium/period-status";
import { endpoint, HttpError, ok } from "./http";
import { verifierUnits } from "./policy";
import { requireSession } from "./require-session";
import type { SessionService } from "./session";

export const adminDashboardQuery = z.object({
  periodId: z.string().trim().min(1).max(128).refine((id) => !id.includes("\0")).optional(),
});

const count = z.number().int().nonnegative();
const timestamp = z.iso.datetime({ offset: true });
export const adminDashboardResponse = z.strictObject({
  period: z.strictObject({ id: z.string(), code: z.string(), name: z.string(), isActive: z.boolean() }).nullable(),
  /** total adds up menunggu, ditolak and lengkap. Stopped applications are counted apart. */
  statistics: z.strictObject({ total: count, menunggu: count, ditolak: count, lengkap: count, dihentikan: count }),
  /** Over every period, because these wait in periods that are not open. */
  stuckApplications: count,
  unitQueues: z.array(z.strictObject({ unit: z.enum(verifierUnits), menunggu: count })).length(verifierUnits.length),
  unattendedApplications: z.array(z.strictObject({
    applicationId: z.string(), studentName: z.string(), nim: z.string().nullable(),
    submittedAt: timestamp, waitingDays: count, status: z.literal("menunggu"),
  })).max(20),
  recentActivities: z.array(z.strictObject({
    id: z.string(), applicationId: z.string(), unit: z.enum(verifierUnits).nullable(),
    eventType: z.enum(APPLICATION_VERIFICATION_EVENT_TYPES), decisionStatus: z.enum(APPLICATION_UNIT_STATUSES).nullable(),
    actorName: z.string(), actorRole: z.enum(APPLICATION_VERIFICATION_ACTOR_ROLES), createdAt: timestamp,
  })).max(10),
});

type Dashboard = z.infer<typeof adminDashboardResponse>;
type DashboardRow = Omit<Dashboard, "unitQueues"> & {
  unitDecisions: Partial<Record<(typeof verifierUnits)[number], number>>;
};

export function adminDashboardStatement(periodId?: string) {
  return sql`
    with selected_period as (
      select id, code, name, ${isYudisiumPeriodOpen} as is_active
      from ${yudisiumPeriods}
      where ${periodId === undefined ? isYudisiumPeriodOpen : sql`id = ${periodId}`}
      order by starts_at desc nulls last, created_at desc, id desc
      limit 1
    ),
    selected_applications as (
      select a.id, a.student_id, a.submitted_at, a.stopped_at
      from ${yudisiumApplications} a join selected_period p on p.id = a.period_id
    ),
    active_applications as (
      select id, student_id, submitted_at from selected_applications where stopped_at is null
    ),
    selected_reviews as (
      select r.application_id, r.unit, r.status,
        (r.status <> 'menunggu' or r.decided_at is not null or r.resubmitted_at is not null) as acted
      from ${applicationUnitReviews} r join active_applications a on a.id = r.application_id
    ),
    review_progress as (
      select application_id, count(*) filter (where status = 'disetujui') as approvals,
        bool_or(status = 'ditolak') as rejected, bool_or(acted) as acted
      from selected_reviews
      group by application_id
    ),
    application_statuses as (
      select a.id, a.student_id, a.submitted_at, coalesce(r.acted, false) as acted,
        case
          when r.approvals = ${verifierUnits.length} then 'lengkap'
          when r.rejected then 'ditolak'
          else 'menunggu'
        end as status
      from active_applications a left join review_progress r on r.application_id = a.id
    ),
    unit_decisions as (
      select unit, count(*) as total
      from selected_reviews where status <> 'menunggu' group by unit
    ),
    unattended as (
      select a.id, a.student_id, a.submitted_at
      from application_statuses a
      where a.status = 'menunggu' and not a.acted and not exists (
        select 1 from ${applicationVerificationEvents} e where e.application_id = a.id and e.unit is not null
      )
      order by a.submitted_at, a.id
      limit 20
    ),
    activities as (
      select e.id, e.application_id, e.unit, e.event_type, e.decision_status, e.actor_name, e.actor_role, e.created_at
      from ${applicationVerificationEvents} e join selected_applications a on a.id = e.application_id
      order by e.created_at desc, e.id desc
      limit 10
    )
    select
      (select jsonb_build_object('id', id, 'code', code, 'name', name, 'isActive', is_active)
        from selected_period) as period,
      (select jsonb_build_object(
          'total', count(*), 'menunggu', count(*) filter (where status = 'menunggu'),
          'ditolak', count(*) filter (where status = 'ditolak'), 'lengkap', count(*) filter (where status = 'lengkap'),
          'dihentikan', (select count(*) from selected_applications where stopped_at is not null))
        from application_statuses) as statistics,
      (select count(*)::integer from ${stuckApplicationIds} stuck) as "stuckApplications",
      coalesce((select jsonb_object_agg(unit, total) from unit_decisions), '{}'::jsonb) as "unitDecisions",
      coalesce((select jsonb_agg(jsonb_build_object(
          'applicationId', a.id, 'studentName', u.name, 'nim', u.nim, 'submittedAt', a.submitted_at,
          'waitingDays', greatest(0, floor(extract(epoch from statement_timestamp() - a.submitted_at) / 86400)),
          'status', 'menunggu') order by a.submitted_at, a.id)
        from unattended a join ${users} u on u.id = a.student_id), '[]'::jsonb) as "unattendedApplications",
      coalesce((select jsonb_agg(jsonb_build_object(
          'id', id, 'applicationId', application_id, 'unit', unit, 'eventType', event_type,
          'decisionStatus', decision_status, 'actorName', actor_name, 'actorRole', actor_role,
          'createdAt', created_at) order by created_at desc, id desc)
        from activities), '[]'::jsonb) as "recentActivities"
  `;
}

export function createAdminDashboardRoute(db: Database, auth: SessionService) {
  return endpoint(async (request) => {
    await requireSession(auth, request.headers, "admin");
    const periodIds = new URL(request.url).searchParams.getAll("periodId");
    const query = adminDashboardQuery.safeParse({ periodId: periodIds[0] });
    if (periodIds.length > 1 || !query.success) throw new HttpError("VALIDATION_ERROR");
    const { rows: [row] } = await db.execute<DashboardRow>(adminDashboardStatement(query.data.periodId));
    if (query.data.periodId !== undefined && !row.period) throw new HttpError("YUDISIUM_PERIOD_NOT_FOUND");

    const { unitDecisions, statistics, ...rest } = row;
    const response: Dashboard = {
      ...rest,
      statistics,
      unitQueues: verifierUnits.map((unit) => ({ unit, menunggu: statistics.total - (unitDecisions[unit] ?? 0) })),
    };
    return ok(response);
  });
}
