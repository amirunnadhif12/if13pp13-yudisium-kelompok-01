import type { Metadata } from "next";
import { EmailVerificationForm } from "@/components/auth/email-verification-form";
import { GuestOnlyGuard } from "@/components/auth/route-guard";

export const metadata: Metadata = { title: "Verifikasi email | SIYudisium UISI" };

export default function VerifyEmailPage() {
  return <GuestOnlyGuard><EmailVerificationForm /></GuestOnlyGuard>;
}
