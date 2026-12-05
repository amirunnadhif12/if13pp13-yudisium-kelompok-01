"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderIcon, LogOutIcon } from "@/components/auth/auth-icons";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";

interface LogoutButtonProps {
  className?: string;
  onError?: (message: string) => void;
}

export function LogoutButton({ className, onError }: LogoutButtonProps) {
  const router = useRouter();
  const { logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);

    const result = await logout();
    if (!result.ok) {
      onError?.(result.message);
      setIsLoggingOut(false);
      return;
    }

    router.replace("/sign-in");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={isLoggingOut}
      className={cn(
        "inline-flex h-[38px] items-center justify-center gap-2 rounded-[8px] border border-[#CBD5E1] bg-white px-3.5 text-[13px] font-semibold text-[#334155] transition-colors hover:border-[#C8102E]/40 hover:bg-[#FEF2F2] hover:text-[#C8102E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/25 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer",
        className
      )}
    >
      {isLoggingOut ? (
        <>
          <LoaderIcon className="size-4 animate-spin" aria-hidden="true" />
          <span>Keluar...</span>
        </>
      ) : (
        <>
          <LogOutIcon className="size-4" aria-hidden="true" />
          <span>Keluar</span>
        </>
      )}
    </button>
  );
}
