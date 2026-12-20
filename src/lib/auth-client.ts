import { mapStudyProgramCodes, type StudyProgramOption } from "@/lib/study-programs";
import { resolveSafeNextPath, type CurrentUser } from "@/lib/auth-types";

export interface GoogleLinkStatus {
  canLinkGoogle: boolean;
  hasLocalPassword: boolean;
  googleLinked: boolean;
}

export async function fetchGoogleLinkStatus(signal?: AbortSignal): Promise<GoogleLinkStatus | null> {
  try {
    const response = await fetch("/api/auth/google/link-status", {
      signal,
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
      },
    });
    if (!response.ok) return null;
    const payload = await response.json().catch(() => null);
    const data = payload?.data;
    if (
      typeof data?.canLinkGoogle !== "boolean" ||
      typeof data.hasLocalPassword !== "boolean" ||
      typeof data.googleLinked !== "boolean"
    ) return null;
    return {
      canLinkGoogle: data.canLinkGoogle,
      hasLocalPassword: data.hasLocalPassword,
      googleLinked: data.googleLinked,
    };
  } catch {
    return null;
  }
}

export async function fetchStudyPrograms(signal?: AbortSignal): Promise<StudyProgramOption[]> {
  const response = await fetch("/api/students/study-programs", {
    signal,
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
    },
  });
  if (!response.ok) {
    throw new Error("Gagal memuat daftar Program Studi.");
  }
  const payload = await response.json().catch(() => null);
  const codes: unknown = payload?.data?.codes;
  if (!Array.isArray(codes)) {
    throw new Error("Format daftar Program Studi tidak valid.");
  }
  const programs = mapStudyProgramCodes(
    codes.filter((code): code is string => typeof code === "string" && code.length > 0)
  );
  if (!programs.length) {
    throw new Error("Belum ada Program Studi yang tersedia di lingkungan ini.");
  }
  return programs;
}

export type FetchCurrentUserResult =
  | { status: "authenticated"; user: CurrentUser }
  | { status: "unauthenticated" }
  | { status: "unavailable"; message: string };

export async function fetchCurrentUser(): Promise<FetchCurrentUserResult> {
  try {
    const response = await fetch("/api/auth/me", {
      method: "GET",
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
      },
    });

    if (response.status === 401) {
      return { status: "unauthenticated" };
    }

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      return {
        status: "unavailable",
        message:
          payload?.error?.message ||
          "Layanan autentikasi sementara tidak tersedia.",
      };
    }

    const payload = await response.json().catch(() => null);
    const user: CurrentUser | undefined = payload?.data;

    if (!user || !user.role) {
      return { status: "unauthenticated" };
    }

    return {
      status: "authenticated",
      user: {
        ...user,
        nextPath: user.nextPath || resolveSafeNextPath(user),
      },
    };
  } catch {
    return {
      status: "unavailable",
      message: "Tidak dapat terhubung ke server autentikasi.",
    };
  }
}

export type LogoutResult =
  | { ok: true }
  | { ok: false; message: string };

export async function logoutUser(): Promise<LogoutResult> {
  try {
    const response = await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });

    if (response.status === 204 || response.ok) {
      return { ok: true };
    }

    const payload = await response.json().catch(() => null);
    return {
      ok: false,
      message:
        payload?.error?.message ||
        "Gagal mengakhiri sesi di server. Silakan coba lagi.",
    };
  } catch {
    return {
      ok: false,
      message: "Tidak dapat terhubung ke server untuk keluar.",
    };
  }
}
