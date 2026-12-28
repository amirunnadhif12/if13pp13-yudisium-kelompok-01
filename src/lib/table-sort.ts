export const SORT_DIRECTIONS = ["asc", "desc"] as const;

export const ADMIN_APPLICATION_SORT_FIELDS = ["studentName", "studyProgramCode", "periodName", "progress", "overallStatus", "submittedAt"] as const;
export const YUDISIUM_PERIOD_SORT_FIELDS = ["name", "startsAt", "endsAt", "status"] as const;
export const VERIFIER_QUEUE_SORT_FIELDS = ["student", "period", "files", "status", "waitingDays"] as const;

export type AdminApplicationSortField = (typeof ADMIN_APPLICATION_SORT_FIELDS)[number];
export type YudisiumPeriodSortField = (typeof YUDISIUM_PERIOD_SORT_FIELDS)[number];
export type VerifierQueueSortField = (typeof VERIFIER_QUEUE_SORT_FIELDS)[number];

export type TableSort<Field extends string = string> = { id: Field; desc: boolean };

/** Ascending, then descending. A list with an order of its own (`resettable`) returns to it on the third click. */
export function nextSort<Field extends string>(current: TableSort<Field> | undefined, id: Field, resettable = false): TableSort<Field> | undefined {
  if (current?.id !== id) return { id, desc: false };
  if (!current.desc) return { id, desc: true };
  return resettable ? undefined : { id, desc: false };
}
