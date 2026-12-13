export const roles = ["mahasiswa", "verifikator", "admin"] as const;
export const verifierUnits = ["perpustakaan", "akademik", "kaprodi", "keuangan", "laboratorium", "kemahasiswaan"] as const;
export type Role = typeof roles[number];
export type VerifierUnit = typeof verifierUnits[number];

type Identity = { id: string; name: string; email: string };
export type AuthUser = Identity & (
  | { role: "mahasiswa"; verifierUnit: null; profileComplete: boolean; nextPath: "/onboarding" | "/dashboard/mahasiswa" }
  | { role: "verifikator"; verifierUnit: VerifierUnit; profileComplete: null; nextPath: `/dashboard/verifikator/${VerifierUnit}` }
  | { role: "admin"; verifierUnit: null; profileComplete: null; nextPath: "/dashboard/admin" }
);

export function authUser(row: Identity & {
  role: Role; verifierUnit: VerifierUnit | null; nim: string | null; studyProgramCode: string | null;
}): AuthUser {
  const identity = { id: row.id, name: row.name, email: row.email };
  if (row.role === "mahasiswa") {
    const profileComplete = Boolean(row.nim && row.studyProgramCode);
    return { ...identity, role: row.role, verifierUnit: null, profileComplete, nextPath: profileComplete ? "/dashboard/mahasiswa" : "/onboarding" };
  }
  if (row.role === "admin") return { ...identity, role: row.role, verifierUnit: null, profileComplete: null, nextPath: "/dashboard/admin" };
  if (!row.verifierUnit || !verifierUnits.includes(row.verifierUnit)) throw new Error("Invalid stored verifier unit");
  return { ...identity, role: row.role, verifierUnit: row.verifierUnit, profileComplete: null, nextPath: `/dashboard/verifikator/${row.verifierUnit}` };
}

// The resource and assignment must come from trusted server-side data.
export function documentScope(user: AuthUser, assignedStudyProgram?: string) {
  if (user.role === "admin") return { all: true } as const;
  if (user.role === "mahasiswa") return { ownerId: user.id } as const;
  if (user.role !== "verifikator") return null;
  if (user.verifierUnit === "kaprodi") {
    return assignedStudyProgram ? { unit: user.verifierUnit, studyProgramCode: assignedStudyProgram } as const : null;
  }
  return { unit: user.verifierUnit } as const;
}

export function canAccessDocument(user: AuthUser, resource: {
  ownerId: string; unit: VerifierUnit; studyProgramCode?: string;
}, assignedStudyProgram?: string): boolean {
  const scope = documentScope(user, assignedStudyProgram);
  if (!scope) return false;
  if (scope.all) return true;
  if (scope.ownerId !== undefined) return resource.ownerId === scope.ownerId;
  return resource.unit === scope.unit
    && (scope.studyProgramCode === undefined || resource.studyProgramCode === scope.studyProgramCode);
}

export function canReviewDocument(user: AuthUser, resource: Parameters<typeof canAccessDocument>[1], assignedStudyProgram?: string): boolean {
  return (user.role === "admin" || user.role === "verifikator") && canAccessDocument(user, resource, assignedStudyProgram);
}

export function canSubmitApplication(user: AuthUser, ownerId: string): boolean {
  return user.role === "admin" || (user.role === "mahasiswa" && user.profileComplete && user.id === ownerId);
}

export function canMonitorApplicants(user: AuthUser): boolean {
  return user.role === "admin";
}
