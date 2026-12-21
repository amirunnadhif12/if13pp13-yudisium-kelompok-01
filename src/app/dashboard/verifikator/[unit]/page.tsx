import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { PortalShell } from "@/components/dashboard/portal-shell";
import { VerifierUnitChecklist } from "@/components/dashboard/verifier-unit-checklist";
import { Skeleton } from "@/components/ui/skeleton";
import {
  isValidVerifierUnit,
  VERIFIER_UNIT_LABELS,
} from "@/lib/auth-types";

export const metadata: Metadata = {
  title: "Portal Verifikator — SIYudisium UISI",
};

async function VerifikatorUnitContent({
  params,
}: {
  params: Promise<{ unit: string }>;
}) {
  const { unit } = await params;

  if (!isValidVerifierUnit(unit)) {
    notFound();
  }

  const unitLabel = VERIFIER_UNIT_LABELS[unit];

  return (
    <ProtectedRouteGuard
      allowedRoles={["verifikator"]}
      requiredVerifierUnit={unit}
    >
      <PortalShell
        portalTitle={unitLabel}
        roleBadge="Verifikator"
        showIdentity={false}
      >
        <VerifierUnitChecklist unit={unit} />
      </PortalShell>
    </ProtectedRouteGuard>
  );
}

export default function VerifikatorUnitDashboardPage({
  params,
}: {
  params: Promise<{ unit: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="grid gap-3 p-5" role="status">
          <span className="sr-only">Memuat portal Verifikator…</span>
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-16 w-full max-w-3xl" />
        </div>
      }
    >
      <VerifikatorUnitContent params={params} />
    </Suspense>
  );
}
