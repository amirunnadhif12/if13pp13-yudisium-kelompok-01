"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { PageTransition } from "@/components/animate-ui/page-transition";
import { useAuth } from "@/components/auth/auth-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccount } from "./account-settings-data";
import { DashboardShell } from "./dashboard-shell";
import { STUDENT_NAV_GROUPS } from "./workspace-shell";

const pages = STUDENT_NAV_GROUPS.flatMap((group) => group.items);

/** Lives in the layout, so the sidebar and its count stay in place between the student pages. */
export function PortalShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <DashboardShell path={path} role="Mahasiswa" title={pages.find(({ href }) => href === path)?.label ?? "Portal Mahasiswa"}>
      <PageTransition pageKey={path}>
        <main className="min-w-0 space-y-6 px-4 py-6">{children}</main>
      </PageTransition>
    </DashboardShell>
  );
}

export function StudentIdentity() {
  const { user } = useAuth();
  const { account, failed } = useAccount();
  return (
    <dl className="grid gap-4 rounded-xl border bg-surface p-4 shadow-card sm:grid-cols-3 sm:p-6">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">Nama</dt>
        <dd className="font-medium wrap-anywhere">{user?.name}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">Email</dt>
        <dd className="wrap-anywhere">{user?.email}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">NIM</dt>
        <dd className="tabular-nums">
          {account ? account.nim ?? "Belum diisi"
            : failed ? "Gagal dimuat"
              : <><Skeleton className="my-1 h-4 w-24" /><span className="sr-only">Memuat NIM…</span></>}
        </dd>
      </div>
    </dl>
  );
}
