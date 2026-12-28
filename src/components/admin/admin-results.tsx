"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function AdminResults({ pending, renderTable, renderCards }: {
  pending: boolean;
  renderTable: () => ReactNode;
  renderCards: () => ReactNode;
}) {
  const region = useRef<HTMLDivElement>(null);
  const [showTable, setShowTable] = useState<boolean>();

  useEffect(() => {
    const element = region.current;
    if (!element) return;
    const viewport = window.matchMedia("(min-width: 48rem)");
    let previous: boolean | undefined;
    const sync = () => {
      const next = viewport.matches && element.clientWidth >= 640;
      if (previous === next) return;
      previous = next;
      setShowTable(next);
    };
    const observer = new ResizeObserver(sync);
    observer.observe(element);
    viewport.addEventListener("change", sync);
    sync();
    return () => {
      observer.disconnect();
      viewport.removeEventListener("change", sync);
    };
  }, []);

  return (
    <div ref={region} aria-busy={pending} className="min-w-0">
      {showTable === undefined ? <Skeleton className="h-24" /> : showTable ? renderTable() : renderCards()}
    </div>
  );
}

export function AdminCard(props: HTMLMotionProps<"li"> & { "data-row"?: string }) {
  return <motion.li {...props} className="min-w-0 space-y-3 rounded-xl border bg-surface p-4 shadow-card" />;
}

export const adminCardFields = "grid min-w-0 grid-cols-2 items-start gap-3";

export function AdminCardField({ label, children, className }: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <dt className="text-xs leading-4 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm leading-5 wrap-anywhere">{children}</dd>
    </div>
  );
}

export function AdminCardSkeletons() {
  return (
    <ul aria-hidden="true" className="space-y-3">
      {[0, 1, 2].map((index) => (
        <AdminCard key={index}>
          <Skeleton className="h-8 w-3/4" />
          <div className={adminCardFields}>
            <Skeleton className="h-9 w-4/5" />
            <Skeleton className="h-9 w-4/5" />
            <Skeleton className="h-9 w-4/5" />
            <Skeleton className="h-9 w-4/5" />
          </div>
        </AdminCard>
      ))}
    </ul>
  );
}
