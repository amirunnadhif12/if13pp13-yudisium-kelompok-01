import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { PortalShell } from "@/components/dashboard/portal-shell";
import { ReturnAfterSignIn } from "@/components/dashboard/return-after-sign-in";

export const metadata: Metadata = { title: "Portal Mahasiswa — SIYudisium UISI" };

export default function MahasiswaLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ReturnAfterSignIn />
      <ProtectedRouteGuard allowedRoles={["mahasiswa"]} requireCompleteProfile>
        <PortalShell>{children}</PortalShell>
      </ProtectedRouteGuard>
    </>
  );
}
