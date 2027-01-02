"use client";

import { CircleCheck, CirclePlay, CircleStop, CircleX, RotateCw, Send, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { formatWib } from "@/lib/format-wib";
import { relativeDay, type StudentHomeActivity } from "@/lib/student-home";
import { cn } from "@/lib/utils";
import { useElasticScroll } from "./use-elastic-scroll";

const look: Record<StudentHomeActivity["type"], { Icon: LucideIcon; tone: string; text: (unit: string) => string }> = {
  approved: { Icon: CircleCheck, tone: "mark-approved", text: (unit) => `${unit} menyetujui berkas` },
  rejected: { Icon: CircleX, tone: "mark-rejected", text: (unit) => `${unit} menolak berkas` },
  resubmitted: { Icon: RotateCw, tone: "bg-secondary text-foreground", text: (unit) => `Anda mengirim perbaikan ke ${unit}` },
  stopped: { Icon: CircleStop, tone: "bg-secondary text-foreground", text: () => "Pengajuan dihentikan" },
  reactivated: { Icon: CirclePlay, tone: "bg-secondary text-foreground", text: () => "Pengajuan diaktifkan lagi" },
  submitted: { Icon: Send, tone: "bg-secondary text-foreground", text: () => "Anda mengirim pengajuan" },
};

/** One line across the page, newest on the left. Older events are reached with the scrollbar, by swiping or dragging, or with the arrow keys. */
export function ActivityTimeline({ activities, now }: { activities: StudentHomeActivity[]; now: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  const { pull, dragging, handlers } = useElasticScroll(ref);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const observer = new ResizeObserver(() => setScrollable(box.scrollWidth > box.clientWidth));
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <section aria-labelledby="aktivitas" className="space-y-4 rounded-xl border bg-surface p-4 shadow-card sm:p-6">
      <h2 id="aktivitas" className="text-[length:var(--workspace-section)] leading-6 font-semibold">Aktivitas Terakhir</h2>
      <div ref={ref} role="group" aria-labelledby="aktivitas" tabIndex={scrollable ? 0 : undefined}
        {...handlers}
        className={cn(
          "control-focus -mx-2 -mt-2 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-sm",
          // Styled so that Chrome, Edge, and Android keep it visible. Other browsers use their own.
          "[&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/60 [&::-webkit-scrollbar-thumb:hover]:bg-muted-foreground [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-secondary",
          scrollable && "cursor-grab pb-4", dragging && "cursor-grabbing select-none",
        )}>
        <div className="w-max min-w-full overflow-x-clip px-2 pt-2">
          <motion.ol role="list" style={{ x: pull }} className="flex">
            {activities.map(({ id, type, unit, createdAt }, index) => {
              const { Icon, tone, text } = look[type];
              return (
                <motion.li key={id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", visualDuration: 0.25, bounce: 0.15, delay: 0.1 + Math.min(index, 6) * 0.04 }}
                  className="relative w-53 max-w-72 grow space-y-3 pr-3 last:w-50 last:pr-0">
                  {index < activities.length - 1 && <span aria-hidden className="absolute top-4 right-1 left-9 h-px bg-border" />}
                  <span aria-hidden className={cn("grid size-8 place-items-center rounded-full", tone)}><Icon className="size-4" /></span>
                  <div className="wrap-anywhere">
                    <p className="text-sm leading-5 font-medium">{text(unit ? VERIFIER_UNIT_LABELS[unit] : "")}</p>
                    <time dateTime={createdAt} className="block text-xs leading-4 text-muted-foreground tabular-nums">{relativeDay(createdAt, now)} · {formatWib(createdAt)}</time>
                  </div>
                </motion.li>
              );
            })}
          </motion.ol>
        </div>
      </div>
    </section>
  );
}
