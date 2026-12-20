import type { Metadata } from "next";
import { Suspense } from "react";
import { ApplicationsTable } from "@/components/admin/applications-table";
import { AdminPage } from "@/components/dashboard/admin-workspace";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Pemantauan Pengajuan | SIYudisium UISI",
};

export default function AdminApplicationsPage() {
  return (
    <AdminPage>
      <Suspense fallback={<Skeleton className="h-48 w-full" />}>
        <ApplicationsTable />
      </Suspense>
    </AdminPage>
  );
}
