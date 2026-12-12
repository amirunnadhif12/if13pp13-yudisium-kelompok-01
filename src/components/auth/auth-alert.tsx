import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AuthAlertVariant } from "@/lib/auth-constants";

interface AuthAlertProps {
  variant: AuthAlertVariant;
  title?: string;
  children: ReactNode;
  className?: string;
  role?: "alert" | "status";
}

const styles = {
  error: { tone: "bg-rejected-surface text-rejected-text", Icon: CircleAlert },
  warning: { tone: "bg-revision-surface text-revision-text", Icon: TriangleAlert },
  success: { tone: "bg-verified-surface text-verified-text", Icon: CircleCheck },
  info: { tone: "bg-waiting-surface text-waiting-text", Icon: Info },
};

export function AuthAlert({ variant, title, children, className, role }: AuthAlertProps) {
  const { tone, Icon } = styles[variant];
  return (
    <div role={role ?? (variant === "error" ? "alert" : "status")} className={cn(
      "flex items-start gap-3 rounded-md border px-3 py-3 text-sm wrap-break-word",
      tone,
      className,
    )}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
