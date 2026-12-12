"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";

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
  }

  return (
    <Button type="button" variant="outline" onClick={handleLogout} disabled={isLoggingOut} className={className}>
      <LogOut aria-hidden />
      {isLoggingOut ? "Sedang keluar…" : "Keluar"}
    </Button>
  );
}
