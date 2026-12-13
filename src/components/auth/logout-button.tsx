"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { WorkspaceButton, WorkspaceTooltip } from "@/components/dashboard/workspace-controls";
import { cn } from "@/lib/utils";

interface LogoutButtonProps {
  className?: string;
  onError?: (message: string) => void;
  compact?: boolean;
  iconOnly?: boolean;
}

export function LogoutButton({ className, onError, compact, iconOnly }: LogoutButtonProps) {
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

  const label = isLoggingOut ? "Sedang keluar…" : "Keluar";
  const interaction = "hover:bg-rejected-surface hover:text-rejected-text focus-visible:bg-rejected-surface focus-visible:text-rejected-text";
  if (compact) {
    const trigger = <WorkspaceButton variant="ghost" onClick={handleLogout} pending={isLoggingOut}
      aria-label={label} className={cn("w-full", !iconOnly && "justify-start", interaction, className)}>{!isLoggingOut && <LogOut aria-hidden />}{!iconOnly && <span className="min-w-0 truncate">{label}</span>}</WorkspaceButton>;
    return iconOnly ? <WorkspaceTooltip label={label} trigger={trigger} /> : trigger;
  }

  return (
    <Button type="button" variant="outline" onClick={handleLogout} pending={isLoggingOut} className={cn(interaction, className)}>
      {!isLoggingOut && <LogOut aria-hidden />}
      {isLoggingOut ? "Sedang keluar…" : "Keluar"}
    </Button>
  );
}
