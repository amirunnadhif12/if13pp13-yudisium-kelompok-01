"use client";

import { Undo2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import type { StudentDraftDocument } from "@/lib/student-applications";
import { WorkspaceButton } from "./workspace-controls";

/** Also shown as a countdown, so keep it a whole number of seconds. */
export const UNDO_MS = 10_000;

/** A file on its way out. `until` is when the server is told to delete it. */
export interface PendingRemoval { draft: StudentDraftDocument; until: number }

const secondsUntil = (until: number) => Math.max(0, Math.ceil((until - Date.now()) / 1000));

/** Says that a file is about to be deleted, how many seconds are left, and offers the way back. It replaces a confirmation dialog. */
export function UndoRemoval({ removal: { draft, until }, disabled, onUndo }: {
  removal: PendingRemoval;
  disabled: boolean;
  onUndo: () => void;
}) {
  const reduced = useReducedMotion();
  const [seconds, setSeconds] = useState(() => secondsUntil(until));
  useEffect(() => {
    const timer = setInterval(() => setSeconds(secondsUntil(until)), 200);
    return () => clearInterval(timer);
  }, [until]);

  return (
    <span data-undo={seconds} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 sm:ml-auto">
      <span className="flex min-w-0 items-center gap-2">
        <span aria-hidden className="relative grid size-8 shrink-0 place-items-center text-xs font-semibold tabular-nums">
          <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth={2.5} className="absolute inset-0 -rotate-90">
            <circle cx="16" cy="16" r="14" className="text-border" />
            <motion.circle cx="16" cy="16" r="14" className="text-callout-warning" initial={{ pathLength: seconds * 1000 / UNDO_MS }}
              animate={{ pathLength: reduced ? seconds * 1000 / UNDO_MS : 0 }} transition={reduced ? { duration: 0 } : { duration: seconds, ease: "linear" }} />
          </svg>
          {seconds}
        </span>
        {/* Announced once. The number is not, because it changes every second. */}
        <span role="status" className="min-w-0 text-sm wrap-anywhere">
          {seconds > 0 ? <>{draft.fileName} akan dihapus<span className="sr-only"> dalam {UNDO_MS / 1000} detik</span></> : `Menghapus ${draft.fileName}…`}
        </span>
      </span>
      {/* The delete button has just gone, so keyboard focus moves to its opposite. */}
      <WorkspaceButton small variant="outline" autoFocus disabled={disabled || seconds === 0} aria-label={`Urungkan penghapusan ${draft.fileName}`} onClick={onUndo}>
        <Undo2 aria-hidden />Urungkan
      </WorkspaceButton>
    </span>
  );
}
