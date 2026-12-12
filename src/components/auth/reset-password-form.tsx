"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { AuthSubmitButton, AuthSwitchLink } from "@/components/auth/auth-actions";
import { AuthAlert } from "@/components/auth/auth-alert";
import { AuthField, useInvalidFieldFocus } from "@/components/auth/auth-field";
import { PasswordMeter } from "@/components/auth/password-meter";
import { buttonVariants } from "@/components/ui/button";
import { newPasswordError, PASSWORD_MIN_LENGTH, PASSWORD_TOO_SHORT_ERROR } from "@/lib/password-rules";

function subscribeToLink(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function getToken() {
  return new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
}

export function ResetPasswordForm() {
  const token = useSyncExternalStore(subscribeToLink, getToken, () => null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirmation?: string }>({});
  const [failure, setFailure] = useState("");
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState(false);
  const [rejectedToken, setRejectedToken] = useState("");
  const { formRef, requestInvalidFocus } = useInvalidFieldFocus(errors);
  const validLink = token && /^[A-Za-z0-9_-]{43}$/.test(token) && token !== rejectedToken;
  const passwordFeedback = errors.password ?? (password ? newPasswordError(password) : undefined);
  const tooShort = passwordFeedback === PASSWORD_TOO_SHORT_ERROR;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validLink || saving) return;
    setFailure("");
    const passwordError = newPasswordError(password);
    const confirmationError = password !== confirmation ? "Konfirmasi harus sama dengan kata sandi baru." : undefined;
    if (passwordError || confirmationError) {
      requestInvalidFocus();
      setErrors({ password: passwordError ?? undefined, confirmation: confirmationError });
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (response.status === 204) {
        window.history.replaceState(null, "", window.location.pathname);
        setPassword("");
        setConfirmation("");
        setComplete(true);
      } else if (response.status === 400) {
        setRejectedToken(token);
        setPassword("");
        setConfirmation("");
      } else if (response.status === 422) {
        const payload = await response.json().catch(() => null);
        const fields: { field: string; message: string }[] = payload?.error?.fields ?? [];
        const message = fields.find((field) => field.field === "password")?.message;
        if (message) {
          requestInvalidFocus();
          setErrors({ password: message });
        } else {
          setFailure("Permintaan reset tidak dapat diperiksa. Minta tautan baru.");
        }
      } else {
        setFailure(response.status === 429
          ? "Terlalu banyak percobaan. Tunggu beberapa menit sebelum mencoba lagi."
          : "Kata sandi belum dapat disimpan. Coba lagi.");
      }
    } catch {
      setFailure("Koneksi terputus. Coba simpan lagi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="text-[1.75rem]/9 font-[650] tracking-[-0.02em]">Atur ulang kata sandi</h1>
        {validLink && !complete && <p className="text-muted-foreground">Buat kata sandi baru untuk akun SIYudisium Anda.</p>}
      </div>
      {complete ? (
        <>
          <AuthAlert variant="success" title="Kata sandi diperbarui">
            Sesi akun sebelumnya sudah berakhir. Masuk dengan kata sandi baru.
          </AuthAlert>
          {/* Load a fresh auth provider after the server revoked the previous sessions. */}
          <a href="/sign-in" className={buttonVariants({ className: "w-full" })}>Masuk</a>
        </>
      ) : token === null ? (
        <p role="status" className="text-muted-foreground">Memeriksa tautan…</p>
      ) : !validLink ? (
        <>
          <AuthAlert variant="error" title="Tautan reset tidak bisa digunakan">
            Tautan mungkin tidak lengkap, sudah dipakai, atau kedaluwarsa.
          </AuthAlert>
          <p className="text-sm"><AuthSwitchLink href="/forgot-password">Minta tautan baru</AuthSwitchLink></p>
        </>
      ) : (
        <>
          {failure && <AuthAlert variant="error">{failure}</AuthAlert>}
          <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
            <AuthField id="new-password" name="password" label="Kata sandi baru" type="password"
              autoComplete="new-password" required value={password} disabled={saving} error={passwordFeedback}
              feedback={(!passwordFeedback || tooShort) && (
                password
                  ? <div id="new-password-hint" className={tooShort ? "ms-auto" : "w-full"}><PasswordMeter password={password} tooShort={tooShort} /></div>
                  : <p className="text-sm text-muted-foreground" id="new-password-hint">Minimal {PASSWORD_MIN_LENGTH} karakter.</p>
              )}
              aria-describedby={passwordFeedback ? undefined : "new-password-hint"}
              onChange={(event) => {
                setPassword(event.currentTarget.value);
                setErrors({});
              }}
            />
            <AuthField id="confirm-new-password" name="confirmation" label="Konfirmasi kata sandi baru"
              type="password" autoComplete="new-password" required value={confirmation} disabled={saving}
              error={errors.confirmation}
              onChange={(event) => {
                setConfirmation(event.currentTarget.value);
                setErrors((current) => ({ ...current, confirmation: undefined }));
              }}
            />
            <AuthSubmitButton disabled={saving}>{saving ? "Menyimpan…" : "Simpan kata sandi"}</AuthSubmitButton>
          </form>
          <p className="text-center text-sm"><AuthSwitchLink href="/sign-in">Kembali ke halaman masuk</AuthSwitchLink></p>
        </>
      )}
    </div>
  );
}
