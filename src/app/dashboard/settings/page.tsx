import type { Metadata } from "next";
import { Suspense } from "react";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";
import { SettingsWorkspace } from "@/components/settings/settings-workspace";

export const metadata: Metadata = { title: "Pengaturan | SIYudisium UISI" };

export default function SettingsPage() {
  return (
    <ProtectedRouteGuard allowedRoles={["admin", "mahasiswa", "verifikator"]} requireCompleteProfile>
      <Suspense>
        <SettingsWorkspace />
      </Suspense>
    </ProtectedRouteGuard>
  );
}
