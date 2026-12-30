"use client";

import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { CircleCheck } from "@/components/animate-ui/icons/circle-check";
import { CircleX } from "@/components/animate-ui/icons/circle-x";
import { Badge } from "@/components/ui/badge";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import type { StudentRejection } from "@/lib/student-home";
import { revisionUnitId, STUDENT_REVISION_PATH } from "@/lib/student-paths";
import { cn } from "@/lib/utils";
import { followSpotlight } from "./micro-motion";
import { WorkspaceLink } from "./workspace-controls";

const SHOWN = 3;
const rowSpring = { type: "spring", visualDuration: 0.25, bounce: 0.2 } as const;

/** Why each file was rejected. A row opens the same unit in Perbaikan, where the full reason, the upload, and the rest of the list are. */
export function RejectionReasons({ applicationId, canRevise, items, className }: {
  applicationId: string;
  canRevise: boolean;
  items: StudentRejection[];
  className?: string;
}) {
  return (
    <section aria-labelledby="alasan-penolakan" className={cn("space-y-4 rounded-xl border bg-surface p-4 shadow-card sm:p-6", className)}>
      <h2 id="alasan-penolakan" className="text-[length:var(--workspace-section)] leading-6 font-semibold">Alasan Penolakan</h2>
      <ul role="list" id="daftar-alasan" className="space-y-2" onPointerMove={followSpotlight}>
        {items.slice(0, SHOWN).map(({ key, unit, requirementName, reason, ready }, index) => {
          const Icon = ready ? CircleCheck : CircleX;
          const label = VERIFIER_UNIT_LABELS[unit];
          return (
            <motion.li key={key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
              transition={{ ...rowSpring, delay: index * 0.04 }}>
              <Link href={`${STUDENT_REVISION_PATH}#${revisionUnitId(applicationId, unit)}`} data-spotlight=""
                className="group/reason flex min-h-11 items-start gap-3 rounded-md bg-secondary/50 p-3 outline-none focus-visible:ring-2 focus-visible:ring-control-focus focus-visible:ring-inset sm:p-4">
                <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full",
                  ready ? "mark-approved" : "mark-rejected")}>
                  <Icon key={String(ready)} size={16} animate />
                </span>
                <span className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-sm leading-5 font-medium">{requirementName ?? `Catatan ${label}`}</span>
                    {canRevise && (
                      <Badge variant="outline" className={cn("h-auto rounded-sm px-2 py-1 text-xs leading-4",
                        ready ? "border-verified-text/20 bg-verified-surface text-verified-text" : "border-rejected-text/20 bg-rejected-surface text-rejected-text")}>
                        {ready ? "Siap Dikirim" : requirementName ? "Perlu Diganti" : "Perlu Dikirim Ulang"}
                      </Badge>
                    )}
                  </span>
                  {requirementName && <span className="block text-xs leading-4 text-muted-foreground">{label}</span>}
                  <span className="line-clamp-3 text-sm leading-5 whitespace-pre-wrap">{reason ?? "Unit ini tidak menuliskan alasan."}</span>
                </span>
                <ArrowRight aria-hidden className="h-5 w-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-safe:group-hover/reason:translate-x-1" />
              </Link>
            </motion.li>
          );
        })}
      </ul>
      {items.length > SHOWN && <WorkspaceLink href={STUDENT_REVISION_PATH} aria-label="Lihat lainnya di Perbaikan Berkas">Lihat lainnya</WorkspaceLink>}
    </section>
  );
}
