"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthLoading, SessionUnavailable } from "@/components/auth/auth-loading";
import { useAuth } from "@/components/auth/auth-provider";
import { AuthShell } from "@/components/auth/auth-shell";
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

  if (status === "unavailable") return <SessionUnavailable />;

  return (
    <AuthShell>
      <AuthLoading shape="portal" label={status === "loading" ? undefined : "Membuka halaman tujuan…"} />
    </AuthShell>
  );
}
