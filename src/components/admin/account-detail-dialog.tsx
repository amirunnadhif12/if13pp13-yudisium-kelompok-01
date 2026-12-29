"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useState, type RefObject } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { WorkspaceButton as Button } from "@/components/dashboard/workspace-controls";
import { Skeleton } from "@/components/ui/skeleton";
import { ADMIN_USER_ROLE_LABELS, type AdminUserDetail, type AdminUserListItem } from "@/lib/admin-users";
import { VERIFIER_UNIT_LABELS, type UserRole, type VerifierUnit } from "@/lib/auth-types";
import { mapStudyProgramCodes } from "@/lib/study-programs";

const historyTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
});

function accessLabel(role: UserRole, unit: VerifierUnit | null, code: string | null) {
  return [ADMIN_USER_ROLE_LABELS[role], unit && VERIFIER_UNIT_LABELS[unit], code && mapStudyProgramCodes([code])[0].name].filter(Boolean).join(" · ");
}

export type DetailCache = Map<string, { data: AdminUserDetail; updatedAt: string; expiresAt: number }>;

export function AccountDetailDialog({ user, cache, returnFocus, onClose, onAccessLost }: {
  user: AdminUserListItem;
  cache: RefObject<DetailCache>;
  returnFocus: HTMLButtonElement | null;
  onClose: () => void;
  onAccessLost: () => Promise<void>;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ data: AdminUserDetail } | { error: string; hideSnapshot?: boolean }>();

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    const query = new URLSearchParams({ userId: user.id });
    async function load() {
      if (abort.signal.aborted) return;
      const entries = cache.current;
      const now = Date.now();
      for (const [id, entry] of entries) if (entry.expiresAt <= now) entries.delete(id);
      const cached = entries.get(user.id);
      if (cached?.updatedAt === user.updatedAt) {
        setResult({ data: cached.data });
        return;
      }
      try {
        const response = await fetch(`/api/admin/users/detail?${query}`, { signal: abort.signal, cache: "no-store" });
        const body = await response.json().catch(() => null);
        if (abort.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          entries.clear();
          setResult({ error: "Akses ke detail akun berakhir.", hideSnapshot: true });
          void onAccessLost();
          return;
        }
        if (!response.ok || !body?.data) {
          if (response.status === 404) entries.delete(user.id);
          setResult({ error: body?.error?.message ?? "Riwayat akses gagal dimuat.", hideSnapshot: response.status === 404 });
          return;
        }
        const data = body.data as AdminUserDetail;
        entries.delete(user.id);
        entries.set(user.id, { data, updatedAt: data.updatedAt, expiresAt: Date.now() + 20_000 });
        if (entries.size > 30) {
          const oldest = entries.keys().next().value;
          if (oldest !== undefined) entries.delete(oldest);
        }
        setResult({ data });
      } catch {
        if (!abort.signal.aborted) setResult({ error: "Riwayat akses gagal dimuat. Periksa koneksi Anda." });
      }
    }
    queueMicrotask(() => void load());
    return () => abort.abort();
  }, [attempt, cache, onAccessLost, open, user.id, user.updatedAt]);

  const detail = result && "data" in result ? result.data : undefined;
  const error = result && "error" in result ? result : undefined;
  const account = detail ?? user;
  const values = [
    ["Peran", ADMIN_USER_ROLE_LABELS[account.role]],
    ["Unit", account.verifierUnit ? VERIFIER_UNIT_LABELS[account.verifierUnit] : "Tidak ada"],
    ["Verifikasi email", account.emailVerified ? "Terverifikasi" : "Belum terverifikasi"],
    ["Akses akun", account.frozen ? "Dinonaktifkan" : "Aktif"],
    ["Profil akademik", account.profileComplete === null ? "Tidak berlaku" : account.profileComplete ? "Lengkap" : "Belum lengkap"],
    ...(account.verifierStudyProgramCode ? [["Program Studi Kaprodi", mapStudyProgramCodes([account.verifierStudyProgramCode])[0].name]] : []),
    ["Akun tertaut", user.linkedProviders.map((provider) => provider === "google" ? "Google" : "Email dan kata sandi").join(", ") || "Tidak ada"],
    ["Terakhir masuk", user.lastSignInAt ? historyTime.format(new Date(user.lastSignInAt)) + " WIB" : "Belum pernah"],
    ["Dibuat", historyTime.format(new Date(user.createdAt)) + " WIB"],
  ];

  return (
    <Dialog.Root open={open} onOpenChange={setOpen} onOpenChangeComplete={(visible) => { if (!visible) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop transition={{ duration: reduced ? 0 : 0.15 }} className="fixed inset-0 z-40 bg-black/35" />
        <Dialog.Popup finalFocus={() => returnFocus} transition={{ duration: reduced ? 0 : 0.17, ease: "easeOut" }}
          className="outline-none fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto [scrollbar-gutter:stable] rounded-lg border bg-popover shadow-overlay p-5 text-foreground filter-none! transform-none!">
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Dialog.Title className="text-(length:--workspace-section) leading-6 font-semibold">Detail Akun</Dialog.Title>
              <Dialog.Description className="mt-1 wrap-anywhere text-sm text-muted-foreground">
                {error?.hideSnapshot ? "Informasi akun tidak tersedia." : account.name}
              </Dialog.Description>
            </div>
            <Dialog.Close render={<Button variant="ghost" aria-label="Tutup detail akun"><X /></Button>} />
          </header>
          {error?.hideSnapshot ? <DashboardAlert variant="error" role="alert">{error.error}</DashboardAlert> : <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-(length:--workspace-text)">
              <div className="col-span-2"><dt className="text-xs text-muted-foreground">Email</dt><dd className="wrap-anywhere">{account.email}</dd></div>
              {values.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="wrap-anywhere">{value}</dd></div>)}
            </dl>
            <section className="border-t pt-4" aria-labelledby="account-access-history" aria-busy={!result}>
              <h3 id="account-access-history" className="text-sm font-semibold">Riwayat Perubahan Akses</h3>
              <div className="mt-2 h-36">
                {!result && <div className="grid gap-3">
                  <span className="sr-only" role="status">Memuat riwayat akses…</span>
                  {[0, 1].map((row) => <div key={row} className="grid gap-2 py-2">
                    <div className="flex justify-between gap-3"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-4 w-1/4" /></div>
                    <Skeleton className="h-4 w-3/5" />
                  </div>)}
                </div>}
                {error && <div className="mt-2 space-y-2">
                  <DashboardAlert variant="error" role="alert">{error.error}</DashboardAlert>
                  <Button variant="outline" onClick={() => { setResult(undefined); setAttempt((value) => value + 1); }}>Coba lagi</Button>
                </div>}
                {detail && (detail.accessChanges.length === 0 ? <p className="mt-2 text-(length:--workspace-text) text-muted-foreground">Belum ada perubahan akses yang tercatat.</p> : (
                  <ol tabIndex={0} aria-labelledby="account-access-history"
                    className="control-focus h-full divide-y overflow-y-auto [scrollbar-gutter:stable] rounded-sm pr-1 text-(length:--workspace-text)">
                    {detail.accessChanges.map((change) => <li key={change.id} className="space-y-1 py-3 wrap-anywhere">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <span className="font-medium">{change.actorName}</span>
                        <time className="text-xs text-muted-foreground" dateTime={change.createdAt}>{historyTime.format(new Date(change.createdAt))} WIB</time>
                      </div>
                      {change.action === "assignment" ? <>
                        <p className="text-muted-foreground">Sebelum: {accessLabel(change.previousRole, change.previousUnit, change.previousStudyProgramCode)}</p>
                        <p>Sesudah: {accessLabel(change.nextRole, change.nextUnit, change.nextStudyProgramCode)}</p>
                      </> : <>
                        <p>{change.action === "freeze" ? "Menonaktifkan akses" : change.action === "unfreeze" ? "Mengaktifkan kembali akses" : "Menghapus akun"}</p>
                        {change.reason && <p className="text-muted-foreground">Alasan: {change.reason}</p>}
                      </>}
                    </li>)}
                  </ol>
                ))}
              </div>
            </section>
          </>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
