import type { ApplicationVerificationEventType } from "./admin-applications";
import type { VerifierUnit } from "./auth-types";
import {
  flattenPeriodRequirements,
  requirementFieldKey,
  stuckApplications,
  type StudentApplicationOverview,
  type StudentOpenPeriod,
  type StudentSubmittedApplication,
  type StudentUpcomingPeriod,
} from "./student-applications";
import { YUDISIUM_TIME_ZONE } from "./yudisium-periods";

const DAY_MS = 24 * 60 * 60 * 1000;
export const STUDENT_ACTIVITY_LIMIT = 50;

/** The one thing the student should do next. Beranda shows exactly one of these. */
export type StudentNextStep =
  | { kind: "perbaiki" | "menunggu" | "selesai" | "perbaikan-ditutup"; application: StudentSubmittedApplication }
  | {
      kind: "kirim" | "lanjutkan" | "mulai"; period: StudentOpenPeriod; stored: number; total: number;
      /** The application that cannot continue, or the latest one when it was stopped. */
      previous: StudentSubmittedApplication | null;
    }
  | { kind: "dihentikan"; application: StudentSubmittedApplication; upcoming: StudentUpcomingPeriod | null }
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

  const [latest] = applications;
  const stopped = latest?.stoppedAt ? latest : null;
  // With two open periods, continue the one the student already uploaded files for.
  const [next] = openPeriods
    .filter((period) => !period.alreadySubmitted)
    .map((period) => ({ period, ...draftProgress(period) }))
    .sort((left, right) => right.stored - left.stored || deadline(left.period) - deadline(right.period));
  if (next) {
    const previous = stuckApplications(applications)[0] ?? stopped;
    return { kind: next.stored === 0 ? "mulai" : next.stored === next.total ? "kirim" : "lanjutkan", ...next, previous };
  }

  const closed = find("ditolak", false);
  if (closed) return { kind: "perbaikan-ditutup", application: closed };
  if (stopped) return { kind: "dihentikan", application: stopped, upcoming: upcomingPeriod };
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
  if (!endsAt || days === null) return "Tanpa batas waktu";
  if (Date.parse(endsAt) <= now) return "Sudah ditutup";
  return days === 0 ? "Ditutup hari ini" : days === 1 ? "Ditutup besok" : `Ditutup ${days} hari lagi`;
}

export type StudentStageState = "done" | "current" | "rejected" | "upcoming";

/** Unggah, kirim, pemeriksaan, semua setuju. Null when there is nothing to apply for. */
export function studentStages(step: StudentNextStep): StudentStageState[] | null {
  switch (step.kind) {
    case "tanpa-periode":
    case "dihentikan": return null;
    case "mulai":
    case "lanjutkan":
      if (step.total > 0) return ["current", "upcoming", "upcoming", "upcoming"];
      return ["done", "current", "upcoming", "upcoming"];
    case "kirim": return ["done", "current", "upcoming", "upcoming"];
    case "menunggu": return ["done", "done", "current", "upcoming"];
    case "selesai": return ["done", "done", "done", "done"];
    default: return ["done", "done", "rejected", "upcoming"];
  }
}

export interface StudentFileState {
  key: string;
  unit: VerifierUnit;
  name: string;
  stored: boolean;
}

/** Every file the period asks for, with the missing ones first. */
export function fileChecklist(period: Pick<StudentOpenPeriod, "requirements" | "drafts">): StudentFileState[] {
  const stored = new Set(period.drafts.map((draft) => requirementFieldKey(draft.unit, draft.requirementIndex)));
  return flattenPeriodRequirements(period.requirements)
    .map(({ key, unit, name }) => ({ key, unit, name, stored: stored.has(key) }))
    .sort((left, right) => Number(left.stored) - Number(right.stored));
}

/** "Hari ini", "Kemarin", or "5 hari lalu", on the WIB calendar. */
export function relativeDay(at: string, now: number): string {
  const days = Math.max(0, wibDay(now) - wibDay(Date.parse(at)));
  return days === 0 ? "Hari ini" : days === 1 ? "Kemarin" : `${days.toLocaleString("id-ID")} hari lalu`;
}

export const DEADLINE_WARNING_DAYS = 3;

/** The deadline, when it is close and the student still has something to send. Null when they only have to wait. */
export function urgentDeadline(step: StudentNextStep, now: number): string | null {
  const endsAt = "period" in step ? step.period.endsAt : step.kind === "perbaiki" ? step.application.periodEndsAt : null;
  const days = daysLeft(endsAt, now);
  return endsAt && days !== null && days <= DEADLINE_WARNING_DAYS && Date.parse(endsAt) > now ? endsAt : null;
}

export function timeLeft(endsAt: string, now: number) {
  const total = Math.max(0, Math.floor((Date.parse(endsAt) - now) / 1000));
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor(total / 3600) % 24,
    minutes: Math.floor(total / 60) % 60,
    seconds: total % 60,
  };
}

/** For a day or more. Below that the clock itself is shown. */
export function timeLeftLabel({ days, hours }: { days: number; hours: number }): string {
  return hours > 0 ? `Sisa ${days} hari ${hours} jam` : `Sisa ${days} hari`;
}

export interface StudentRejection {
  key: string;
  unit: VerifierUnit;
  /** Null when the unit rejected without pointing at a file. */
  requirementName: string | null;
  reason: string | null;
  /** The replacement is uploaded and only has to be sent. */
  ready: boolean;
}

/** Every reason the student has to read, with the ones that still need a new file first. */
export function studentRejections({ units, rejectedRequirements, requirementsSnapshot }: Pick<
  StudentSubmittedApplication, "units" | "rejectedRequirements" | "requirementsSnapshot"
>): StudentRejection[] {
  return units.filter(({ status }) => status === "ditolak").flatMap(({ unit, note }): StudentRejection[] => {
    const files = rejectedRequirements.filter((item) => item.unit === unit);
    if (files.length === 0) return [{ key: unit, unit, requirementName: null, reason: note, ready: false }];
    return files.map(({ requirementIndex, reason, draft }) => ({
      key: requirementFieldKey(unit, requirementIndex), unit, reason, ready: draft !== null,
      requirementName: requirementsSnapshot[unit]?.[requirementIndex]?.name ?? null,
    }));
  }).sort((left, right) => Number(left.ready) - Number(right.ready));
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
