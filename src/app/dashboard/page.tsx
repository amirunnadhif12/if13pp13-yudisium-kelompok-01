"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthLoading, SessionUnavailable } from "@/components/auth/auth-loading";
import { useAuth } from "@/components/auth/auth-provider";
import { AuthShell } from "@/components/auth/auth-shell";
import { BrandedLoadingBoundary } from "@/components/loading/branded-loading-overlay";
import { resolveSafeNextPath } from "@/lib/auth-types";

export default function DashboardEntryPage() {
  const router = useRouter();
  const { status, user } = useAuth();

  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(user.nextPath || resolveSafeNextPath(user));
    } else if (status === "unauthenticated") {
      router.replace("/sign-in");
    }
  }, [status, user, router]);

  return (
    <BrandedLoadingBoundary pending={status === "loading"} title="Memeriksa akses portal" description="Memeriksa sesi dan peran akun Anda.">
      {status === "unavailable" ? <SessionUnavailable /> : (
        <AuthShell>
          <AuthLoading shape="portal" label={status === "loading" ? undefined : "Membuka halaman tujuan…"} />
        </AuthShell>
      )}
    </BrandedLoadingBoundary>
  );
}
