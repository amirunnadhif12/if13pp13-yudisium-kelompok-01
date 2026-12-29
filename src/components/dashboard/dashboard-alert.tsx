import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { ApplicationUnitStatus } from "@/lib/admin-applications";
import { cn } from "@/lib/utils";

const variants = {
  error: { Icon: CircleAlert, bar: "border-callout-error", tone: "text-callout-error" },
  warning: { Icon: TriangleAlert, bar: "border-callout-warning", tone: "text-callout-warning" },
  success: { Icon: CircleCheck, bar: "border-callout-success", tone: "text-callout-success" },
  info: { Icon: Info, bar: "border-callout-info", tone: "text-callout-info" },
};

export type CalloutVariant = keyof typeof variants;

type CalloutProps = {
  variant: CalloutVariant;
  title?: string;
  children: ReactNode;
  className?: string;
};

/** A note that belongs to the page. The bar, icon and title carry the status colour; the text stays in the normal colour. */
export function Callout({ variant, title, children, className, role }: CalloutProps & { role?: "alert" | "status" }) {
  const { Icon, bar, tone } = variants[variant];
  const icon = <Icon className={cn("h-5 w-4 shrink-0", tone)} aria-hidden />;
  return (
    <div role={role} data-callout={variant} className={cn("min-w-0 border-l-4 py-1 pl-3 text-sm leading-5 text-foreground", bar, !title && "flex items-start gap-2", className)}>
      {title ? <p className={cn("mb-1 flex items-start gap-2 font-semibold", tone)}>{icon}<span className="min-w-0 wrap-anywhere">{title}</span></p> : icon}
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </div>
  );
}

/** A callout that is announced to screen readers when it appears. */
export function DashboardAlert({ role, ...props }: CalloutProps & { role?: "alert" | "status" }) {
  return <Callout {...props} role={role ?? (props.variant === "error" ? "alert" : "status")} />;
}

const noteVariants: Record<ApplicationUnitStatus, CalloutVariant> = { ditolak: "error", disetujui: "success", menunggu: "info" };

export function VerifierNote({ status, children }: { status: ApplicationUnitStatus; children: string }) {
  return <Callout variant={noteVariants[status]} title="Catatan Verifikator"><p className="whitespace-pre-wrap">{children}</p></Callout>;
}
