"use client";

import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog";
import { Plus } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useRef, useState, type FormEvent } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { WorkspaceButton, WorkspaceCombobox, WorkspaceField } from "@/components/dashboard/workspace-controls";
import { Input } from "@/components/ui/input";
import { ADMIN_USER_ROLE_LABELS } from "@/lib/admin-users";
import { VERIFIER_UNITS, VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { newPasswordError, PASSWORD_MIN_LENGTH } from "@/lib/password-rules";
import { STUDY_PROGRAM_NAMES } from "@/lib/study-programs";

const roles = Object.entries(ADMIN_USER_ROLE_LABELS).map(([value, label]) => ({ value, label }));
const units = VERIFIER_UNITS.map((value) => ({ value, label: VERIFIER_UNIT_LABELS[value] }));
const programs = Object.entries(STUDY_PROGRAM_NAMES).map(([value, label]) => ({ value, label }));
const inputClass = "min-h-(--workspace-control) bg-control-surface py-1 md:text-[length:var(--workspace-text)]";

export function CreateAccountDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [popupContainer, setPopupContainer] = useState<HTMLDivElement | null>(null);
  const created = useRef(false);
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : 0.16 };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
      <Dialog.Trigger asChild>
        <WorkspaceButton
          aria-label="Tambahkan akun"
          className="shrink-0 max-[479px]:size-11 max-[479px]:px-0 max-[479px]:[&_svg]:size-4"
        >
          <Plus aria-hidden />
          <span className="max-[479px]:sr-only">Tambahkan akun</span>
        </WorkspaceButton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay transition={transition} exitTransition={transition} className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content transition={transition} exitTransition={transition}
          onEscapeKeyDown={(event) => {
            if (popupContainer?.querySelector('[role="listbox"]')) event.preventDefault();
          }}
          onCloseAutoFocus={() => {
            if (!created.current) return;
            created.current = false;
            onCreated();
          }}
          className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-popover shadow-overlay text-foreground filter-none! transform-none!">
          <CreateAccountForm saving={saving} setSaving={setSaving} popupContainer={popupContainer} onSaved={() => {
            created.current = true;
            setOpen(false);
          }} />
          <div ref={setPopupContainer} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function CreateAccountForm({ saving, setSaving, popupContainer, onSaved }: {
  saving: boolean;
  setSaving: (value: boolean) => void;
  popupContainer: HTMLDivElement | null;
  onSaved: () => void;
}) {
  const [role, setRole] = useState("mahasiswa");
  const [unit, setUnit] = useState("");
  const [program, setProgram] = useState("");
  const [error, setError] = useState("");
  const needsUnit = role === "verifikator";
  const needsProgram = needsUnit && unit === "kaprodi";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    const passwordError = newPasswordError(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/users/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"), email: data.get("email"), password, role,
          verifierUnit: needsUnit ? unit : null, studyProgramCode: needsProgram ? program : null,
        }),
      });
      if (response.ok) {
        onSaved();
        return;
      }
      const body = await response.json().catch(() => null);
      setError(body?.error?.fields?.[0]?.message ?? body?.error?.message ?? "Akun belum bisa ditambahkan. Coba lagi.");
    } catch {
      setError("Periksa koneksi Anda lalu coba lagi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto [scrollbar-gutter:stable] p-5">
      <header>
        <Dialog.Title className="text-[length:var(--workspace-section)] leading-6 font-semibold">Tambahkan Akun</Dialog.Title>
        <Dialog.Description className="mt-1 text-[length:var(--workspace-text)] leading-5 text-muted-foreground">
          Pengguna perlu memverifikasi email saat pertama kali masuk.
        </Dialog.Description>
      </header>
      <WorkspaceField htmlFor="new-account-name" label="Nama lengkap">
        <Input className={inputClass} id="new-account-name" name="name" autoComplete="off" maxLength={120} required disabled={saving} />
      </WorkspaceField>
      <WorkspaceField htmlFor="new-account-email" label="Email">
        <Input className={inputClass} id="new-account-email" name="email" type="email" autoComplete="off" maxLength={254} required disabled={saving} />
      </WorkspaceField>
      <WorkspaceField htmlFor="new-account-password" label="Kata sandi awal">
        <Input className={inputClass} id="new-account-password" name="password" type="password" autoComplete="new-password"
          minLength={PASSWORD_MIN_LENGTH} required disabled={saving} aria-describedby="new-account-password-hint" />
        <p id="new-account-password-hint" className="text-xs text-muted-foreground">Minimal {PASSWORD_MIN_LENGTH} karakter.</p>
      </WorkspaceField>
      <WorkspaceField htmlFor="new-account-role" label="Peran">
        <WorkspaceCombobox id="new-account-role" label="Pilih peran" options={roles} value={role} icon="role"
          disabled={saving} portalContainer={popupContainer} onChange={(value) => { setRole(value); setUnit(""); setProgram(""); }} />
      </WorkspaceField>
      {needsUnit && <WorkspaceField htmlFor="new-account-unit" label="Unit">
        <WorkspaceCombobox id="new-account-unit" label="Pilih unit" options={units} value={unit} icon="unit"
          disabled={saving} portalContainer={popupContainer} onChange={(value) => { setUnit(value); setProgram(""); }} />
      </WorkspaceField>}
      {needsProgram && <WorkspaceField htmlFor="new-account-program" label="Program Studi">
        <WorkspaceCombobox id="new-account-program" label="Pilih program studi" options={programs} value={program}
          disabled={saving} portalContainer={popupContainer} onChange={setProgram} />
      </WorkspaceField>}
      {error && <DashboardAlert variant="error" role="alert">{error}</DashboardAlert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Dialog.Close asChild><WorkspaceButton variant="outline" disabled={saving}>Batal</WorkspaceButton></Dialog.Close>
        <WorkspaceButton type="submit" pending={saving} disabled={!role || (needsUnit && !unit) || (needsProgram && !program)}>
          {saving ? "Menyimpan…" : "Tambahkan akun"}
        </WorkspaceButton>
      </div>
    </form>
  );
}
