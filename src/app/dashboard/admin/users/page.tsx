import type { Metadata } from "next";
import { UsersTable } from "@/components/admin/users-table";
import { AdminPage } from "@/components/dashboard/admin-workspace";

export const metadata: Metadata = { title: "Manajemen Pengguna | SIYudisium UISI" };

export default function AdminUsersPage() {
  return (
    <AdminPage>
      <UsersTable />
    </AdminPage>
  );
}
