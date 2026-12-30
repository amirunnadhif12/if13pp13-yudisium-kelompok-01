"use client";

import { KeyRound, Mail, Smartphone } from "lucide-react";
import { Suspense, useState, type FormEvent } from "react";
import { DashboardAlert } from "@/components/dashboard/dashboard-alert";
import { AuthField, useInvalidFieldFocus } from "@/components/auth/auth-field";
import { useAuth } from "@/components/auth/auth-provider";
import { PasswordMeter } from "@/components/auth/password-meter";
import { AccountRequestError, useAccount } from "@/components/dashboard/account-settings-data";
import { WorkspaceButton } from "@/components/dashboard/workspace-controls";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ADMIN_USER_ROLE_LABELS } from "@/lib/admin-users";
import { VERIFIER_UNIT_LABELS } from "@/lib/auth-types";
import { newPasswordError, PASSWORD_MIN_LENGTH, passwordLength } from "@/lib/password-rules";
import { isStudyProgramCode, STUDY_PROGRAM_NAMES } from "@/lib/study-programs";
import { ComingSoonBadge, SettingsGroup, SettingsSection, SwitchRow } from "./settings-section";

function Identity() {
  const { user } = useAuth();
  const { account } = useAccount();
  if (!user) return null;
  const program = account?.studyProgramCode;
  const rows = [
    ["Nama", user.name],
    ["Peran", ADMIN_USER_ROLE_LABELS[user.role]],
    ...(user.verifierUnit ? [["Unit", VERIFIER_UNIT_LABELS[user.verifierUnit]]] : []),
    ...(user.role === "mahasiswa" ? [["NIM", account?.nim ?? "—"]] : []),
    ...(user.role === "mahasiswa" || user.verifierUnit === "kaprodi"
      ? [["Program Studi", program ? isStudyProgramCode(program) ? STUDY_PROGRAM_NAMES[program] : program : "—"]] : []),
  ];
  return (
    <SettingsGroup title="Identitas" description="Data resmi untuk proses yudisium. Tidak dapat diubah sendiri.">
      <dl className="divide-y rounded-lg border">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-4 px-4 py-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </SettingsGroup>
  );
}

type PasswordErrors = { current?: string; next?: string; confirm?: string };

function PasswordForm() {
  const { user } = useAuth();
  const { request } = useAccount();
  const notify = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { formRef, requestInvalidFocus } = useInvalidFieldFocus(errors);

  function reject(value: PasswordErrors) {
    requestInvalidFocus();
    setErrors(value);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFailure(null);
    const found: PasswordErrors = {
      current: current ? undefined : "Masukkan kata sandi saat ini.",
      next: newPasswordError(next) ?? (next === current ? "Kata sandi baru harus berbeda dari kata sandi saat ini." : undefined),
      confirm: confirm === next ? undefined : "Konfirmasi tidak sama dengan kata sandi baru.",
    };
    if (found.current || found.next || found.confirm) return reject(found);
    setErrors({});
    setPending(true);
    try {
      await request("/password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, password: next }),
      });
      setCurrent(""); setNext(""); setConfirm("");
      notify({ variant: "success", title: "Kata sandi diperbarui. Perangkat lain sudah dikeluarkan." });
    } catch (error) {
      const known = error instanceof AccountRequestError ? error : null;
      const field = known?.fields.find((item) => item.field === "password");
      if (known?.code === "REAUTHENTICATION_FAILED") reject({ current: "Kata sandi saat ini tidak sesuai." });
      else if (field) reject({ next: field.message });
      else setFailure(known?.message ?? "Kata sandi belum tersimpan. Coba lagi.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
      {failure && <DashboardAlert variant="error">{failure}</DashboardAlert>}
      <input type="email" name="email" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
      <AuthField id="settings-current-password" name="current-password" label="Kata sandi saat ini" type="password" autoComplete="current-password"
        value={current} disabled={pending} error={errors.current}
        onChange={(event) => { setCurrent(event.currentTarget.value); setErrors({ ...errors, current: undefined }); }} />
      <AuthField id="settings-new-password" name="new-password" label="Kata sandi baru" type="password" autoComplete="new-password"
        value={next} disabled={pending} error={errors.next}
        // The meter loads on demand. Without its own boundary the whole page suspends and typed characters are lost.
        feedback={next ? (
          <Suspense>
            <PasswordMeter password={next} name={user?.name} email={user?.email} tooShort={passwordLength(next) < PASSWORD_MIN_LENGTH} />
          </Suspense>
        ) : undefined}
        onChange={(event) => { setNext(event.currentTarget.value); setErrors({ ...errors, next: undefined }); }} />
      <AuthField id="settings-confirm-password" name="confirm-password" label="Ulangi kata sandi baru" type="password" autoComplete="new-password"
        value={confirm} disabled={pending} error={errors.confirm}
        onChange={(event) => { setConfirm(event.currentTarget.value); setErrors({ ...errors, confirm: undefined }); }} />
      <WorkspaceButton type="submit" pending={pending} className="justify-self-start px-4">Ganti kata sandi</WorkspaceButton>
    </form>
  );
}

function PasswordSetting() {
  const { googleLinkStatus, googleLinkCheck, retryGoogleLinkCheck } = useAuth();
  return (
    <SettingsGroup title="Kata Sandi" description={`Minimal ${PASSWORD_MIN_LENGTH} karakter. Setelah diganti, perangkat lain harus masuk ulang.`}>
      {googleLinkCheck === "loading" ? <Skeleton className="h-48" />
        : !googleLinkStatus ? (
          <div className="grid gap-3">
            <DashboardAlert variant="error">Status kata sandi belum dapat diperiksa.</DashboardAlert>
            <WorkspaceButton variant="outline" className="justify-self-start" onClick={retryGoogleLinkCheck}>Coba lagi</WorkspaceButton>
          </div>
        ) : googleLinkStatus.hasLocalPassword ? <PasswordForm />
          : <DashboardAlert variant="info">Akun ini masuk dengan Google dan tidak memiliki kata sandi SIYudisium.</DashboardAlert>}
    </SettingsGroup>
  );
}

const factors = [
  { Icon: Smartphone, label: "Aplikasi autentikator", description: "Kode enam digit dari aplikasi di ponsel." },
  { Icon: Mail, label: "Kode lewat email", description: "Kode dikirim ke email akun saat masuk." },
  { Icon: KeyRound, label: "Kode cadangan", description: "Kode sekali pakai bila ponsel tidak tersedia." },
];

/** Preview only: there is no two-factor backend yet, so every control stays disabled. */
function TwoFactorPreview() {
  return (
    <SettingsGroup title="Verifikasi Dua Langkah (2FA)" description="Lapisan tambahan setelah kata sandi. Fitur ini belum dapat diaktifkan." badge={<ComingSoonBadge />}>
      <SwitchRow label="Aktifkan 2FA" description="Minta kode setiap kali masuk dari perangkat baru." checked={false} disabled />
      <ul className="divide-y rounded-lg border">
        {factors.map(({ Icon, label, description }) => (
          <li key={label} className="flex items-center gap-3 px-4 py-3">
            <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1"><p className="font-medium text-muted-foreground">{label}</p><p className="text-muted-foreground">{description}</p></div>
            <WorkspaceButton variant="outline" small disabled aria-label={`Atur ${label.toLowerCase()}`}>Atur</WorkspaceButton>
          </li>
        ))}
      </ul>
    </SettingsGroup>
  );
}

export function AccountSection() {
  return (
    <SettingsSection title="Akun" description="Identitas dan keamanan akun Anda.">
      <Identity />
      <PasswordSetting />
      <TwoFactorPreview />
    </SettingsSection>
  );
}
