import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
import { StudentHome } from "@/components/dashboard/student-home";

export const metadata: Metadata = { title: "Beranda — SIYudisium UISI" };

export default function MahasiswaDashboardPage() {
  return (
    <>
      <PageHeader title="Beranda" description="Langkah berikutnya dan status pengajuan yudisium Anda." />
      <StudentHome />
    </>
  );
}
