import type { Metadata } from "next";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { PortalShell } from "@/components/dashboard/portal-shell";

export const metadata: Metadata = {
  title: "Portal Mahasiswa — SIYudisium UISI",
};

export default function MahasiswaDashboardPage() {
  return (
    <ProtectedRouteGuard allowedRoles={["mahasiswa"]} requireCompleteProfile>
      <PortalShell
        portalTitle="Portal Mahasiswa"
        roleBadge="Mahasiswa"
      >
        <p className="text-muted-foreground">Informasi pengajuan belum tersedia.</p>
      </PortalShell>
    </ProtectedRouteGuard>
  );
}
