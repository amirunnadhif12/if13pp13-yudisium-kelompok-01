"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LoaderIcon } from "@/components/auth/auth-icons";
import { useAuth } from "@/components/auth/auth-provider";
import { resolveSafeNextPath } from "@/lib/auth-types";

export default function DashboardEntryPage() {
  const router = useRouter();
  const { status, user } = useAuth();

  useEffect(() => {
    if (status === "authenticated" && user) {
      router.replace(user.nextPath || resolveSafeNextPath(user));
    } else if (status === "unauthenticated") {
      router.replace("/sign-in");
    }
  }, [status, user, router]);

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
