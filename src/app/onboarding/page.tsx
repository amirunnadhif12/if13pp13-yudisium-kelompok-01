import type { Metadata } from "next";
import Image from "next/image";
import { AuthShell } from "@/components/auth/auth-shell";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { ProtectedRouteGuard } from "@/components/auth/route-guard";

export const metadata: Metadata = {
  title: "Lengkapi Profil Mahasiswa | SIYudisium UISI",
  description: "Lengkapi nama, NIM, dan Program Studi untuk mengakses Portal Mahasiswa.",
};

export default function OnboardingPage() {
  return (
    <ProtectedRouteGuard allowedRoles={["mahasiswa"]} requireIncompleteProfile>
      <AuthShell contentClassName="lg:max-w-[54rem]" toastClassName="-top-4 sm:-top-8">
        <div className="grid gap-16 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-center">
          <OnboardingForm />
          <aside aria-labelledby="onboarding-guidance" className="hidden overflow-hidden rounded-xl border bg-background lg:block">
            <div className="relative aspect-[3/2] overflow-hidden border-b">
              <Image
                src="/assets/auth/onboarding.jpeg"
                alt=""
                fill
                sizes="(min-width: 1024px) 360px, 1px"
                className="object-cover"
              />
            </div>
            <div className="grid gap-2 p-6">
              <h2 id="onboarding-guidance" className="text-lg font-semibold tracking-tight">Periksa data profil</h2>
              <p className="text-sm leading-6 text-muted-foreground">Isi nama, NIM, dan program studi sesuai data di portal akademik.</p>
            </div>
          </aside>
        </div>
      </AuthShell>
    </ProtectedRouteGuard>
  );
}
