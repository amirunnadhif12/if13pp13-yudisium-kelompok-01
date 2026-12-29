import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { VerifierUnitChecklist } from "@/components/dashboard/verifier-unit-checklist";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isValidVerifierUnit, resolveSafeNextPath, type CurrentUser } from "@/lib/auth-types";
import { runAuthRoute } from "@/server/auth/runtime";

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
  await connection();
  const session = await runAuthRoute("me", new Request("http://localhost/api/auth/me", { headers: await headers() }));
  if (session.status === 401) redirect("/sign-in");
  if (!session.ok) return (
    <main className="mx-auto grid max-w-md gap-3 p-5">
      <DashboardAlert variant="error">Sesi belum dapat diperiksa.</DashboardAlert>
      <a href="" className={buttonVariants({ variant: "outline" })}>Coba lagi</a>
    </main>
  );
  const { data: user } = await session.json() as { data: CurrentUser };
  if (user.role !== "verifikator" || user.verifierUnit !== unit) redirect(resolveSafeNextPath(user));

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
