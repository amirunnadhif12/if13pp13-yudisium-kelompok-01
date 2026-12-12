"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AuthLoading, SessionUnavailable } from "@/components/auth/auth-loading";
import { AuthShell } from "@/components/auth/auth-shell";
import { useAuth } from "@/components/auth/auth-provider";
import {
  resolveSafeNextPath,
  type CurrentUser,
  type UserRole,
  type VerifierUnit,
} from "@/lib/auth-types";

export function GuestOnlyGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { status, user } = useAuth();

  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(user.nextPath || resolveSafeNextPath(user));
    }
  }, [status, user, router]);

  if (status === "loading") {
    return <AuthLoading />;
  }

  if (status === "unavailable") return <SessionUnavailable inline />;

  if (status === "authenticated" && user) {
    return <AuthLoading label="Membuka portal…" />;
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

export function ProtectedRouteGuard({
  children,
  allowedRoles,
  requiredVerifierUnit,
  requireCompleteProfile = false,
  requireIncompleteProfile = false,
}: ProtectedRouteGuardProps) {
  const router = useRouter();
  const { status, user } = useAuth();
  const shape = requireIncompleteProfile ? "onboarding" : requireCompleteProfile || requiredVerifierUnit || allowedRoles ? "portal" : "form";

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

  if (status === "unavailable") return <SessionUnavailable />;

  if (status !== "authenticated" || !user || redirectTarget) {
    return (
      <AuthShell>
        <AuthLoading
          shape={shape}
          label={status === "loading" ? undefined : status === "unauthenticated" ? "Membuka halaman masuk…" : "Membuka halaman tujuan…"}
        />
      </AuthShell>
    );
  }

  return <>{children}</>;
}
