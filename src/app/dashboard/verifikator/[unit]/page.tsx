import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { VerifierUnitChecklist } from "@/components/dashboard/verifier-unit-checklist";
import { Skeleton } from "@/components/ui/skeleton";
import {
  isValidVerifierUnit,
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


  return (
    <ProtectedRouteGuard
      allowedRoles={["verifikator"]}
      requiredVerifierUnit={unit}
    >
      <VerifierUnitChecklist unit={unit} />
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
          <Skeleton className="h-16 w-full" />
        </div>
      }
    >
      <VerifikatorUnitContent params={params} />
    </Suspense>
  );
}
