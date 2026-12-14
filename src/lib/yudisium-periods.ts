export const YUDISIUM_PERIOD_PAGE_SIZE = 20;
export const YUDISIUM_PERIOD_CODE_MAX = 32;
export const YUDISIUM_PERIOD_NAME_MAX = 120;

export type YudisiumPeriodStatus = "open" | "scheduled" | "closed";

export interface YudisiumPeriod {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  status: YudisiumPeriodStatus;
  updatedAt: string;
}

export interface YudisiumPeriodPage {
  periods: YudisiumPeriod[];
  hasNext: boolean;
  total: number;
}

export function periodStatusAction(period: YudisiumPeriod) {
  if (!period.isActive) return "Buka pendaftaran";
  if (period.status === "open") return "Tutup pendaftaran";
  return period.status === "scheduled" ? "Batalkan pembukaan" : "Nonaktifkan jadwal";
}

export const YUDISIUM_TIME_ZONE = "Asia/Jakarta";
export const YUDISIUM_PERIOD_ORDER_ERROR = "Batas pendaftaran harus setelah waktu mulai pendaftaran.";

export function isYudisiumPeriodScheduleOrdered(startsAt: number, endsAt: number) {
  return startsAt < endsAt;
}

export function normalizePeriodTime(value: string) {
  const match = /^([01]\d|2[0-3]):?([0-5]\d)$/.exec(value.trim());
  return match ? `${match[1]}:${match[2]}` : null;
}
