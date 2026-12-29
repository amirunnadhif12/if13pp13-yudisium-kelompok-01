import type { ApplicationVerificationEventType } from "./admin-applications";
import type { VerifierUnit } from "./auth-types";
import {
  flattenPeriodRequirements,
  requirementFieldKey,
  type StudentApplicationOverview,
  type StudentOpenPeriod,
  type StudentSubmittedApplication,
  type StudentUpcomingPeriod,
} from "./student-applications";
import { YUDISIUM_TIME_ZONE } from "./yudisium-periods";

const DAY_MS = 24 * 60 * 60 * 1000;
export const STUDENT_ACTIVITY_LIMIT = 5;

/** The one thing the student should do next. Beranda shows exactly one of these. */
export type StudentNextStep =
  | { kind: "perbaiki" | "menunggu" | "selesai" | "perbaikan-ditutup"; application: StudentSubmittedApplication }
  | { kind: "kirim" | "lanjutkan" | "mulai"; period: StudentOpenPeriod; stored: number; total: number }
  | { kind: "tanpa-periode"; upcoming: StudentUpcomingPeriod | null };

/** Files the period asks for, and how many of them are already stored as a draft. */
export function draftProgress(period: Pick<StudentOpenPeriod, "requirements" | "drafts">, unit?: VerifierUnit) {
  const slots = flattenPeriodRequirements(period.requirements).filter((slot) => !unit || slot.unit === unit);
  const stored = new Set(period.drafts.map((draft) => requirementFieldKey(draft.unit, draft.requirementIndex)));
  return { stored: slots.filter((slot) => stored.has(slot.key)).length, total: slots.length };
}

/**
 * The first match wins. An application that is still running comes before a new one, and an approved
 * student is not sent to the next period that happens to open.
 */
export function studentNextStep({ applications, openPeriods, upcomingPeriod }: StudentApplicationOverview): StudentNextStep {
  const find = (status: StudentSubmittedApplication["progress"]["overallStatus"], canRevise?: boolean) =>
    applications.find((item) => item.progress.overallStatus === status && (canRevise === undefined || item.canRevise === canRevise));

  const rejected = find("ditolak", true);
  if (rejected) return { kind: "perbaiki", application: rejected };
  const waiting = find("menunggu");
  if (waiting) return { kind: "menunggu", application: waiting };
  const approved = find("lengkap");
  if (approved) return { kind: "selesai", application: approved };

  // With two open periods, continue the one the student already uploaded files for.
  const [next] = openPeriods
    .filter((period) => !period.alreadySubmitted)
    .map((period) => ({ period, ...draftProgress(period) }))
    .sort((left, right) => right.stored - left.stored || deadline(left.period) - deadline(right.period));
  if (next) return { kind: next.stored === 0 ? "mulai" : next.stored === next.total ? "kirim" : "lanjutkan", ...next };

  const closed = find("ditolak", false);
  if (closed) return { kind: "perbaikan-ditutup", application: closed };
  return { kind: "tanpa-periode", upcoming: upcomingPeriod };
}

function deadline({ endsAt }: { endsAt: string | null }) {
  return endsAt ? Date.parse(endsAt) : Number.POSITIVE_INFINITY;
}

const wibDate = new Intl.DateTimeFormat("en-CA", { timeZone: YUDISIUM_TIME_ZONE });
const wibDay = (time: number) => Date.parse(wibDate.format(time)) / DAY_MS;

/** Dates on the WIB calendar, so a deadline tonight is 0 and one tomorrow morning is 1. Null without a deadline. */
export function daysLeft(endsAt: string | null, now: number): number | null {
  return endsAt ? Math.max(0, wibDay(Date.parse(endsAt)) - wibDay(now)) : null;
}

export function deadlineText(endsAt: string | null, now: number): string {
  const days = daysLeft(endsAt, now);
  if (!endsAt || days === null) return "tanpa batas waktu";
  if (Date.parse(endsAt) <= now) return "sudah ditutup";
  return days === 0 ? "ditutup hari ini" : days === 1 ? "ditutup besok" : `ditutup ${days} hari lagi`;
}

/** Full days, counted the same way as in the verifier's queue. */
export function fullDaysBetween(from: string, to: number): number {
  return Math.max(0, Math.floor((to - Date.parse(from)) / DAY_MS));
}

export interface StudentHomeActivity {
  id: string;
  type: ApplicationVerificationEventType | "submitted";
  unit: VerifierUnit | null;
  createdAt: string;
}

/** Newest first. Sending the application is not in the history table, so it is added here. */
export function recentActivities(application: Pick<StudentSubmittedApplication, "id" | "submittedAt" | "activities">): StudentHomeActivity[] {
  return [
    ...application.activities.map(({ id, eventType, unit, createdAt }) => ({ id, type: eventType, unit, createdAt })),
    { id: `${application.id}-dikirim`, type: "submitted" as const, unit: null, createdAt: application.submittedAt },
  ].slice(0, STUDENT_ACTIVITY_LIMIT);
}
