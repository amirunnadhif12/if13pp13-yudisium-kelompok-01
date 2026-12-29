"use client";

import { Dialog } from "@animate-ui/react/primitives/base-ui/dialog";
import { useReducedMotion } from "motion/react";
import { useRef, useState, type FormEvent } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { WorkspaceButton as Button, WorkspaceCombobox, WorkspaceField } from "@/components/dashboard/workspace-controls";
import { ADMIN_USER_ROLE_LABELS, type AdminUser } from "@/lib/admin-users";
import { VERIFIER_UNIT_LABELS, VERIFIER_UNITS, type UserRole, type VerifierUnit } from "@/lib/auth-types";
import { mapStudyProgramCodes, STUDY_PROGRAM_NAMES } from "@/lib/study-programs";

const units = VERIFIER_UNITS.map((value) => ({ value, label: VERIFIER_UNIT_LABELS[value] }));
const programs = Object.entries(STUDY_PROGRAM_NAMES).map(([value, label]) => ({ value, label }));
const roles = Object.entries(ADMIN_USER_ROLE_LABELS).map(([value, label]) => ({ value, label }));

export function AssignmentDialog({ user, returnFocus, onClose, onReload, onSaved }: {
  user: AdminUser;
  returnFocus: HTMLButtonElement | null;
  onClose: () => void;
  onReload: () => void;
  onSaved: () => void;
}) {
  const reduced = useReducedMotion();
  const [role, setRole] = useState<UserRole | "">(user.role);
  const [unit, setUnit] = useState<VerifierUnit | "">(user.verifierUnit ?? "");
  const [program, setProgram] = useState(user.verifierStudyProgramCode ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reloadRequired, setReloadRequired] = useState(false);
  const [outcome, close] = useState<"cancel" | "reload" | "save">();
  const cancel = useRef<HTMLButtonElement>(null);
  const needsUnit = role === "verifikator";
  const needsProgram = needsUnit && unit === "kaprodi";
  const canSave = role && (!needsUnit || unit) && (!needsProgram || program) && confirmed && !saving;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || reloadRequired) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          role,
          verifierUnit: needsUnit ? unit : null,
          studyProgramCode: needsProgram ? program : null,
          confirmed,
          expectedUpdatedAt: user.updatedAt,
        }),
      });
      if (response.ok) {
        close("save");
        return;
      }
      const body = await response.json().catch(() => null);
      setError(body?.error?.fields?.[0]?.message ?? body?.error?.message ?? "Penugasan gagal disimpan. Coba lagi.");
      setReloadRequired(response.status === 409 || response.status === 404);
    } catch {
      setError("Tidak dapat terhubung. Periksa koneksi lalu coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog.Root open={!outcome} onOpenChange={(open) => { if (!open && !saving) close("cancel"); }}
      onOpenChangeComplete={(open) => {
        if (open) return;
        if (outcome === "save") onSaved();
        else if (outcome === "reload") onReload();
        else onClose();
      }}>
      <Dialog.Portal>
        <Dialog.Backdrop transition={{ duration: reduced ? 0 : 0.16 }} className="fixed inset-0 z-40 bg-black/35" />
        <Dialog.Popup initialFocus={cancel} finalFocus={() => returnFocus} transition={{ duration: reduced ? 0 : 0.16 }}
          className="outline-none fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto [scrollbar-gutter:stable] rounded-lg border bg-popover shadow-overlay p-5 text-[length:var(--workspace-text)] text-foreground filter-none! transform-none!">
      <form onSubmit={save} className="grid gap-3">
        <header>
          <Dialog.Title className="text-[length:var(--workspace-section)] leading-6 font-semibold">Ubah Penugasan</Dialog.Title>
          <Dialog.Description className="mt-1 text-xs leading-[1.125rem] wrap-anywhere text-muted-foreground">{user.name} ({user.email})</Dialog.Description>
        </header>
        <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border px-3 py-2">
          <div className="min-w-0 wrap-anywhere">
            <dt className="text-muted-foreground">Akses saat ini</dt>
            <dd>{ADMIN_USER_ROLE_LABELS[user.role]}{user.verifierUnit && ` · ${VERIFIER_UNIT_LABELS[user.verifierUnit]}`}{user.verifierStudyProgramCode && ` · ${mapStudyProgramCodes([user.verifierStudyProgramCode])[0].name}`}</dd>
          </div>
          <div className="min-w-0 wrap-anywhere">
            <dt className="text-muted-foreground">Akses baru</dt>
            <dd>{role ? ADMIN_USER_ROLE_LABELS[role] : "Pilih peran"}{needsUnit && unit && ` · ${VERIFIER_UNIT_LABELS[unit]}`}{needsProgram && program && ` · ${mapStudyProgramCodes([program])[0].name}`}</dd>
          </div>
        </dl>
        <WorkspaceField htmlFor="assignment-role" label="Peran">
          <WorkspaceCombobox id="assignment-role" label="Pilih peran" options={roles} value={role} disabled={saving} icon="role"
            onChange={(next) => { setRole(next as UserRole | ""); setConfirmed(false); }} />
        </WorkspaceField>
        {needsUnit && <WorkspaceField htmlFor="assignment-unit" label="Unit Verifikator">
          <WorkspaceCombobox id="assignment-unit" label="Pilih unit" options={units} value={unit} disabled={saving} icon="unit"
            onChange={(next) => { setUnit(next as VerifierUnit | ""); setConfirmed(false); }} />
        </WorkspaceField>}
        {needsProgram && (
          <WorkspaceField htmlFor="assignment-program" label="Program Studi">
            <WorkspaceCombobox id="assignment-program" label="Pilih program studi" options={programs} value={program} disabled={saving}
              onChange={(next) => { setProgram(next); setConfirmed(false); }} />
          </WorkspaceField>
        )}
        <label className="flex min-h-(--workspace-control) cursor-pointer items-center gap-2">
          <input type="checkbox" className="control-focus size-4 shrink-0 accent-primary-fill" checked={confirmed} required disabled={saving}
            onChange={(event) => setConfirmed(event.target.checked)} />
          Saya sudah memastikan penugasan akun ini disetujui.
        </label>
        <p className="text-xs leading-4 text-muted-foreground">Pengguna perlu masuk kembali setelah penugasan disimpan.</p>
        {error && <DashboardAlert variant="error" role="alert">{error}</DashboardAlert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button ref={cancel} type="button" variant="outline" onClick={() => close("cancel")} disabled={saving}>Batal</Button>
          {reloadRequired ? (
            <Button type="button" onClick={() => close("reload")}>Muat ulang daftar</Button>
          ) : (
            <Button type="submit" pending={saving} disabled={!canSave}>
              {saving ? "Menyimpan…" : "Simpan penugasan"}
            </Button>
          )}
        </div>
      </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
