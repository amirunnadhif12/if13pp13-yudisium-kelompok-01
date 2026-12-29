import type { VerifierUnit } from "@/lib/auth-types";

export const STUDENT_HOME_PATH = "/dashboard/mahasiswa";
export const STUDENT_REVISION_PATH = "/dashboard/mahasiswa/perbaikan";

export function revisionUnitId(applicationId: string, unit: VerifierUnit) {
  return `perbaikan-${applicationId}-${unit}`;
}
