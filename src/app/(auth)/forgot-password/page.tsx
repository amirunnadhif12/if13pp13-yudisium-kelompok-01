import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = { title: "Lupa kata sandi | SIYudisium UISI" };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
