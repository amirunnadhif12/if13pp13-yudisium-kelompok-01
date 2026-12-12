import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthLoading } from "@/components/auth/auth-loading";
import { GuestOnlyGuard } from "@/components/auth/route-guard";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = {
  title: "Masuk | SIYudisium UISI",
  description: "Masuk ke SIYudisium UISI dengan email dan kata sandi atau Google.",
};

type Props = { searchParams: Promise<{ authError?: string | string[] }> };

async function SignInContent({ searchParams }: Props) {
  const { authError } = await searchParams;
  return <SignInForm initialAuthError={typeof authError === "string" ? authError : undefined} />;
}

export default function SignInPage({ searchParams }: Props) {
  return (
    <GuestOnlyGuard>
      <Suspense fallback={<AuthLoading label="Memuat form masuk…" />}>
        <SignInContent searchParams={searchParams} />
      </Suspense>
    </GuestOnlyGuard>
  );
}
