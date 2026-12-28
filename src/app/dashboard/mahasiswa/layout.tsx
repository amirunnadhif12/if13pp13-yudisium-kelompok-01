import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { PortalShell } from "@/components/dashboard/portal-shell";

export const metadata: Metadata = { title: "Portal Mahasiswa — SIYudisium UISI" };

export default function MahasiswaLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRouteGuard allowedRoles={["mahasiswa"]} requireCompleteProfile>
      <PortalShell>{children}</PortalShell>
    </ProtectedRouteGuard>
  );
}
