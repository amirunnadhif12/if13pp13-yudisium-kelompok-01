"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AuthAlert } from "@/components/auth/auth-alert";
import { useAuth } from "@/components/auth/auth-provider";
import { AuthDivider } from "@/components/auth/auth-divider";
import { AuthField, useInvalidFieldFocus } from "@/components/auth/auth-field";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { AuthSubmitButton, AuthSwitchLink } from "@/components/auth/auth-actions";
import { useToast } from "@/components/ui/toast";
import { isValidEmail, OAUTH_ERROR_MESSAGES } from "@/lib/auth-constants";
import { passwordLength, PASSWORD_MAX_LENGTH } from "@/lib/password-rules";
import { resolveSafeNextPath, type CurrentUser } from "@/lib/auth-types";

interface FieldErrors {
  email?: string;
  password?: string;
}

export function SignInForm({ initialAuthError }: { initialAuthError?: string }) {
  const router = useRouter();
  const { setAuthenticatedUser, takeRegistration } = useAuth();
  const notify = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const { formRef, requestInvalidFocus } = useInvalidFieldFocus(fieldErrors);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const registeredEmail = takeRegistration();
      if (!registeredEmail) return;
      setEmail((current) => current || registeredEmail);
      notify({ variant: "success", title: "Email terverifikasi. Masuk untuk melengkapi profil akademik." });
    });
    return () => { active = false; };
  }, [takeRegistration, notify]);

  const oauthBanner = initialAuthError
    ? OAUTH_ERROR_MESSAGES[initialAuthError] ??
    OAUTH_ERROR_MESSAGES.OAUTH_FAILED
    : null;

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    if (!email.trim()) {
      errors.email = "Email wajib diisi.";
    } else if (!isValidEmail(email)) {
      errors.email = "Masukkan alamat email yang valid.";
    }

    if (!password) {
      errors.password = "Kata sandi wajib diisi.";
    } else if (passwordLength(password) > PASSWORD_MAX_LENGTH) {
      errors.password = `Kata sandi maksimal ${PASSWORD_MAX_LENGTH} karakter.`;
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const errors = validate();
    requestInvalidFocus();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const code: string | undefined = payload?.error?.code;
        if (code === "EMAIL_VERIFICATION_REQUIRED") {
          router.replace("/verify-email");
          setPassword("");
          setIsSubmitting(false);
          return;
        }
        if (code === "INVALID_CREDENTIALS" || response.status === 401) {
          setFormError(
            "Email atau kata sandi tidak sesuai."
          );
        } else if (code === "VALIDATION_ERROR" && Array.isArray(payload?.error?.fields)) {
          const nextErrors: FieldErrors = {};
          for (const item of payload.error.fields) {
            if (item.field === "email") nextErrors.email = item.message;
            if (item.field === "password") nextErrors.password = item.message;
          }
          requestInvalidFocus();
          setFieldErrors(nextErrors);
          setFormError(payload.error.message || "Periksa kembali input Anda.");
        } else if (code === "RATE_LIMITED" || response.status === 429) {
          setFormError(
            "Terlalu banyak percobaan masuk. Silakan tunggu beberapa saat sebelum mencoba lagi."
          );
        } else {
          setFormError(
            payload?.error?.message ||
            "Terjadi kesalahan saat masuk. Silakan coba beberapa saat lagi."
          );
        }
        setIsSubmitting(false);
        return;
      }

      const currentUser: CurrentUser | undefined = payload?.data;
      if (!currentUser) {
        setFormError("Sesi masuk belum dapat diperiksa. Coba lagi.");
        setIsSubmitting(false);
        return;
      }
      const nextPath = currentUser.nextPath || resolveSafeNextPath(currentUser);
      setAuthenticatedUser({ ...currentUser, nextPath });
      router.replace(nextPath);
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
        <h1 className="text-[1.75rem]/9 font-[650] tracking-[-0.02em]">Masuk ke SIYudisium</h1>
        <p className="text-muted-foreground">Gunakan email dan kata sandi atau akun Google.</p>
      </div>

      {oauthBanner && !formError && (
        <AuthAlert variant={oauthBanner.variant} title={oauthBanner.title}>{oauthBanner.description}</AuthAlert>
      )}
      {formError && <AuthAlert variant="error">{formError}</AuthAlert>}

      <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-4">
        <AuthField
          id="sign-in-email" name="email" label="Email" type="email" autoComplete="email"
          value={email} disabled={isSubmitting} error={fieldErrors.email}
          onChange={(event) => {
            setEmail(event.currentTarget.value);
            setFieldErrors((current) => ({ ...current, email: undefined }));
          }}
        />
        <AuthField
          id="sign-in-password" name="password" label="Kata sandi" type="password" autoComplete="current-password"
          labelAction={<span className="text-sm"><AuthSwitchLink href="/forgot-password">Lupa kata sandi?</AuthSwitchLink></span>}
          value={password} disabled={isSubmitting} error={fieldErrors.password}
          onChange={(event) => {
            setPassword(event.currentTarget.value);
            setFieldErrors((current) => ({ ...current, password: undefined }));
          }}
        />
        <AuthSubmitButton disabled={isSubmitting}>{isSubmitting ? "Sedang masuk…" : "Masuk"}</AuthSubmitButton>
      </form>

      <AuthDivider />
      <div className="grid gap-2">
        <GoogleAuthButton disabled={isSubmitting} onError={setFormError} />
        <p className="text-center text-sm text-muted-foreground">
          Belum punya akun Mahasiswa?{" "}
          <AuthSwitchLink href="/sign-up">Daftar sekarang</AuthSwitchLink>
        </p>
      </div>
    </div>
  );
}
