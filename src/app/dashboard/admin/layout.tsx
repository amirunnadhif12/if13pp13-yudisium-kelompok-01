import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Dashboard Admin | SIYudisium UISI" };

export default function DashboardAdminLayout({ children }: { children: ReactNode }) {
  return children;
}
