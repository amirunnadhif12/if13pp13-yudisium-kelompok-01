import { VERIFIER_UNITS, type VerifierUnit } from "./auth-types";

export const ADMIN_APPLICATIONS_PAGE_SIZE = 20;
export const ADMIN_APPLICATION_SEARCH_MAX_LENGTH = 120;
export const STOP_APPLICATIONS_MAX = 20;
export const STOP_REASON_MAX = 500;

export const APPLICATION_UNIT_STATUSES = [
  "menunggu",
  "disetujui",
  "ditolak",
] as const;

export type ApplicationUnitStatus = (typeof APPLICATION_UNIT_STATUSES)[number];

/** Statuses of an application that still counts. Dashboard totals and charts use only these. */
export const ACTIVE_APPLICATION_STATUSES = [
  "menunggu",
  "ditolak",
  "lengkap",
] as const;

export type ActiveApplicationStatus =
  (typeof ACTIVE_APPLICATION_STATUSES)[number];

export const APPLICATION_OVERALL_STATUSES = [
  ...ACTIVE_APPLICATION_STATUSES,
  "dihentikan",
] as const;

export type ApplicationOverallStatus =
  (typeof APPLICATION_OVERALL_STATUSES)[number];

/** The list can also show applications that cannot continue. They still have their own status, "ditolak". */
export const ADMIN_APPLICATION_STATUS_FILTERS = [
  ...APPLICATION_OVERALL_STATUSES,
  "macet",
] as const;

export type AdminApplicationStatusFilter =
  (typeof ADMIN_APPLICATION_STATUS_FILTERS)[number];

export const APPLICATION_UNIT_STATUS_LABELS: Record<
  ApplicationUnitStatus,
  string
> = {
  menunggu: "Menunggu",
  disetujui: "Disetujui",
  ditolak: "Ditolak",
};

export const APPLICATION_OVERALL_STATUS_LABELS: Record<
  ApplicationOverallStatus,
  string
> = {
  menunggu: "Menunggu Verifikasi",
  ditolak: "Perlu Revisi",
  lengkap: "Verifikasi Selesai",
  dihentikan: "Dihentikan",
};

export const ADMIN_APPLICATION_STATUS_FILTER_LABELS: Record<
  AdminApplicationStatusFilter,
  string
> = {
  ...APPLICATION_OVERALL_STATUS_LABELS,
  macet: "Tidak Bisa Dilanjutkan",
};

export const APPLICATION_OVERALL_STATUS_DESCRIPTIONS: Record<ApplicationOverallStatus, string> = {
  menunggu: "Masih ada unit yang belum memberikan keputusan.",
  ditolak: "Terdapat persyaratan yang ditolak dan perlu diperbaiki.",
  lengkap: "Seluruh unit telah menyetujui pengajuan.",
  dihentikan: "Pengajuan ini tidak lagi diperiksa.",
};

export const ADMIN_APPLICATION_STATUS_FILTER_DESCRIPTIONS: Record<AdminApplicationStatusFilter, string> = {
  ...APPLICATION_OVERALL_STATUS_DESCRIPTIONS,
  macet: "Ada berkas ditolak dan periodenya sudah berakhir.",
};

export const APPLICATION_VERIFICATION_EVENT_TYPES = [
  "approved",
  "rejected",
  "resubmitted",
  "stopped",
  "reactivated",
] as const;

export type ApplicationVerificationEventType =
  (typeof APPLICATION_VERIFICATION_EVENT_TYPES)[number];

export const APPLICATION_VERIFICATION_EVENT_LABELS: Record<
  ApplicationVerificationEventType,
  string
> = {
  approved: "Disetujui",
  rejected: "Ditolak",
  resubmitted: "Diajukan Ulang",
  stopped: "Dihentikan",
  reactivated: "Diaktifkan Lagi",
};

/** Shown in place of the unit for events about the whole application. */
export const WHOLE_APPLICATION_LABEL = "Pengajuan";

export const APPLICATION_VERIFICATION_ACTOR_ROLES = [
  "verifikator",
  "mahasiswa",
  "admin",
] as const;

export type ApplicationVerificationActorRole =
  (typeof APPLICATION_VERIFICATION_ACTOR_ROLES)[number];

export interface AdminApplicationVerificationEvent {
  id: string;
  applicationId: string;
  /** Null for events about the whole application. */
  unit: VerifierUnit | null;
  eventType: ApplicationVerificationEventType;
  decisionStatus: ApplicationUnitStatus | null;
  reason: string | null;
  actorId: string | null;
  actorName: string;
  actorEmail: string | null;
  actorRole: ApplicationVerificationActorRole;
  createdAt: string;
}

export interface AdminApplicationHistoryResponse {
  applicationId: string;
  unit: VerifierUnit | null;
  events: AdminApplicationVerificationEvent[];
}

/**
 * Returns verification events sorted chronologically (oldest to newest,
 * tie-broken by ID) and optionally filtered by verifier unit. Events about the
 * whole application are kept, because they affect every unit.
 */
export function filterVerificationEventsChronologically(
  events: ReadonlyArray<AdminApplicationVerificationEvent>,
  unit?: VerifierUnit | null
): AdminApplicationVerificationEvent[] {
  const filtered = unit
    ? events.filter((event) => event.unit === unit || event.unit === null)
    : [...events];

  return filtered.sort((left, right) => {
    const timeDiff =
      new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return left.id.localeCompare(right.id);
  });
}

export interface UnitReviewState {
  unit: VerifierUnit;
  status: ApplicationUnitStatus;
  note: string | null;
  reviewerName: string | null;
  decidedAt: string | null;
  resubmittedAt: string | null;
  revisionCount: number;
}

export interface ApplicationProgressSummary {
  overallStatus: ApplicationOverallStatus;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  totalUnits: number;
  unitStatuses: Record<VerifierUnit, ApplicationUnitStatus>;
}

/**
 * Each decision contributes to the overall status. Completion requires approval
 * from every verifier unit. Stopping overrides the status but not the unit counts.
 */
export function deriveApplicationProgress(
  reviews: ReadonlyArray<Pick<UnitReviewState, "unit" | "status">>,
  stoppedAt: Date | string | null = null
): ApplicationProgressSummary {
  const byUnit = new Map<VerifierUnit, ApplicationUnitStatus>();
  for (const review of reviews) {
    byUnit.set(review.unit, review.status);
  }

  const unitStatuses = {} as Record<VerifierUnit, ApplicationUnitStatus>;
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;

  for (const unit of VERIFIER_UNITS) {
    const status = byUnit.get(unit) ?? "menunggu";
    unitStatuses[unit] = status;
    if (status === "disetujui") approvedCount += 1;
    else if (status === "ditolak") rejectedCount += 1;
    else pendingCount += 1;
  }

  const totalUnits = VERIFIER_UNITS.length;
  const overallStatus: ApplicationOverallStatus = stoppedAt
    ? "dihentikan"
    : approvedCount === totalUnits
      ? "lengkap"
      : rejectedCount > 0
        ? "ditolak"
        : "menunggu";

  return {
    overallStatus,
    approvedCount,
    pendingCount,
    rejectedCount,
    totalUnits,
    unitStatuses,
  };
}

/**
 * Builds the ordered list of verifier unit decisions, filling any
 * not-yet-recorded unit with default "menunggu" state.
 */
export function normalizeUnitReviews(
  reviews: ReadonlyArray<UnitReviewState>
): UnitReviewState[] {
  const byUnit = new Map<VerifierUnit, UnitReviewState>();
  for (const review of reviews) {
    byUnit.set(review.unit, review);
  }

  return VERIFIER_UNITS.map(
    (unit) =>
      byUnit.get(unit) ?? {
        unit,
        status: "menunggu",
        note: null,
        reviewerName: null,
        decidedAt: null,
        resubmittedAt: null,
        revisionCount: 0,
      }
  );
}

/**
 * Applies a student resubmission for a rejected unit. Only the targeted
 * rejected unit transitions back to "menunggu"; all other units keep their
 * current status unchanged.
 */
export function applyRejectedUnitResubmission(
  reviews: ReadonlyArray<UnitReviewState>,
  targetUnit: VerifierUnit,
  resubmittedAtIso: string
): UnitReviewState[] {
  const normalized = normalizeUnitReviews(reviews);
  const target = normalized.find((item) => item.unit === targetUnit);
  if (!target || target.status !== "ditolak") {
    throw new Error("UNIT_NOT_REJECTED");
  }

  return normalized.map((item) =>
    item.unit === targetUnit
      ? {
          ...item,
          status: "menunggu",
          note: null,
          reviewerName: null,
          decidedAt: null,
          resubmittedAt: resubmittedAtIso,
          revisionCount: item.revisionCount + 1,
        }
      : item
  );
}

export interface AdminPeriodOption {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface AdminApplicationListItem extends ApplicationProgressSummary {
  id: string;
  studentId: string;
  studentName: string;
  nim: string;
  studyProgramCode: string;
  periodId: string;
  periodCode: string;
  periodName: string;
  submittedAt: string;
  completedAt: string | null;
  stoppedAt: string | null;
  updatedAt: string;
}

/** Why an application in a stop request was left alone. */
export type StopSkipReason = "changed" | "already_stopped" | "not_found";

export interface StopApplicationsResult {
  stopped: string[];
  skipped: { applicationId: string; reason: StopSkipReason }[];
}

export interface AdminApplicationDetail extends AdminApplicationListItem {
  /** Set while the application is stopped. */
  stop: { at: string; reason: string; actorName: string; actorRole: "admin" | "mahasiswa" } | null;
  /** Another active application of the same student. A stopped application cannot be reactivated next to it. */
  otherActive: { id: string; periodName: string } | null;
  studentEmail: string;
  studentAvatarUrl: string | null;
  units: UnitReviewState[];
  permissions: {
    canReadSummary: boolean;
    canReadDocuments: boolean;
    canDecide: boolean;
  };
}

export interface AdminApplicationPage {
  applications: AdminApplicationListItem[];
  periods: AdminPeriodOption[];
  page: number;
  total: number;
  totalPages: number;
}
