"use client";

import { BadgeCheck, Check, FileUp, ScanSearch, Send, X, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import type { StudentStageState } from "@/lib/student-home";
import { cn } from "@/lib/utils";

const stages: { label: string; Icon: LucideIcon }[] = [
  { label: "Unggah Berkas", Icon: FileUp },
  { label: "Kirim Pengajuan", Icon: Send },
  { label: "Pemeriksaan Unit", Icon: ScanSearch },
  { label: "Semua Setuju", Icon: BadgeCheck },
];
const look: Record<StudentStageState, { node: string; spoken: string }> = {
  done: { node: "mark-approved", spoken: "Selesai" },
  current: { node: "bg-primary text-primary-foreground", spoken: "Sedang berjalan" },
  rejected: { node: "mark-rejected", spoken: "Perlu perbaikan" },
  upcoming: { node: "border bg-surface text-muted-foreground", spoken: "Belum dimulai" },
};
const nodeSpring = { type: "spring", visualDuration: 0.3, bounce: 0.35 } as const;

/** Where the application is, from the first upload to six approvals. The line fills up to the stage in progress. */
export function StageTracker({ states, details }: { states: StudentStageState[]; details: string[] }) {
  return (
    <ol role="list" aria-label="Tahapan pengajuan" className="grid grid-cols-4">
      {stages.map(({ label, Icon }, index) => {
        const state = states[index];
        const delay = 0.1 + index * 0.08;
        const Mark = state === "done" ? Check : state === "rejected" ? X : Icon;
        const active = state === "current" || state === "rejected";
        return (
          <li key={label} aria-current={active ? "step" : undefined} className="relative flex min-w-0 flex-col items-center gap-2 px-1 text-center">
            {index > 0 && (
              <span aria-hidden className="absolute top-[1.1875rem] right-[calc(50%+1.75rem)] left-[calc(-50%+1.75rem)] h-0.5 rounded-full bg-border">
                <motion.span className="block h-full origin-left rounded-full bg-unit-approved" initial={{ scaleX: 0 }}
                  animate={{ scaleX: state === "upcoming" ? 0 : 1 }} transition={{ duration: 0.25, delay: delay - 0.04, ease: [0.22, 1, 0.36, 1] }} />
              </span>
            )}
            <span aria-hidden className="relative grid size-10 place-items-center">
              {active && (
                <motion.span className={cn("absolute inset-0 rounded-full motion-reduce:hidden", state === "rejected" ? "bg-unit-rejected" : "bg-primary")}
                  initial={{ opacity: 0, scale: 1 }} animate={{ opacity: [0, 0.25, 0], scale: [1, 1.2, 1.5] }}
                  transition={{ duration: 1.2, delay: delay + 0.3, repeat: 1, ease: "easeOut" }} />
              )}
              <motion.span key={state} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...nodeSpring, delay }}
                className={cn("relative grid size-10 place-items-center rounded-full", look[state].node)}>
                <Mark className="size-4" />
              </motion.span>
            </span>
            <span className="min-w-0 space-y-1">
              <span className={cn("block text-xs leading-4 font-medium text-balance sm:text-sm sm:leading-5", state === "upcoming" && "text-muted-foreground")}>{label}</span>
              <span className="sr-only">{look[state].spoken}. </span>
              {details[index] && <span className="block text-xs leading-4 text-muted-foreground tabular-nums max-sm:sr-only">{details[index]}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
