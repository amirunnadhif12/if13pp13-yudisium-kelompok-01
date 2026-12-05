import type { Metadata } from "next";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { PortalShell } from "@/components/dashboard/portal-shell";

export const metadata: Metadata = {
  title: "Dashboard Admin — SIYudisium UISI",
};

export default function AdminDashboardPage() {
  return (
    <ProtectedRouteGuard allowedRoles={["admin"]}>
      <PortalShell
        portalTitle="Dashboard Admin"
        portalSubtitle="Pemantauan ringkasan status pendaftar yudisium & wisuda lintas unit."
        roleBadge="Admin"
      >
        <div className="rounded-[10px] border border-[#BFDBFE] bg-[#EFF6FF] p-4 text-[13px] font-medium text-[#1E40AF]">
          Akses terverifikasi untuk peran Admin. Route Guard melindungi halaman
          ini dari akses role Mahasiswa maupun Verifikator.
        </div>
      </PortalShell>
    </ProtectedRouteGuard>
  );
}
