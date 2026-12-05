import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { PortalShell } from "@/components/dashboard/portal-shell";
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
        portalTitle={`Portal Verifikator — ${unitLabel}`}
        portalSubtitle={`Pemeriksaan dan persetujuan berkas yudisium untuk unit ${unitLabel}.`}
        roleBadge={`Verifikator • ${unitLabel}`}
      >
        <div className="rounded-[10px] border border-[#FED7AA] bg-[#FFF7ED] p-4 text-[13px] font-medium text-[#9A3412]">
          Akses terbatas untuk akun Verifikator unit <strong>{unitLabel}</strong>.
          Route Guard otomatis mengalihkan unit lain ke portal masing-masing.
        </div>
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
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-[13px] text-[#64748B]">
          Memuat Portal Verifikator...
        </div>
      }
    >
      <VerifikatorUnitContent params={params} />
    </Suspense>
  );
}
