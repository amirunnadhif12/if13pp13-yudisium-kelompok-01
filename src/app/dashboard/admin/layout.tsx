import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminWorkspace } from "@/components/dashboard/admin-workspace";

export const metadata: Metadata = { title: "Dashboard Admin | SIYudisium UISI" };

export default function DashboardAdminLayout({ children }: { children: ReactNode }) {
  return <AdminWorkspace>{children}</AdminWorkspace>;
}
