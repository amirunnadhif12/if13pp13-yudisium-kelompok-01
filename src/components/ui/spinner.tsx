import { LoaderCircleIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Spinner({ className, ...props }: ComponentProps<typeof LoaderCircleIcon>) {
  return <LoaderCircleIcon role="status" aria-label="Memuat" className={cn("size-4 shrink-0 motion-safe:animate-spin", className)} {...props} />;
}
