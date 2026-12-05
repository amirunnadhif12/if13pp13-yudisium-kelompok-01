"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthAlert } from "@/components/auth/auth-alert";
import { LoaderIcon } from "@/components/auth/auth-icons";
import { useAuth } from "@/components/auth/auth-provider";
import { resolveSafeNextPath } from "@/lib/auth-types";

export default function DashboardEntryPage() {
  const router = useRouter();
  const { status, user, errorMessage, refreshUser } = useAuth();

  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(user.nextPath || resolveSafeNextPath(user));
    } else if (status === "unauthenticated") {
      router.replace("/sign-in");
    }
  }, [status, user, router]);

  if (status === "unavailable") {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#F8FAFC] px-4">
        <div className="w-full max-w-[440px] space-y-4 rounded-[16px] border border-[#E2E8F0] bg-white p-6">
          <AuthAlert variant="error" title="Layanan Autentikasi Tidak Tersedia">
            {errorMessage ||
              "Tidak dapat memverifikasi sesi Anda saat ini. Silakan coba lagi."}
          </AuthAlert>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void refreshUser()}
              className="flex h-[40px] flex-1 items-center justify-center rounded-[8px] bg-[#C8102E] px-4 text-[13px] font-semibold text-white hover:bg-[#A60D26] cursor-pointer"
            >
              Coba Lagi
            </button>
            <Link
              href="/sign-in"
              className="flex h-[40px] flex-1 items-center justify-center rounded-[8px] border border-[#CBD5E1] bg-white px-4 text-[13px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
            >
              Ke Halaman Masuk
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
      <div className="flex items-center gap-3 rounded-[12px] border border-[#E2E8F0] bg-white px-6 py-4">
        <LoaderIcon className="size-5 animate-spin text-[#C8102E]" />
        <span className="text-[13px] font-medium text-[#475569]">
          Mengarahkan ke portal sesuai peran Anda...
        </span>
      </div>
    </div>
  );
}
