import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { GuestOnlyGuard } from "@/components/auth/route-guard";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = {
  title: "Masuk — SIYudisium UISI",
  description:
    "Masuk ke portal terpadu SIYudisium UISI untuk Mahasiswa, Verifikator, dan Admin.",
};

async function SignInContent({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const authError =
    typeof params.authError === "string" ? params.authError : undefined;
  const justRegistered = params.registered === "1";

  return (
    <SignInForm
      initialAuthError={authError}
      justRegistered={justRegistered}
    />
  );
}

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <GuestOnlyGuard>
      <AuthShell>
        <Suspense fallback={<SignInForm />}>
          <SignInContent searchParams={searchParams} />
        </Suspense>
      </AuthShell>
    </GuestOnlyGuard>
  );
}
