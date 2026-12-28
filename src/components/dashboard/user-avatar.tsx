"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ADMIN_USER_ROLE_LABELS } from "@/lib/admin-users";
import { cn } from "@/lib/utils";
import { useAccount } from "./account-settings-data";
import { getInitials } from "./workspace-shell";

/** The signed-in user's photo, or their initials. */
export function UserAvatar({ className }: { className?: string }) {
  const { user } = useAuth();
  const { avatarUrl } = useAccount();
  const fallback = user ? ADMIN_USER_ROLE_LABELS[user.role].slice(0, 2).toUpperCase() : "";
  return (
    <Avatar className={cn("size-8 shrink-0 overflow-hidden text-xs after:hidden", className)}>
      {avatarUrl && <AvatarImage src={avatarUrl} alt="" className="rounded-[inherit]" />}
      <AvatarFallback className="rounded-[inherit] bg-secondary text-[length:inherit] font-medium text-foreground">{getInitials(user?.name, fallback)}</AvatarFallback>
    </Avatar>
  );
}
