import type { Metadata } from "next";
import { GuestOnlyGuard } from "@/components/auth/route-guard";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata: Metadata = {
  title: "Daftar Mahasiswa | SIYudisium UISI",
  description: "Pendaftaran akun Mahasiswa SIYudisium UISI.",
};

export default function SignUpPage() {
  return <GuestOnlyGuard><SignUpForm /></GuestOnlyGuard>;
}
