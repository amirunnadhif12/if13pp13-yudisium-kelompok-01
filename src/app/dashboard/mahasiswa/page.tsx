import type { Metadata } from "next";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { PortalShell } from "@/components/dashboard/portal-shell";
import { StudentApplicationWorkspace } from "@/components/dashboard/student-application-workspace";
import { StudentYudisiumAvailability } from "@/components/dashboard/student-yudisium-availability";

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
        <StudentYudisiumAvailability />
        <StudentApplicationWorkspace />
      </PortalShell>
    </ProtectedRouteGuard>
  );
}
