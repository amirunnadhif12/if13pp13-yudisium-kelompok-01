"use client";

import { useState, type FormEvent } from "react";
import { AuthSubmitButton, AuthSwitchLink } from "@/components/auth/auth-actions";
import { AuthAlert } from "@/components/auth/auth-alert";
import { AuthField, useInvalidFieldFocus } from "@/components/auth/auth-field";
import { isValidEmail } from "@/lib/auth-constants";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<{ email?: string }>({});
  const [failure, setFailure] = useState("");
  const [sending, setSending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const { formRef, requestInvalidFocus } = useInvalidFieldFocus(errors);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setFailure("");
    if (!isValidEmail(email) || email.trim().length > 254) {
      requestInvalidFocus();
      setErrors({ email: "Masukkan alamat email yang valid." });
      return;
    }

    setSending(true);
    try {
      const response = await fetch("/api/auth/password/request-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (response.status === 202) {
        setAccepted(true);
      } else if (response.status === 422) {
        requestInvalidFocus();
        setErrors({ email: "Masukkan alamat email yang valid." });
      } else {
        const seconds = Number(response.headers.get("Retry-After")) || 300;
        const minutes = Math.max(1, Math.ceil(seconds / 60));
        const wait = minutes >= 60 ? `${Math.ceil(minutes / 60)} jam` : `${minutes} menit`;
        setFailure(response.status === 429
          ? `Tunggu sekitar ${wait} sebelum meminta tautan lagi.`
          : "Tautan belum bisa diminta. Coba lagi nanti.");
      }
    } catch {
      setFailure("Koneksi terputus. Coba kirim lagi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="text-[1.75rem]/9 font-[650] tracking-[-0.02em]">Lupa kata sandi</h1>
        <p className="text-muted-foreground">Gunakan email yang Anda daftarkan dengan kata sandi SIYudisium.</p>
      </div>
      {accepted && (
        <AuthAlert variant="info" title="Permintaan diterima">
          <p>Jika Anda punya kata sandi SIYudisium dan email sudah terverifikasi, cek kotak masuk dan folder spam. Tunggu 5 menit sebelum meminta tautan lagi.</p>
          <p className="mt-2">Jika akun Anda hanya memakai Google, tautan reset tidak dikirim. Kembali ke halaman masuk dan pilih <strong>Lanjutkan dengan Google</strong>.</p>
        </AuthAlert>
      )}
      {failure && <AuthAlert variant="error">{failure}</AuthAlert>}
      <form ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
        <AuthField id="forgot-email" name="email" label="Email" type="email" autoComplete="email"
          required value={email} disabled={sending} error={errors.email}
          onChange={(event) => {
            setEmail(event.currentTarget.value);
            setAccepted(false);
            setErrors({});
          }}
        />
        <AuthSubmitButton disabled={sending}>
          {sending ? "Meminta tautan…" : "Kirim tautan reset"}
        </AuthSubmitButton>
      </form>
      <div className="grid gap-2 border-t pt-4 text-sm">
        {!accepted && <p className="text-muted-foreground">Jika Anda masuk hanya dengan Google, pulihkan akses melalui akun Google Anda.</p>}
        <p className="flex flex-wrap items-center gap-x-4">
          <AuthSwitchLink href="https://accounts.google.com/signin/recovery">Pulihkan akun Google</AuthSwitchLink>
          <AuthSwitchLink href="/sign-in">Kembali ke halaman masuk</AuthSwitchLink>
        </p>
      </div>
    </div>
  );
}
