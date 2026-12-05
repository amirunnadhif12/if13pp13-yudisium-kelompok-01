import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { GuestOnlyGuard } from "@/components/auth/route-guard";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata: Metadata = {
  title: "Daftar Mahasiswa — SIYudisium UISI",
  description:
    "Pendaftaran akun Mahasiswa baru untuk Sistem Informasi Yudisium & Wisuda UISI.",
};

export default function SignUpPage() {
  return (
    <GuestOnlyGuard>
      <AuthShell
        periodTitle="Periode Yudisium Gasal 2026/2027"
        periodSubtitle="Pendaftaran akun mandiri khusus Mahasiswa. Setelah mendaftar, lengkapi NIM dan Program Studi."
      >
        <SignUpForm />
      </AuthShell>
    </GuestOnlyGuard>
  );
}
