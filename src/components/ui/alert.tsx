import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Alert({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="alert" role="alert" className={cn(
    "relative grid w-full grid-cols-[0_1fr] gap-y-0.5 rounded-md border bg-surface px-3 py-2.5 text-left text-[13px] text-foreground has-[>svg]:grid-cols-[1rem_1fr] has-[>svg]:gap-x-2 [&>svg]:size-4",
    className,
  )} {...props} />;
}

export function AlertDescription({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="alert-description" className={cn("col-start-2 text-muted-foreground", className)} {...props} />;
}
