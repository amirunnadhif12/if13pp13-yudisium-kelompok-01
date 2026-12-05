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
        portalSubtitle="Pengajuan berkas yudisium dan pemantauan status verifikasi 6 pihak."
        roleBadge="Mahasiswa"
      >
        <div className="rounded-[10px] border border-[#BBF7D0] bg-[#F0FDF4] p-4 text-[13px] font-medium text-[#15803D]">
          Profil Mahasiswa Anda sudah lengkap dan sesi terverifikasi. Route Guard
          mengizinkan akses ke Portal Mahasiswa.
        </div>
      </PortalShell>
    </ProtectedRouteGuard>
  );
}
