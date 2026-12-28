import { randomUUID } from "node:crypto";
import { count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  isYudisiumPeriodScheduleOrdered, YUDISIUM_PERIOD_CODE_MAX, YUDISIUM_PERIOD_NAME_MAX,
  YUDISIUM_PERIOD_ORDER_ERROR, YUDISIUM_PERIOD_PAGE_SIZE,
} from "../../lib/yudisium-periods";
import { SORT_DIRECTIONS, YUDISIUM_PERIOD_SORT_FIELDS } from "../../lib/table-sort";
import type { Database } from "../db";
import { yudisiumPeriods } from "../db/schema";
import { isYudisiumPeriodOpen, yudisiumPeriodStatus } from "../yudisium/period-status";
import type { AuthConfig } from "./config";
import { audit, endpoint, HttpError, ok, readInput } from "./http";
import { requireSession } from "./require-session";
import type { SessionService } from "./session";

const periodFields = {
  id: yudisiumPeriods.id,
  code: yudisiumPeriods.code,
  name: yudisiumPeriods.name,
  isActive: yudisiumPeriods.isActive,
  startsAt: yudisiumPeriods.startsAt,
  endsAt: yudisiumPeriods.endsAt,
  status: yudisiumPeriodStatus,
  updatedAt: yudisiumPeriods.updatedAt,
};
const dateTime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const schedule = { startsAt: dateTime, endsAt: dateTime };
const createInput = z.strictObject({
  code: z.string().trim().min(1).max(YUDISIUM_PERIOD_CODE_MAX).regex(/^[A-Za-z0-9][A-Za-z0-9/-]*$/).toUpperCase(),
  name: z.string().trim().min(1).max(YUDISIUM_PERIOD_NAME_MAX)
    .refine((name) => Array.from(name).every((character) => character.charCodeAt(0) >= 32)),
  ...schedule,
});
const updateFields = {
  periodId: z.string().min(1).max(128).refine((id) => !id.includes("\0")),
  expectedUpdatedAt: z.iso.datetime({ precision: 3 }),
  confirmed: z.literal(true),
};
const updateInput = z.union([
  z.strictObject({ ...updateFields, isActive: z.boolean() }),
  z.strictObject({ ...updateFields, ...schedule }),
]);
const listInput = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  sort: z.enum(YUDISIUM_PERIOD_SORT_FIELDS).default("startsAt"),
  direction: z.enum(SORT_DIRECTIONS).default("desc"),
});
const sortFields = {
  name: sql`lower(${yudisiumPeriods.name})`,
  startsAt: yudisiumPeriods.startsAt,
  endsAt: yudisiumPeriods.endsAt,
  // Open first. Scheduled and closed both read "Tertutup" on screen, so they stay next to each other.
  status: sql`array_position(array['open', 'scheduled', 'closed'], ${yudisiumPeriodStatus})`,
};

function validateSchedule({ startsAt, endsAt }: { startsAt: Date; endsAt: Date }) {
  if (!isYudisiumPeriodScheduleOrdered(startsAt.getTime(), endsAt.getTime())) {
    throw new HttpError("VALIDATION_ERROR", [{ field: "endsAt", message: YUDISIUM_PERIOD_ORDER_ERROR }]);
  }
}

export function createYudisiumPeriodRoutes(db: Database, config: AuthConfig, auth: SessionService) {
  return {
    adminYudisiumPeriods: endpoint(async (request) => {
      await requireSession(auth, request.headers, "admin");
      const query = listInput.safeParse(Object.fromEntries(new URL(request.url).searchParams));
      if (!query.success) throw new HttpError("VALIDATION_ERROR");
      const { page, sort, direction } = query.data;
      const offset = (page - 1) * YUDISIUM_PERIOD_PAGE_SIZE;
      const totalCount = db.select({ total: count() }).from(yudisiumPeriods);
      const rows = await db.select({ period: periodFields, total: sql<number>`(${totalCount})`.mapWith(Number) }).from(yudisiumPeriods)
        .orderBy(sql`${sortFields[sort]} ${direction === "desc" ? sql`desc` : sql`asc`} nulls last`, desc(yudisiumPeriods.createdAt), desc(yudisiumPeriods.id))
        .limit(YUDISIUM_PERIOD_PAGE_SIZE).offset(offset);
      const total = rows[0]?.total ?? (offset ? (await totalCount)[0].total : 0);
      const periods = rows.map(({ period }) => period);
      return ok({ periods, total, hasNext: offset + YUDISIUM_PERIOD_PAGE_SIZE < total });
    }),
    createYudisiumPeriod: endpoint(async (request, requestId) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      const input = await readInput(request, config.origin, createInput);
      validateSchedule(input);
      const [period] = await db.insert(yudisiumPeriods).values({ id: randomUUID(), ...input })
        .onConflictDoNothing({ target: yudisiumPeriods.code }).returning(periodFields);
      if (!period) throw new HttpError("YUDISIUM_PERIOD_CODE_EXISTS");
      audit("YUDISIUM_PERIOD_CREATED", requestId, principal.id);
      return ok(period, 201);
    }),
    setYudisiumPeriodStatus: endpoint(async (request, requestId) => {
      const { principal } = await requireSession(auth, request.headers, "admin");
      const input = await readInput(request, config.origin, updateInput);
      if ("startsAt" in input) validateSchedule(input);
      const period = await db.transaction(async (tx) => {
        const [current] = await tx.select(periodFields).from(yudisiumPeriods)
          .where(eq(yudisiumPeriods.id, input.periodId)).for("update");
        if (!current) throw new HttpError("YUDISIUM_PERIOD_NOT_FOUND");
        if (current.updatedAt.toISOString() !== input.expectedUpdatedAt) throw new HttpError("YUDISIUM_PERIOD_CHANGED");
        const changes = "isActive" in input
          ? { isActive: input.isActive }
          : { startsAt: input.startsAt, endsAt: input.endsAt };
        const unchanged = "isActive" in changes
          ? current.isActive === changes.isActive
          : current.startsAt?.getTime() === changes.startsAt.getTime() && current.endsAt?.getTime() === changes.endsAt.getTime();
        if (unchanged) return current;
        const updatedAt = new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));
        const [updated] = await tx.update(yudisiumPeriods).set({ ...changes, updatedAt })
          .where(eq(yudisiumPeriods.id, input.periodId)).returning(periodFields);
        return updated;
      });
      if (period.updatedAt.toISOString() !== input.expectedUpdatedAt) {
        const event = "startsAt" in input ? "YUDISIUM_PERIOD_SCHEDULE_UPDATED"
          : period.isActive ? "YUDISIUM_PERIOD_OPENED" : "YUDISIUM_PERIOD_CLOSED";
        audit(event, requestId, principal.id);
      }
      return ok(period);
    }),
    studentYudisiumAvailability: endpoint(async (request) => {
      await requireSession(auth, request.headers, "mahasiswa");
      const [open] = await db.select({ id: yudisiumPeriods.id }).from(yudisiumPeriods)
        .where(isYudisiumPeriodOpen).limit(1);
      return ok({ isOpen: Boolean(open) });
    }),
  };
}
