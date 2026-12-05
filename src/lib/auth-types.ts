export type UserRole = "mahasiswa" | "verifikator" | "admin";

export const VERIFIER_UNITS = [
  "perpustakaan",
  "akademik",
  "kaprodi",
  "keuangan",
  "laboratorium",
  "kemahasiswaan",
] as const;

export type VerifierUnit = (typeof VERIFIER_UNITS)[number];

export const VERIFIER_UNIT_LABELS: Record<VerifierUnit, string> = {
  perpustakaan: "Perpustakaan",
  akademik: "Akademik",
  kaprodi: "Kaprodi",
  keuangan: "Keuangan",
  laboratorium: "Laboratorium",
  kemahasiswaan: "Kemahasiswaan",
};

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  verifierUnit: VerifierUnit | null;
  profileComplete: boolean | null;
  nextPath: string;
}

export function isValidVerifierUnit(value: string): value is VerifierUnit {
  return (VERIFIER_UNITS as readonly string[]).includes(value);
}

/**
 * Resolves a safe local destination from CurrentUser against the fixed
 * allowlist defined in docs/backend/rbac-matrix.md and api-contract.yaml.
 */
export function resolveSafeNextPath(user: CurrentUser): string {
  if (user.role === "admin") {
    return "/dashboard/admin";
  }

  if (user.role === "verifikator") {
    if (user.verifierUnit && isValidVerifierUnit(user.verifierUnit)) {
      return `/dashboard/verifikator/${user.verifierUnit}`;
    }
    return "/sign-in";
  }

  if (user.profileComplete === false) {
    return "/onboarding";
  }

  return "/dashboard/mahasiswa";
}
