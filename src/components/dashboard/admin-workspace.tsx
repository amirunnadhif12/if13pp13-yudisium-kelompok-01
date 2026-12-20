"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PageTransition } from "@/components/animate-ui/page-transition";
import { useAuth } from "@/components/auth/auth-provider";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { WorkspaceShell } from "./workspace-shell";

const titles: Record<string, string> = {
  "/dashboard/admin": "Dashboard",
  "/dashboard/admin/applications": "Pemantauan Pengajuan",
  "/dashboard/admin/periods": "Periode Yudisium",
  "/dashboard/admin/requirements": "Persyaratan Yudisium",
};

export function AdminWorkspace({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { status, user } = useAuth();
  const authorized = status === "authenticated" && user?.role === "admin";
  const title = titles[path] ?? "Manajemen Pengguna";

  if (!authorized) {
    return (
      <>
        <ProtectedRouteGuard allowedRoles={["admin"]}>{null}</ProtectedRouteGuard>
        {children}
      </>
    );
  }

  return (
    <WorkspaceShell path={path} role="Admin" title={title}>
      <PageTransition pageKey={path}>{children}</PageTransition>
    </WorkspaceShell>
  );
}

export function AdminPage({ children, className = "" }: { children: ReactNode; className?: string }) {
  const { status, user } = useAuth();
  if (status !== "authenticated" || user?.role !== "admin") return null;

  return <main className={`min-w-0 space-y-5 p-4 md:p-(--workspace-padding) ${className}`}>{children}</main>;
}
