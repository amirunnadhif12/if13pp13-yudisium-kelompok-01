import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
import { StudentIdentity } from "@/components/dashboard/portal-shell";
import { StudentApplicationWorkspace } from "@/components/dashboard/student-application-workspace";
import { StudentYudisiumAvailability } from "@/components/dashboard/student-yudisium-availability";

export const metadata: Metadata = { title: "Pengajuan — SIYudisium UISI" };

export default function PengajuanPage() {
  return (
    <>
      <PageHeader title="Pengajuan" description="Kirim berkas persyaratan dan pantau hasil pemeriksaan setiap unit." />
      <StudentIdentity />
      <StudentYudisiumAvailability />
      <StudentApplicationWorkspace />
    </>
  );
}
