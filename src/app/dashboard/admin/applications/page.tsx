import type { Metadata } from "next";
import { ApplicationsTable } from "@/components/admin/applications-table";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { WorkspaceShell } from "@/components/dashboard/workspace-shell";

export const metadata: Metadata = {
  title: "Pemantauan Pengajuan | SIYudisium UISI",
};

export default function AdminApplicationsPage() {
  return (
    <ProtectedRouteGuard allowedRoles={["admin"]}>
      <WorkspaceShell
        path="/dashboard/admin/applications"
        role="Admin"
        title="Pemantauan Pengajuan"
      >
        <main className="min-w-0 space-y-5 p-(--workspace-padding)">
          <ApplicationsTable />
        </main>
      </WorkspaceShell>
    </ProtectedRouteGuard>
  );
}
