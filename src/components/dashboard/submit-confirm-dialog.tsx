"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { WorkspaceButton as Button } from "@/components/dashboard/workspace-controls";

/** Last check before files go to the verifiers. Cannot be closed while sending. */
export function SubmitConfirmDialog({ open, pending, title, description, closeLabel, children, onOpenChange, onConfirm }: {
  open: boolean;
  pending: boolean;
  title: string;
  description: string;
  closeLabel: string;
  children: ReactNode;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const reduced = useReducedMotion();
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next); }}>
      <Dialog.Portal>
        <Dialog.Backdrop transition={{ duration: reduced ? 0 : 0.15 }} className="fixed inset-0 z-40 bg-black/35" />
        <Dialog.Popup
          transition={{ duration: reduced ? 0 : 0.17, ease: "easeOut" }}
          className="outline-none fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-lg border bg-popover shadow-overlay p-5 text-foreground filter-none! transform-none!"
        >
          <header className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Dialog.Title className="text-[length:var(--workspace-section)] leading-6 font-semibold">{title}</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-muted-foreground">{description}</Dialog.Description>
            </div>
            <Dialog.Close render={<Button variant="ghost" small disabled={pending} aria-label={closeLabel}><X /></Button>} />
          </header>
          <div className="space-y-2 rounded-md border bg-surface p-3 text-sm leading-5">{children}</div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Periksa Ulang</Button>
            <Button pending={pending} onClick={onConfirm}>Ya, Kirim Sekarang</Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
