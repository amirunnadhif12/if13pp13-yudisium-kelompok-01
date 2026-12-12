"use client";

import { startTransition, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Progress } from "@animate-ui/react/primitives/base-ui/progress";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useToast } from "@/components/ui/toast";
import { AuthDivider } from "@/components/auth/auth-divider";
import { AuthField, useInvalidFieldFocus } from "@/components/auth/auth-field";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { AuthSubmitButton, AuthSwitchLink } from "@/components/auth/auth-actions";
import { isValidEmail } from "@/lib/auth-constants";
import { newPasswordError, passwordLength, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PASSWORD_TOO_SHORT_ERROR } from "@/lib/password-rules";
import { cn } from "@/lib/utils";

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

const strengths = [
  { label: "Lemah", bar: "bg-rejected-text", text: "text-rejected-text" },
  { label: "Sedang", bar: "bg-revision-text", text: "text-revision-text" },
  { label: "Kuat", bar: "bg-verified-text", text: "text-verified-text" },
];

function passwordStrengthLevel(password: string): number {
  const groups = [/\p{Lu}/u, /\p{Ll}/u, /\p{Nd}/u, /[\p{P}\p{S}]/u];
  const diversity = groups.filter((group) => group.test(password)).length;
  if (diversity === 4 || (diversity === 3 && passwordLength(password) >= 12)) return 3;
  return diversity >= 2 ? 2 : 1;
}

export function SignUpForm() {
  const router = useRouter();
  const notify = useToast();
  const [formVersion, setFormVersion] = useState(0);

  function finishRegistration(codeSent: boolean) {
    if (!codeSent) notify({ variant: "warning", title: "Kode belum terkirim. Pilih Kirim ulang kode untuk mencoba lagi." });
    startTransition(() => {
      setFormVersion((version) => version + 1);
      router.replace("/verify-email");
    });
  }

  return <RegistrationForm key={formVersion} onRegistered={finishRegistration} />;
}

function RegistrationForm({ onRegistered }: { onRegistered: (codeSent: boolean) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [checkedConfirmation, setCheckedConfirmation] = useState<{ password: string; value: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [emailAlreadyRegistered, setEmailAlreadyRegistered] = useState(false);

  const { formRef, requestInvalidFocus } = useInvalidFieldFocus(fieldErrors);
  const passwordError = newPasswordError(password);
  const passwordFeedback = fieldErrors.password ?? (password ? passwordError : undefined);
  let strengthLevel = 0;
  if (password && !passwordFeedback) strengthLevel = passwordStrengthLevel(password);
  if (passwordFeedback === PASSWORD_TOO_SHORT_ERROR) strengthLevel = 1;
  const strength = strengths[strengthLevel - 1];
  const confirmationMismatch = "Konfirmasi kata sandi tidak cocok.";
  const mismatch = Boolean(confirmPassword && confirmPassword !== password);
  const confirmationError = fieldErrors.confirmPassword ?? (
    mismatch && checkedConfirmation?.value === confirmPassword &&
    checkedConfirmation.password === password ? confirmationMismatch : undefined
  );

  useEffect(() => {
    if (!mismatch) return;
    const timeout = window.setTimeout(() => {
      setCheckedConfirmation({ password, value: confirmPassword });
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [confirmPassword, password, mismatch]);

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) {
      errors.name = "Nama lengkap wajib diisi.";
    } else if (trimmedName.length > 120) {
      errors.name = "Nama lengkap maksimal 120 karakter.";
    }

    if (!email.trim()) {
      errors.email = "Email wajib diisi.";
    } else if (!isValidEmail(email)) {
      errors.email = "Format email tidak valid.";
    }

    if (passwordError) errors.password = passwordError;

    if (!confirmPassword) {
      errors.confirmPassword = "Konfirmasi kata sandi wajib diisi.";
    } else if (confirmPassword !== password) {
      errors.confirmPassword = confirmationMismatch;
    }

    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setEmailAlreadyRegistered(false);

    const errors = validate();
    requestInvalidFocus();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/sign-up", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const code: string | undefined = payload?.error?.code;
        if (code === "EMAIL_ALREADY_REGISTERED" || response.status === 409) {
          requestInvalidFocus();
          setEmailAlreadyRegistered(true);
          setFieldErrors((prev) => ({
            ...prev,
            email: "Email ini sudah terdaftar pada sistem.",
          }));
        } else if (
          code === "VALIDATION_ERROR" &&
          Array.isArray(payload?.error?.fields)
        ) {
          const nextErrors: FieldErrors = {};
          for (const item of payload.error.fields) {
            if (item.field === "name") nextErrors.name = item.message;
            if (item.field === "email") nextErrors.email = item.message;
            if (item.field === "password") nextErrors.password = item.message;
          }
          requestInvalidFocus();
          setFieldErrors(nextErrors);
          setFormError(payload.error.message || "Periksa kembali input Anda.");
        } else if (code === "RATE_LIMITED" || response.status === 429) {
          setFormError(
            "Terlalu banyak percobaan pendaftaran. Silakan tunggu beberapa saat."
          );
        } else {
          setFormError(
            payload?.error?.message ||
              "Gagal membuat akun. Silakan coba beberapa saat lagi."
          );
        }
        setIsSubmitting(false);
        return;
      }

      if (response.status !== 201 || payload?.data?.nextAction !== "verifyEmail") {
        setFormError("Pendaftaran belum dapat dikonfirmasi. Coba lagi.");
        setIsSubmitting(false);
        return;
      }
      onRegistered(payload.data.codeSent === true);
    } catch {
      setFormError(
        "Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi."
      );
      setIsSubmitting(false);
    }
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="text-[1.75rem]/9 font-[650] tracking-[-0.02em]">Daftar akun Mahasiswa</h1>
        <p className="text-muted-foreground">Buat akun untuk melengkapi profil akademik.</p>
      </div>
      {formError && <AuthAlert variant="error">{formError}</AuthAlert>}
      {emailAlreadyRegistered && (
        <AuthAlert variant="warning">
          Email sudah terdaftar.{" "}
          <Link href="/sign-in" className="control-focus font-semibold underline underline-offset-4">Masuk ke akun</Link>
        </AuthAlert>
      )}

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-4">
        <AuthField
          id="sign-up-name" name="name" label="Nama lengkap" autoComplete="name"
          value={name} disabled={isSubmitting} error={fieldErrors.name}
          onChange={(event) => {
            setName(event.currentTarget.value);
            setFieldErrors((current) => ({ ...current, name: undefined }));
          }}
        />
        <AuthField
          id="sign-up-email" name="email" label="Email" type="email" autoComplete="email"
          value={email} disabled={isSubmitting} error={fieldErrors.email}
          onChange={(event) => {
            setEmail(event.currentTarget.value);
            setFieldErrors((current) => ({ ...current, email: undefined }));
            setEmailAlreadyRegistered(false);
          }}
        />
        <AuthField
          id="sign-up-password" name="password" label="Kata sandi" type="password" autoComplete="new-password"
          aria-describedby={passwordFeedback ? undefined : "sign-up-password-hint"}
          value={password} disabled={isSubmitting} error={passwordFeedback}
          onChange={(event) => {
            setPassword(event.currentTarget.value);
            setCheckedConfirmation(null);
            setFieldErrors((current) => ({ ...current, password: undefined, confirmPassword: undefined }));
          }}
          feedback={(
            <div
              id="sign-up-password-hint"
              hidden={Boolean(passwordFeedback && !strength)}
              className={cn("flex items-center gap-2 text-sm text-muted-foreground", passwordFeedback ? "ms-auto" : "w-full justify-between")}
            >
              {strength ? (
                <p className={strength.text}>
                  <span className={passwordFeedback ? "sr-only" : undefined}>Kekuatan kata sandi: </span>
                  {strength.label}
                </p>
              ) : !passwordFeedback && <p>{PASSWORD_MIN_LENGTH}–{PASSWORD_MAX_LENGTH} karakter. Spasi hanya di tengah.</p>}
              <Progress.Root aria-hidden hidden={!strength} value={strengthLevel} max={strengths.length} className="w-20 shrink-0">
                <Progress.Track className="relative h-1 overflow-hidden rounded-sm bg-muted">
                  <Progress.Indicator
                    className={`h-full rounded-sm ${strength?.bar ?? ""}`}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                  />
                  <span className="absolute inset-y-0 left-1/3 w-1 -translate-x-1/2 bg-surface" />
                  <span className="absolute inset-y-0 left-2/3 w-1 -translate-x-1/2 bg-surface" />
                </Progress.Track>
              </Progress.Root>
            </div>
          )}
        />
        <AuthField
          id="sign-up-confirm-password" name="confirmPassword" label="Konfirmasi kata sandi" type="password" autoComplete="new-password"
          value={confirmPassword} disabled={isSubmitting} error={confirmationError}
          onBlur={() => setCheckedConfirmation({ password, value: confirmPassword })}
          onChange={(event) => {
            setConfirmPassword(event.currentTarget.value);
            setCheckedConfirmation(null);
            setFieldErrors((current) => ({ ...current, confirmPassword: undefined }));
          }}
        />
        <AuthSubmitButton disabled={isSubmitting}>{isSubmitting ? "Membuat akun…" : "Daftar Akun Mahasiswa"}</AuthSubmitButton>
      </form>

      <AuthDivider />
      <div className="grid gap-2">
        <GoogleAuthButton disabled={isSubmitting} onError={setFormError} />
        <p className="text-center text-sm text-muted-foreground">
          Sudah punya akun?{" "}
          <AuthSwitchLink href="/sign-in">Masuk</AuthSwitchLink>
        </p>
      </div>
    </div>
  );
}
