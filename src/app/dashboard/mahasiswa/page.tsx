import { PageHeader } from "@/components/dashboard/page-header";
import { StudentIdentity } from "@/components/dashboard/portal-shell";
import { StudentApplicationWorkspace } from "@/components/dashboard/student-application-workspace";
import { StudentYudisiumAvailability } from "@/components/dashboard/student-yudisium-availability";

export default function MahasiswaDashboardPage() {
  return (
    <>
      <PageHeader title="Portal Mahasiswa" description="Kirim berkas persyaratan dan pantau hasil pemeriksaan setiap unit." />
      <StudentIdentity />
      <StudentYudisiumAvailability />
      <StudentApplicationWorkspace />
    </>
  );
}
