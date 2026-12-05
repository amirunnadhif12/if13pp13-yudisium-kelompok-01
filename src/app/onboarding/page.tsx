import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";

export const metadata: Metadata = {
  title: "Lengkapi Profil Mahasiswa — SIYudisium UISI",
  description:
    "Lengkapi Nama, NIM, dan Program Studi untuk menyelesaikan onboarding Mahasiswa SIYudisium UISI.",
};

async function OnboardingContent({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const initialName = typeof params.name === "string" ? params.name : "";

  return <OnboardingForm initialName={initialName} />;
}

export default function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <ProtectedRouteGuard allowedRoles={["mahasiswa"]} requireIncompleteProfile>
      <AuthShell
        periodTitle="Langkah Akhir Pendaftaran"
        periodSubtitle="Lengkapi NIM dan Program Studi Anda agar sistem dapat menugaskan verifikasi ke Kaprodi yang sesuai."
      >
        <Suspense fallback={<OnboardingForm />}>
          <OnboardingContent searchParams={searchParams} />
        </Suspense>
      </AuthShell>
    </ProtectedRouteGuard>
  );
}
