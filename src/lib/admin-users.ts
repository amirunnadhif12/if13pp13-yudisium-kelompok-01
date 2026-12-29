import type { UserRole, VerifierUnit } from "./auth-types";

export const ADMIN_USERS_PAGE_SIZE = 20;
export const ADMIN_SEARCH_MAX_LENGTH = 120;
export const ADMIN_SEARCH_DEBOUNCE_MS = 350;
export const ADMIN_SEARCH_MIN_LENGTH = 3;

export function normalizeAdminSearch(value: string) {
  return value.trim().toLowerCase();
}
export const ADMIN_USER_SORT_FIELDS = ["name", "email", "linkedProviders", "role", "unit", "emailVerified", "profileComplete", "lastSignInAt", "createdAt"] as const;
export const ADMIN_LINKED_PROVIDERS = ["credential", "google"] as const;
export type AdminLinkedProvider = (typeof ADMIN_LINKED_PROVIDERS)[number];

export const ADMIN_USER_ROLE_LABELS: Record<UserRole, string> = {
  mahasiswa: "Mahasiswa",
  verifikator: "Verifikator",
  admin: "Admin",
};

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  verifierUnit: VerifierUnit | null;
  verifierStudyProgramCode: string | null;
  emailVerified: boolean;
  frozen: boolean;
  profileComplete: boolean | null;
  updatedAt: string;
}

export interface AdminUserPage {
  users: AdminUserListItem[];
  page: number;
  total: number;
  totalPages: number;
}

export interface AdminUserListItem extends AdminUser {
  avatarUrl: string | null;
  linkedProviders: AdminLinkedProvider[];
  lastSignInAt: string | null;
  createdAt: string;
}

export interface AdminUserDetail extends AdminUser {
  accessChanges: {
    id: string;
    actorName: string;
    action: "assignment" | AdminAccountAction;
    reason: string | null;
    createdAt: string;
    previousRole: UserRole;
    previousUnit: VerifierUnit | null;
    previousStudyProgramCode: string | null;
    nextRole: UserRole;
    nextUnit: VerifierUnit | null;
    nextStudyProgramCode: string | null;
  }[];
}

export type AdminAccountAction = "freeze" | "unfreeze" | "delete";
