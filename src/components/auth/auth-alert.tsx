import type { ReactNode } from "react";
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  InfoIcon,
} from "@/components/auth/auth-icons";
import { cn } from "@/lib/utils";
import type { AuthAlertVariant } from "@/lib/auth-constants";

interface AuthAlertProps {
  variant: AuthAlertVariant;
  title?: string;
  children: ReactNode;
  className?: string;
}

const variantStyles: Record<
  AuthAlertVariant,
  { container: string; title: string; icon: typeof InfoIcon }
> = {
  error: {
    container: "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]",
    title: "text-[#991B1B]",
    icon: AlertCircleIcon,
  },
  warning: {
    container: "bg-[#FFF7ED] border-[#FED7AA] text-[#9A3412]",
    title: "text-[#9A3412]",
    icon: AlertTriangleIcon,
  },
  success: {
    container: "bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]",
    title: "text-[#166534]",
    icon: CheckCircleIcon,
  },
  info: {
    container: "bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]",
    title: "text-[#1E3A8A]",
    icon: InfoIcon,
  },
};

export function AuthAlert({
  variant,
  title,
  children,
  className,
}: AuthAlertProps) {
  const styles = variantStyles[variant];
  const Icon = styles.icon;

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-[8px] border px-3.5 py-3 text-[12px] leading-relaxed",
        styles.container,
        className
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title ? (
          <p className={cn("font-semibold", styles.title)}>{title}</p>
        ) : null}
        <div className="font-medium">{children}</div>
      </div>
    </div>
  );
}
