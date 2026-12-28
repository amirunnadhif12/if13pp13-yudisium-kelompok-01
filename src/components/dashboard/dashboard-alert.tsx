import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const icons = {
  error: { Icon: CircleAlert, tone: "text-rejected-text" },
  warning: { Icon: TriangleAlert, tone: "text-revision-text" },
  success: { Icon: CircleCheck, tone: "text-verified-text" },
  info: { Icon: Info, tone: "text-muted-foreground" },
};

/** Follows the shadcn alert: page surface and normal text colour. Only the icon carries the status colour. */
export function DashboardAlert({ variant, title, children, className, role }: {
  variant: keyof typeof icons;
  title?: string;
  children: ReactNode;
  className?: string;
  role?: "alert" | "status";
}) {
  const { Icon, tone } = icons[variant];
  return (
    <div role={role ?? (variant === "error" ? "alert" : "status")} className={cn(
      "grid grid-cols-[1rem_1fr] items-start gap-x-3 rounded-lg border bg-surface px-4 py-3 text-sm leading-5 text-foreground",
      className,
    )}>
      <Icon className={cn("h-5 w-4", tone)} aria-hidden />
      <div className="min-w-0 wrap-anywhere">
        {title && <p className="font-medium">{title}</p>}
        <div className={title ? "text-muted-foreground" : undefined}>{children}</div>
      </div>
    </div>
  );
}
