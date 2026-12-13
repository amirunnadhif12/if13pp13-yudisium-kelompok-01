import type { Metadata } from "next";
import { UsersTable } from "@/components/admin/users-table";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { WorkspaceShell } from "@/components/dashboard/workspace-shell";

export const metadata: Metadata = { title: "Manajemen Pengguna | SIYudisium UISI" };

export default function AdminUsersPage() {
  return (
    <ProtectedRouteGuard allowedRoles={["admin"]}>
      <WorkspaceShell path="/dashboard/admin/users" role="Admin" title="Manajemen Pengguna">
        <main className="min-w-0 space-y-5 p-(--workspace-padding)">
          <UsersTable />
        </main>
      </WorkspaceShell>
    </ProtectedRouteGuard>
  );
}
