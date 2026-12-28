"use client";

import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog";
import { useReducedMotion } from "motion/react";
import { useRef, useState, type FormEvent } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { WorkspaceButton as Button } from "@/components/dashboard/workspace-controls";
import { Textarea } from "@/components/ui/textarea";
import type { AdminAccountAction, AdminUser } from "@/lib/admin-users";

const copy = {
  delete: { title: "Hapus akun secara permanen?", action: "Hapus akun", description: "Akun, profil, dan kredensial akan dihapus. Riwayat tindakan Admin tetap tersimpan. Penghapusan ini tidak dapat dibatalkan." },
  freeze: { title: "Nonaktifkan akses akun?", action: "Nonaktifkan akses", description: "Semua sesi akan ditutup. Akun ini tidak bisa masuk lewat kata sandi maupun Google hingga diaktifkan kembali." },
  unfreeze: { title: "Aktifkan kembali akses akun?", action: "Aktifkan kembali", description: "Pengguna dapat masuk kembali dengan metode yang sudah terdaftar." },
} satisfies Record<AdminAccountAction, { title: string; action: string; description: string }>;

export function AccountConfirmation({ user, action, isSelf, returnFocus, onClose, onCompleted, onReload }: {
  user: AdminUser;
  action: AdminAccountAction;
  isSelf: boolean;
  returnFocus: HTMLButtonElement | null;
  onClose: () => void;
  onCompleted: () => void;
  onReload: () => void;
}) {
  const description = copy[action];
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.16 };
  const [open, setOpen] = useState(true);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const closedBy = useRef<"saved" | "reload" | "cancel">("cancel");
  const cancel = useRef<HTMLButtonElement>(null);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || stale || (action === "freeze" && !reason.trim())) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, action, reason: reason.trim() || undefined, confirmed: true, expectedUpdatedAt: user.updatedAt }),
      });
      if (response.ok) {
        closedBy.current = "saved";
        setOpen(false);
        return;
      }
      const body = await response.json().catch(() => null);
      setError(body?.error?.fields?.[0]?.message ?? body?.error?.message ?? "Tindakan gagal. Coba lagi.");
      setStale(response.status === 404 || response.status === 409);
    } catch {
      setError("Tidak dapat terhubung. Periksa koneksi lalu coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(value: boolean) => { if (!saving) setOpen(value); }}>
      <Dialog.Portal>
        <Dialog.Overlay transition={transition} exitTransition={transition} className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content transition={transition} exitTransition={transition}
          onOpenAutoFocus={(event: Event) => { event.preventDefault(); cancel.current?.focus(); }}
          onCloseAutoFocus={(event: Event) => {
            event.preventDefault();
            returnFocus?.focus();
            if (closedBy.current === "saved") onCompleted();
            else if (closedBy.current === "reload") onReload();
            else onClose();
          }}
          className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto [scrollbar-gutter:stable] rounded-lg border bg-popover shadow-overlay p-5 text-foreground filter-none! transform-none!">
          <form onSubmit={confirm} className="grid gap-4">
            <header>
              <Dialog.Title className="text-[length:var(--workspace-section)] leading-6 font-semibold">{description.title}</Dialog.Title>
              <Dialog.Description className="mt-2 text-sm leading-5 text-muted-foreground">{description.description}</Dialog.Description>
            </header>
            <div className="rounded-md bg-secondary px-3 py-2 text-sm wrap-anywhere">
              <p className="font-medium">{user.name}</p>
              <p className="text-muted-foreground">{user.email}</p>
            </div>
            {isSelf && <p className="text-sm text-revision-text">Ini akun yang sedang Anda gunakan. Sesi Anda akan berakhir.</p>}
            {action === "freeze" && <label className="grid gap-1 text-sm font-medium">
              Alasan penonaktifan
              <Textarea className="bg-selection-surface dark:bg-selection-surface disabled:bg-selection-surface dark:disabled:bg-selection-surface"
                value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} disabled={saving} required />
            </label>}
            {error && <DashboardAlert variant="error" role="alert">{error}</DashboardAlert>}
            <div className="flex flex-wrap justify-end gap-2">
              <Dialog.Close asChild><Button ref={cancel} variant="outline" disabled={saving}>Batal</Button></Dialog.Close>
              {stale ? <Button type="button" onClick={() => { closedBy.current = "reload"; setOpen(false); }}>Muat ulang daftar</Button> : (
                <Button type="submit" pending={saving} disabled={(action === "freeze" && !reason.trim())}>{saving ? "Memproses…" : description.action}</Button>
              )}
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
