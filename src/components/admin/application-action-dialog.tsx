"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { WorkspaceButton as Button } from "@/components/dashboard/workspace-controls";

export const UNCERTAIN_RESULT = "Hasilnya belum bisa dipastikan. Tekan lagi untuk memeriksa.";
export const CHANGED_APPLICATION = "Pengajuan berubah sejak dibuka. Periksa kondisi terbaru, lalu tekan lagi.";

export type ActionResponse<T> =
  | { status: "done"; data: T }
  | { status: "access-lost" }
  | { status: "failed"; code?: string; message: string };

/** A lost answer or a server error says nothing about what was saved, so the message does not call it a failure. */
export async function postApplicationAction<T>(path: "stop" | "reactivate", input: object): Promise<ActionResponse<T>> {
  try {
    const response = await fetch(`/api/admin/applications/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (response.status === 401 || response.status === 403) return { status: "access-lost" };
    const body = await response.json().catch(() => null);
    if (response.ok && body?.data) return { status: "done", data: body.data as T };
    const error = response.status < 500 ? body?.error : undefined;
    return { status: "failed", code: error?.code, message: error?.fields?.[0]?.message ?? error?.message ?? UNCERTAIN_RESULT };
  } catch {
    return { status: "failed", message: UNCERTAIN_RESULT };
  }
}

/**
 * Asks before an Admin action on applications. It can lie on top of another dialog and cannot be closed while saving.
 * `onSubmit` returns the message to show (empty when it is already shown next to a field), or nothing when the dialog is finished.
 */
export function ApplicationActionDialog({ title, description, cancelLabel, submitLabel, pendingLabel, children, returnFocus, onSubmit, onClose }: {
  title: string;
  description: ReactNode;
  cancelLabel: string;
  submitLabel: string;
  pendingLabel: string;
  children?: ReactNode;
  returnFocus: () => HTMLElement | null;
  onSubmit: () => Promise<string | void> | string | void;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const popup = useRef<HTMLDivElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const [open, setOpen] = useState(true);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  // The button was disabled while saving, which drops the focus out of the dialog.
  useEffect(() => {
    if (message && !pending) submitButton.current?.focus();
  }, [message, pending]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (busy.current || !open) return;
    busy.current = true;
    setMessage("");
    setPending(true);
    try {
      const problem = await onSubmit();
      if (problem === undefined) setOpen(false);
      else setMessage(problem);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => { if (!busy.current) setOpen(next); }}
      onOpenChangeComplete={(visible) => { if (!visible) onClose(); }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop forceRender transition={{ duration: reduced ? 0 : 0.15 }} className="fixed inset-0 z-60 bg-black/35" />
        <Dialog.Popup
          ref={popup}
          initialFocus={popup}
          finalFocus={returnFocus}
          transition={{ duration: reduced ? 0 : 0.17, ease: "easeOut" }}
          className="outline-none fixed top-1/2 left-1/2 z-60 flex max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border bg-popover shadow-overlay text-foreground filter-none! transform-none!"
        >
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-col">
            <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
              <header>
                <Dialog.Title className="text-(length:--workspace-section) leading-6 font-semibold wrap-anywhere">{title}</Dialog.Title>
                <Dialog.Description className="mt-1 text-sm leading-5 wrap-anywhere text-muted-foreground">{description}</Dialog.Description>
              </header>
              {children && <fieldset disabled={pending} className="min-w-0 space-y-4">{children}</fieldset>}
            </div>
            <div className="shrink-0 space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
              {message && <DashboardAlert variant="error" role="alert">{message}</DashboardAlert>}
              <div className="flex flex-wrap justify-end gap-2 max-sm:*:min-h-11 max-sm:*:flex-auto max-sm:*:whitespace-nowrap">
                <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>{cancelLabel}</Button>
                <Button ref={submitButton} type="submit" pending={pending}>{pending ? pendingLabel : submitLabel}</Button>
              </div>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
