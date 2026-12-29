"use client";

import { Check, FileUp } from "lucide-react";
import { motion } from "motion/react";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import type { StudentFileState } from "@/lib/student-home";
import { cn } from "@/lib/utils";
import { WorkspaceLink } from "./workspace-controls";

const SHOWN = 6;

/** What is still missing comes first, so the student can prepare it before opening the form. */
export function FileChecklist({ files, href, className }: { files: StudentFileState[]; href: string; className?: string }) {
  return (
    <section aria-labelledby="daftar-berkas" className={cn("space-y-4 rounded-xl border bg-surface p-4 shadow-card sm:p-6", className)}>
      <h2 id="daftar-berkas" className="text-[length:var(--workspace-section)] leading-6 font-semibold">Daftar Berkas</h2>
      <ul role="list" className="space-y-1">
        {files.slice(0, SHOWN).map(({ key, unit, name, stored }, index) => (
          <motion.li key={key} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", visualDuration: 0.25, bounce: 0.15, delay: 0.1 + index * 0.04 }}
            className="flex min-h-12 items-center gap-3">
            <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full",
              stored ? "mark-approved" : "border border-dashed border-input text-muted-foreground")}>
              {stored ? <Check className="size-4" /> : <FileUp className="size-4" />}
            </span>
            <span className="min-w-0 flex-1 wrap-anywhere">
              <span className="block text-sm leading-5 font-medium">{name}</span>
              <span className="block text-xs leading-4 text-muted-foreground">{VERIFIER_UNIT_LABELS[unit]}</span>
            </span>
            <span className={cn("shrink-0 text-xs leading-4 font-medium", stored ? "text-verified-text" : "text-muted-foreground")}>{stored ? "Tersimpan" : "Belum Diunggah"}</span>
          </motion.li>
        ))}
      </ul>
      {files.length > SHOWN && <WorkspaceLink href={href} aria-label="Lihat lainnya di Pengajuan">Lihat lainnya</WorkspaceLink>}
    </section>
  );
}
