import type { VerifierUnit } from "./auth-types";

export const REQUIREMENTS_PER_UNIT = 8;
export const REQUIREMENT_NAME_MAX = 90;
export const REQUIREMENT_INSTRUCTIONS_MAX = 220;

export type Requirement = { name: string; instructions: string };
export type PeriodRequirements = Partial<Record<VerifierUnit, Requirement[]>>;

export type AdminRequirements = {
  requirements: PeriodRequirements;
  updatedAt: string;
  locked: boolean;
};

export type StudentRequirements = {
  id: string;
  period: string;
  submitted: boolean;
  requirements: PeriodRequirements;
};

export type VerifierRequirements = {
  id: string;
  period: string;
  student: string;
  nim: string | null;
  requirements: Requirement[];
};

export type RequirementPage<T> = { rows: T[]; hasNext: boolean };

export type VerifierChecklist = {
  id: string;
  unit: VerifierUnit;
  student: string;
  nim: string | null;
  period: string;
  status: "menunggu" | "disetujui" | "ditolak";
  statusTindakan: "belum_diverifikasi" | "sudah_diverifikasi";
  waitingDays: number;
  decidedAt: string | null;
  items: (Requirement & {
    document: Pick<import("./student-applications").StudentApplicationDocument, "id" | "fileName" | "mimeType" | "sizeBytes"> | null;
  })[];
};
