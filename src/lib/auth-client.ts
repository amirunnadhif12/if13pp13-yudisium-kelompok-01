import { resolveSafeNextPath, type CurrentUser } from "@/lib/auth-types";

export type FetchCurrentUserResult =
  | { status: "authenticated"; user: CurrentUser }
  | { status: "unauthenticated" }
  | { status: "unavailable"; message: string };

export async function fetchCurrentUser(): Promise<FetchCurrentUserResult> {
  try {
    const response = await fetch("/api/auth/me", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
      },
    });

    if (response.status === 401 || response.status === 404) {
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
