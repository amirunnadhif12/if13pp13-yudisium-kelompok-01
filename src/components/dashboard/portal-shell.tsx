"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Badge } from "@/components/ui/badge";
import { WorkspaceShell } from "./workspace-shell";

export function PortalShell({ portalTitle, roleBadge, showIdentity = true, detailLabel, children }: {
  portalTitle: string;
  roleBadge: string;
  showIdentity?: boolean;
  detailLabel?: string;
  children?: ReactNode;
}) {
  const { user } = useAuth();
  return (
    <WorkspaceShell path={user?.nextPath ?? "/dashboard"} role={roleBadge} title={portalTitle} detailLabel={detailLabel}>
      <main className="min-w-0 space-y-5 p-(--workspace-padding)">
        <h1 className="text-[length:var(--workspace-title)] leading-7 font-semibold tracking-tight">{portalTitle}</h1>
        {showIdentity && <dl className="grid gap-4 rounded-lg border bg-surface p-4 sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Nama</dt>
            <dd className="font-medium wrap-anywhere">{user?.name}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Email</dt>
            <dd className="wrap-anywhere">{user?.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Peran</dt>
            <dd><Badge variant="outline" className="rounded-sm text-[length:var(--workspace-meta)]">{roleBadge}</Badge></dd>
          </div>
        </dl>}
        {children}
      </main>
    </WorkspaceShell>
  );
}
