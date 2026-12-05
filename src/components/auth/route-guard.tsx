"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthAlert } from "@/components/auth/auth-alert";
import { LoaderIcon } from "@/components/auth/auth-icons";
import { useAuth } from "@/components/auth/auth-provider";
import {
  resolveSafeNextPath,
  type CurrentUser,
  type UserRole,
  type VerifierUnit,
} from "@/lib/auth-types";

function GuardLoadingScreen({ label }: { label: string }) {
  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-[#F8FAFC] px-4">
      <div className="flex flex-col items-center gap-3 rounded-[16px] border border-[#E2E8F0] bg-white px-8 py-7 text-center shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <LoaderIcon className="size-6 animate-spin text-[#C8102E]" />
        <p className="text-[13px] font-medium text-[#475569]">{label}</p>
      </div>
    </div>
  );
}

/**
 * Protects /sign-in and /sign-up so authenticated users are automatically
 * redirected to their role/profile-appropriate destination (nextPath).
 */
export function GuestOnlyGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { status, user } = useAuth();

  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(user.nextPath || resolveSafeNextPath(user));
    }
  }, [status, user, router]);

  if (status === "loading") {
    return <GuardLoadingScreen label="Memeriksa status sesi..." />;
  }

  if (status === "authenticated" && user) {
    return <GuardLoadingScreen label="Mengarahkan ke portal Anda..." />;
  }

  return <>{children}</>;
}

interface ProtectedRouteGuardProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
  requiredVerifierUnit?: VerifierUnit;
  requireCompleteProfile?: boolean;
  requireIncompleteProfile?: boolean;
}

function getRedirectTarget(
  user: CurrentUser,
  options: Omit<ProtectedRouteGuardProps, "children">
): string | null {
  const safePath = user.nextPath || resolveSafeNextPath(user);

  if (options.requireIncompleteProfile) {
    if (user.role !== "mahasiswa" || user.profileComplete !== false) {
      return safePath;
    }
  }

  if (options.requireCompleteProfile) {
    if (user.role === "mahasiswa" && user.profileComplete === false) {
      return "/onboarding";
    }
  }

  if (options.allowedRoles && !options.allowedRoles.includes(user.role)) {
    return safePath;
  }

  if (options.requiredVerifierUnit) {
    if (
      user.role !== "verifikator" ||
      user.verifierUnit !== options.requiredVerifierUnit
    ) {
      return safePath;
    }
  }

  return null;
}

/**
 * Protects authenticated routes (/onboarding, /dashboard/*, /auth/link).
 * Redirects unauthenticated users to /sign-in and out-of-scope roles/units
 * to their own server-assigned nextPath.
 */
export function ProtectedRouteGuard({
  children,
  allowedRoles,
  requiredVerifierUnit,
  requireCompleteProfile = false,
  requireIncompleteProfile = false,
}: ProtectedRouteGuardProps) {
  const router = useRouter();
  const { status, user, errorMessage, refreshUser } = useAuth();

  const redirectTarget =
    status === "authenticated" && user
      ? getRedirectTarget(user, {
          allowedRoles,
          requiredVerifierUnit,
          requireCompleteProfile,
          requireIncompleteProfile,
        })
      : null;

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/sign-in");
      return;
    }
    if (redirectTarget) {
      router.replace(redirectTarget);
    }
  }, [status, redirectTarget, router]);

  if (status === "loading") {
    return <GuardLoadingScreen label="Memverifikasi akses halaman..." />;
  }

  if (status === "unavailable") {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#F8FAFC] px-4">
        <div className="w-full max-w-[440px] space-y-4 rounded-[16px] border border-[#E2E8F0] bg-white p-6">
          <AuthAlert variant="error" title="Layanan Autentikasi Tidak Tersedia">
            {errorMessage ||
              "Tidak dapat memverifikasi sesi Anda saat ini. Silakan coba lagi."}
          </AuthAlert>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void refreshUser()}
              className="flex h-[40px] flex-1 items-center justify-center rounded-[8px] bg-[#C8102E] px-4 text-[13px] font-semibold text-white hover:bg-[#A60D26] cursor-pointer"
            >
              Coba Lagi
            </button>
            <Link
              href="/sign-in"
              className="flex h-[40px] flex-1 items-center justify-center rounded-[8px] border border-[#CBD5E1] bg-white px-4 text-[13px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
            >
              Ke Halaman Masuk
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (status === "unauthenticated" || !user) {
    return <GuardLoadingScreen label="Mengalihkan ke halaman masuk..." />;
  }

  if (redirectTarget) {
    return <GuardLoadingScreen label="Mengalihkan sesuai peran Anda..." />;
  }

  return <>{children}</>;
}
