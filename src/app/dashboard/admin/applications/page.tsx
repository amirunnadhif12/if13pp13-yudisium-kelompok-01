import type { Metadata } from "next";
import { ApplicationsTable } from "@/components/admin/applications-table";
import { AdminPage } from "@/components/dashboard/admin-workspace";

export const metadata: Metadata = {
  title: "Pemantauan Pengajuan | SIYudisium UISI",
};

export default function AdminApplicationsPage() {
  return (
    <AdminPage>
      <ApplicationsTable />
    </AdminPage>
  );
}
