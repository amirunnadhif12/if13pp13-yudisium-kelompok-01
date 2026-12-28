import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { getInitials } from "./workspace-shell";

/** Someone's photo, or their initials. Hidden from screen readers, because the name is always written next to it. */
export function PersonAvatar({ name, url, className }: { name: string; url: string | null; className?: string }) {
  return (
    <Avatar className={cn("size-8 shrink-0 overflow-hidden after:hidden", className)} aria-hidden>
      {url && <AvatarImage src={url} alt="" className="rounded-[inherit]" />}
      <AvatarFallback className="rounded-[inherit] bg-secondary text-[11px] font-medium text-foreground">{getInitials(name, "")}</AvatarFallback>
    </Avatar>
  );
}
