import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
import { StudentRevisionWorkspace } from "@/components/dashboard/student-revision-workspace";

export const metadata: Metadata = { title: "Perbaikan Berkas | SIYudisium UISI" };

export default function PerbaikanPage() {
  return (
    <>
      <PageHeader title="Perbaikan Berkas" description="Ganti berkas yang ditolak, lalu kirim ulang ke unitnya." />
      <StudentRevisionWorkspace />
    </>
  );
}
