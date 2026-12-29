"use client";

import { Check, Hourglass, X } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import type { ApplicationUnitStatus } from "@/lib/admin-applications";
import { VERIFIER_UNIT_LABELS, type VerifierUnit } from "@/lib/auth-types";
import { cn } from "@/lib/utils";
import { CountUp } from "./micro-motion";
import { WorkspaceTooltip } from "./workspace-controls";

export interface UnitProgressItem {
  unit: VerifierUnit;
  status: ApplicationUnitStatus;
  statusLabel: string;
  detail: string;
  /** What the tooltip on the bar says under the unit name. */
  hint: string;
  /** Width in the bar. */
  weight: number;
  /** How much of that width is coloured, from 0 to 1. */
  fill: number;
}

const look = {
  disetujui: { Icon: Check, bar: "bg-unit-approved", icon: "mark-approved", text: "text-verified-text" },
  ditolak: { Icon: X, bar: "bg-unit-rejected", icon: "mark-rejected", text: "text-rejected-text" },
  menunggu: { Icon: Hourglass, bar: "bg-primary", icon: "bg-secondary text-muted-foreground", text: "text-muted-foreground" },
} as const;
const glide = { type: "spring", visualDuration: 0.3, bounce: 0.1 } as const;
const formatNumber = (value: number) => value.toLocaleString("id-ID");

/** One bar for the whole and one tile per unit, in the same order. Pointing at a tile or at a part of the bar singles that part out. */
export function UnitProgress({ title, value, total, caption, items, className }: {
  title: string;
  value: number;
  total: number;
  caption: string;
  items: UnitProgressItem[];
  className?: string;
}) {
  const [pointed, setPointed] = useState<VerifierUnit | null>(null);
  return (
    <section aria-labelledby="progres-unit" className={cn("@container space-y-4 rounded-xl border bg-surface p-4 shadow-card sm:p-6", className)}>
      <h2 id="progres-unit" className="text-[length:var(--workspace-section)] leading-6 font-semibold">{title}</h2>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-4xl leading-10 font-bold tracking-tight tabular-nums"><CountUp value={value} format={formatNumber} /></span>
        <span className="text-sm leading-5 text-muted-foreground">dari {formatNumber(total)} {caption}</span>
      </p>
      {/* The tiles below say the same to screen readers and on touch screens. */}
      <div aria-hidden className="flow-root">
        <div className="-my-2 flex" onPointerLeave={() => setPointed(null)}>
          {items.map(({ unit, status, weight, fill, hint }, index) => (
            <WorkspaceTooltip key={unit} delay={80}
              label={<><span className="block font-medium">{VERIFIER_UNIT_LABELS[unit]}</span><span className="block text-muted-foreground tabular-nums">{hint}</span></>}
              trigger={
                // Taller than the bar and without gaps, so it is easy to hit.
                <motion.span layout transition={glide} style={{ flexGrow: weight }} data-bar={unit} onPointerEnter={() => setPointed(unit)}
                  className="basis-0 px-0.5 py-2 first:pl-0 last:pr-0">
                  <span className={cn("block h-3 overflow-hidden rounded-sm bg-border transition-opacity duration-150", pointed && pointed !== unit && "opacity-30")}>
                    <motion.span className={cn("block h-full origin-left", look[status].bar)} initial={{ scaleX: 0 }} animate={{ scaleX: fill }}
                      transition={{ duration: 0.25, delay: 0.15 + index * 0.04, ease: [0.22, 1, 0.36, 1] }} />
                  </span>
                </motion.span>
              } />
          ))}
        </div>
      </div>
      <ul role="list" className="grid grid-cols-1 gap-2 @sm:grid-cols-2 @2xl:grid-cols-3" onPointerLeave={() => setPointed(null)}>
        {items.map(({ unit, status, statusLabel, detail }, index) => {
          const { Icon, icon, text } = look[status];
          return (
            <motion.li key={unit} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...glide, delay: 0.1 + index * 0.04 }}
              onPointerEnter={(event) => { if (event.pointerType === "mouse") setPointed(unit); }}
              className="flex min-w-0 items-start gap-3 rounded-md bg-secondary/50 p-3">
              <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full", icon)}><Icon className="size-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-2 @sm:block">
                  <span className="block text-sm leading-5 font-medium">{VERIFIER_UNIT_LABELS[unit]}</span>
                  <span className={cn("block text-xs leading-4 font-medium", text)}>{statusLabel}</span>
                </span>
                {detail && <span className="block text-xs leading-4 text-muted-foreground tabular-nums">{detail}</span>}
              </span>
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}
